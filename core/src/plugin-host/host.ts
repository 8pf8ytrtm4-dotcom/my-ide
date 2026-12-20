/**
 * 插件宿主：发现 → 加载 → 激活 → 命令调用 → 停用 → 卸载
 * - 懒加载：worker 只在 activate 时创建
 * - 权限沙箱：所有 API 调用在宿主侧校验 permissions + 路径围栏
 * - 依赖：加载时递归先加载依赖（环检测）
 */
import { Worker } from 'node:worker_threads';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertManifest, type NovaManifest, type PluginState } from '../protocol/index.js';
import { satisfies } from './semver.js';
import { PermissionDenied, type ApiRequest, type HostToWorker, type WorkerToHost } from './rpc.js';

const WORKER_PATH = fileURLToPath(new URL('./worker.js', import.meta.url));

export interface PluginEntry {
  manifest: NovaManifest;
  root: string;
  state: PluginState;
  lastError?: string;
  worker?: Worker;
  commands: Set<string>;
}

export interface PluginHostOptions {
  /** 宿主版本，用于 engines.nova 校验 */
  hostVersion: string;
  /** 插件扫描目录（其下每个子目录含 nova.plugin.json） */
  pluginDirs: string[];
  /** 工作区根（fs 权限路径围栏） */
  workspaceRoot?: string | null;
  onLog?: (pluginId: string, level: 'info' | 'warn' | 'error', message: string) => void;
  onStateChange?: (pluginId: string, state: PluginState, error?: string) => void;
}

interface PendingCall {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
}

export class PluginHost {
  private plugins = new Map<string, PluginEntry>();
  private opts: PluginHostOptions;
  private cmdSeq = 0;

  constructor(opts: PluginHostOptions) {
    this.opts = opts;
  }

  /* ---------- 发现（installed） ---------- */
  discover(): NovaManifest[] {
    const found: NovaManifest[] = [];
    for (const dir of this.opts.pluginDirs) {
      if (!existsSync(dir)) continue;
      for (const sub of readdirSync(dir)) {
        const root = join(dir, sub);
        if (!statSync(root).isDirectory()) continue;
        const manifestPath = join(root, 'nova.plugin.json');
        if (!existsSync(manifestPath)) continue;
        try {
          const raw: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
          const manifest = assertManifest(raw);
          if (!this.plugins.has(manifest.id)) {
            this.plugins.set(manifest.id, {
              manifest, root, state: 'installed', commands: new Set(),
            });
            found.push(manifest);
          }
        } catch (e) {
          // 清单非法：记录为 error 状态的孤儿条目不可行（无 id），直接上报
          this.opts.onLog?.(manifestPath, 'error', `清单校验失败: ${String(e)}`);
        }
      }
    }
    return found;
  }

  list(): PluginEntry[] {
    return [...this.plugins.values()];
  }

  get(id: string): PluginEntry | undefined {
    return this.plugins.get(id);
  }

  /* ---------- 加载（loaded）：校验 + 依赖，不建 worker ---------- */
  async load(id: string, seen = new Set<string>()): Promise<PluginEntry> {
    const p = this.require(id);
    if (p.state === 'activated' || p.state === 'loaded') return p;
    if (seen.has(id)) throw new Error(`插件依赖成环: ${[...seen, id].join(' -> ')}`);
    seen.add(id);

    if (!satisfies(this.opts.hostVersion, p.manifest.engines.nova)) {
      this.fail(p, `宿主版本 ${this.opts.hostVersion} 不满足 engines.nova=${p.manifest.engines.nova}`);
      throw new Error(p.lastError!);
    }
    for (const dep of p.manifest.dependencies ?? []) {
      await this.load(dep, seen);
      const d = this.require(dep);
      if (d.state === 'error') {
        this.fail(p, `依赖插件 ${dep} 处于 error 状态`);
        throw new Error(p.lastError!);
      }
    }
    this.setState(p, 'loaded');
    return p;
  }

  /* ---------- 激活（activated）：创建 worker + 调 activate ---------- */
  async activate(id: string): Promise<void> {
    const p = await this.load(id);
    if (p.state === 'activated') return;
    if (p.worker) await this.terminate(p);

    const worker = new Worker(WORKER_PATH);
    p.worker = worker;
    const pending = new Map<number, PendingCall>();
    let activated!: () => void;
    let failed!: (e: Error) => void;
    const activatedPromise = new Promise<void>((res, rej) => {
      activated = res;
      failed = rej;
    });

    worker.on('message', (msg: WorkerToHost) => {
      switch (msg.kind) {
        case 'ready':
          this.send(worker, {
            kind: 'activate',
            manifest: p.manifest,
            pluginRoot: p.root,
            workspaceRoot: this.opts.workspaceRoot ?? null,
          });
          break;
        case 'activated':
          this.setState(p, 'activated');
          activated();
          break;
        case 'fatal':
          this.fail(p, msg.error ?? '插件激活失败');
          failed(new Error(p.lastError!));
          break;
        case 'log':
          this.opts.onLog?.(id, msg.level, msg.message);
          break;
        case 'command-res': {
          const call = pending.get(msg.id);
          if (!call) break;
          pending.delete(msg.id);
          if (msg.ok) call.resolve(msg.value);
          else call.reject(new Error(msg.error));
          break;
        }
        case 'api':
          void this.handleApi(p, msg as ApiRequest, worker);
          break;
      }
    });
    worker.on('error', (err: unknown) => {
      const e = err instanceof Error ? err : new Error(String(err));
      this.fail(p, `worker 错误: ${e.message}`);
      failed(e);
    });
    worker.on('exit', (code) => {
      // 主动 terminate 时 p.worker 已置空，不误判为崩溃
      if (p.worker === worker && p.state === 'activated' && code !== 0) {
        this.fail(p, `worker 异常退出 code=${code}`);
      }
    });

    // 让 pending map 可被 command 调用复用：挂在 entry 上太啰嗦，用闭包字段
    (p as PluginEntry & { pending?: Map<number, PendingCall> }).pending = pending;
    await activatedPromise;
  }

