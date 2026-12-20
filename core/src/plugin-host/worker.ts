/**
 * 插件 worker 引导：每个插件一个 worker_thread，
 * 插件只能通过 RPC 调用宿主 API，权限在宿主侧强制校验。
 */
import { parentPort } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import type { HostToWorker, WorkerToHost } from './rpc.js';
import type { NovaManifest, NovaPluginContext } from '../protocol/types.js';

const port = parentPort;
if (!port) throw new Error('worker 必须由宿主启动');

let nextId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
const handlers = new Map<string, (...args: unknown[]) => unknown>();
let deactivateFn: (() => void | Promise<void>) | undefined;

function post(msg: WorkerToHost): void {
  port!.postMessage(msg);
}

function rpc(api: 'readFile' | 'writeFile' | 'registerCommand' | 'log', args: unknown[]): Promise<unknown> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    post({ kind: 'api', id, api, args });
  });
}

async function handleActivate(msg: Extract<HostToWorker, { kind: 'activate' }>): Promise<void> {
  const manifest = msg.manifest as NovaManifest;
  const main = manifest.main ?? 'index.js';
  const mod = (await import(pathToFileURL(join(msg.pluginRoot, main)).href)) as {
    activate?: (ctx: NovaPluginContext) => void | Promise<void>;
    deactivate?: () => void | Promise<void>;
  };
  if (typeof mod.activate !== 'function') {
    throw new Error(`插件入口缺少 activate 导出: ${main}`);
  }
  deactivateFn = mod.deactivate;

  const ctx: NovaPluginContext = {
    manifest,
    readFile: (p: string) => rpc('readFile', [p]) as Promise<string>,
    writeFile: (p: string, content: string) => rpc('writeFile', [p, content]) as Promise<void>,
    registerCommand: (id: string, handler: (...args: unknown[]) => unknown) => {
      handlers.set(id, handler);
      // 宿主异步确认权限；失败时记日志（协议中该方法为同步 void）
      void rpc('registerCommand', [id]).catch((e) => post({ kind: 'log', level: 'error', message: String(e) }));
    },
    log: (m: string) => {
      void rpc('log', [m]).catch(() => {});
    },
  };

  await mod.activate(ctx);
}

port.on('message', (msg: HostToWorker) => {
  void (async () => {
    try {
      switch (msg.kind) {
        case 'activate': {
          await handleActivate(msg);
          post({ kind: 'activated' });
          break;
        }
        case 'command': {
          const fn = handlers.get(msg.command);
          if (!fn) throw new Error(`命令未注册: ${msg.command}`);
          const value = await fn(...msg.args);
          post({ kind: 'command-res', id: msg.id, ok: true, value });
          break;
        }
        case 'deactivate': {
          if (deactivateFn) await deactivateFn();
          post({ kind: 'deactivated' });
          break;
        }
        case 'api-res': {
          const p = pending.get(msg.id);
          if (!p) return;
          pending.delete(msg.id);
          if (msg.ok) p.resolve(msg.value);
          else p.reject(new Error(msg.error ?? '未知错误'));
          break;
        }
      }
    } catch (e) {
      post({ kind: 'fatal', error: e instanceof Error ? (e.stack ?? e.message) : String(e) });
    }
  })();
});

post({ kind: 'ready' });