  /* ---------- 调用插件命令 ---------- */
  async callCommand(id: string, command: string, args: unknown[] = []): Promise<unknown> {
    const p = this.require(id);
    if (p.state !== 'activated' || !p.worker) throw new Error(`插件未激活: ${id}`);
    const pending = (p as PluginEntry & { pending?: Map<number, PendingCall> }).pending!;
    const callId = ++this.cmdSeq;
    const result = new Promise<unknown>((res, rej) => pending.set(callId, { resolve: res, reject: rej }));
    this.send(p.worker, { kind: 'command', id: callId, command, args });
    return result;
  }

  /* ---------- 停用 / 卸载 ---------- */
  async deactivate(id: string): Promise<void> {
    const p = this.require(id);
    if (p.state !== 'activated' || !p.worker) return;
    const done = new Promise<void>((res) => {
      const t = setTimeout(res, 2000); // 超时兜底
      p.worker!.on('message', function on(m: WorkerToHost) {
        if (m.kind === 'deactivated') {
          clearTimeout(t);
          p.worker!.off('message', on);
          res();
        }
      });
    });
    this.send(p.worker, { kind: 'deactivate' });
    await done;
    await this.terminate(p);
    this.setState(p, 'deactivated');
  }

  async unload(id: string): Promise<void> {
    const p = this.require(id);
    if (p.state === 'activated') await this.deactivate(id);
    await this.terminate(p);
    this.setState(p, 'installed');
  }

  /** 卸载并删除插件目录（可回退：由 T13 的版本备份负责） */
  async uninstall(id: string): Promise<void> {
    const p = this.require(id);
    await this.unload(id);
    rmSync(p.root, { recursive: true, force: true });
    this.plugins.delete(id);
    this.opts.onStateChange?.(id, 'uninstalled');
  }

  async dispose(): Promise<void> {
    await Promise.all([...this.plugins.values()].map((p) => this.terminate(p)));
  }

  /* ---------- 内部 ---------- */

  private require(id: string): PluginEntry {
    const p = this.plugins.get(id);
    if (!p) throw new Error(`插件不存在: ${id}`);
    return p;
  }

  private setState(p: PluginEntry, state: PluginState): void {
    p.state = state;
    delete p.lastError;
    this.opts.onStateChange?.(p.manifest.id, state);
  }

  private fail(p: PluginEntry, error: string): void {
    p.state = 'error';
    p.lastError = error;
    this.opts.onStateChange?.(p.manifest.id, 'error', error);
  }

  private send(worker: Worker, msg: HostToWorker): void {
    worker.postMessage(msg);
  }

  private async terminate(p: PluginEntry): Promise<void> {
    if (!p.worker) return;
    const w = p.worker;
    p.worker = undefined;
    await w.terminate();
  }

  /** 权限门卫：白名单校验 + 路径围栏 */
  private async handleApi(p: PluginEntry, req: ApiRequest, worker: Worker): Promise<void> {
    const perms = new Set(p.manifest.permissions ?? []);
    const reply = (ok: boolean, value?: unknown, error?: string) =>
      worker.postMessage({ kind: 'api-res', id: req.id, ok, value, error } satisfies HostToWorker);

    try {
      switch (req.api) {
        case 'log': {
          const [msg] = req.args as [string];
          this.opts.onLog?.(p.manifest.id, 'info', String(msg));
          reply(true);
          break;
        }
        case 'readFile': {
          this.gate(perms, 'fs:read', 'readFile');
          const path = this.fence(p, String(req.args[0]), 'read');
          reply(true, readFileSync(path, 'utf8'));
          break;
        }
        case 'writeFile': {
          this.gate(perms, 'fs:write', 'writeFile');
          const path = this.fence(p, String(req.args[0]), 'write');
          const { writeFileSync, mkdirSync } = await import('node:fs');
          const { dirname } = await import('node:path');
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, String(req.args[1] ?? ''), 'utf8');
          reply(true);
          break;
        }
        case 'registerCommand': {
          this.gate(perms, 'ui', 'registerCommand');
          p.commands.add(String(req.args[0]));
          reply(true);
          break;
        }
        default:
          reply(false, undefined, `未知 API: ${req.api}`);
      }
    } catch (e) {
      reply(false, undefined, e instanceof Error ? e.message : String(e));
    }
  }

  private gate(perms: Set<string>, need: string, api: string): void {
    if (!perms.has(need)) throw new PermissionDenied(need as never, api);
  }

  /** 路径围栏：插件只能访问自身目录 + 工作区 */
  private fence(p: PluginEntry, input: string, mode: 'read' | 'write'): string {
    const full = isAbsolute(input) ? resolve(input) : resolve(p.root, input);
    const allowed = [p.root, ...(this.opts.workspaceRoot ? [this.opts.workspaceRoot] : [])];
    const ok = allowed.some((base) => full === base || full.startsWith(base + sep));
    if (!ok) {
      throw new Error(`路径越界(${mode}): ${input} 不在插件目录或工作区内`);
    }
    return full;
  }
}
