/**
 * 语言注册表：扫描已安装插件的 contributes.languages（语言包=插件，本体零内置）
 * 后缀 → 语言识别（最长后缀优先）；未命中 = 需要安装语言包（T5 提示）
 */
import { fs, isTauri } from '../fs';
import { validateManifest, type NovaManifest } from '@nova/core/protocol';

export interface LangHit {
  langId: string;
  ext: string;
  packId: string;
  packName: string;
  pluginRoot: string;
  /** tmLanguage 相对插件根路径（有则接 TextMate 高亮） */
  grammarPath?: string;
  /** LSP 启动命令（T6 使用） */
  lsp?: { command: string; args?: string[] };
}

export interface DebuggerHit {
  type: string;
  label: string;
  command: string;
  args?: string[];
  pluginRoot: string;
  ext: string;
}

/** 浏览器调试用内嵌语言包（与 plugins/languages/nova-hello-lang 同步维护） */
const EMBEDDED: { manifest: NovaManifest; root: string } = {
  root: '/nova/plugins/languages/nova-hello-lang',
  manifest: {
    protocol: 1,
    id: 'nova.lang.hello',
    name: 'Hello 语言包（示例）',
    version: '0.1.0',
    engines: { nova: '>=0.1.0' },
    contributes: {
      languages: [
        { id: 'hello', extensions: ['.hello'], textmate: 'syntaxes/hello.tmLanguage.json' },
      ],
    },
    permissions: ['fs:read', 'ui'],
  } as NovaManifest,
};

class LangRegistry {
  private byExt = new Map<string, LangHit>();
  private debuggers: DebuggerHit[] = [];
  private packs = new Map<string, NovaManifest>();

  /** 扫描插件目录（每个子目录含 nova.plugin.json）；浏览器模式用内嵌包 */
  async scan(pluginRoots: string[]): Promise<number> {
    this.byExt.clear();
    this.packs.clear();
    this.debuggers = [];
    if (!isTauri) {
      this.absorb(EMBEDDED.root, EMBEDDED.manifest);
      return 1;
    }
    let count = 0;
    for (const root of pluginRoots) {
      let subs: { name: string; path: string; is_dir: boolean }[];
      try {
        subs = await fs.readDir(root);
      } catch {
        continue;
      }
      for (const sub of subs.filter((s) => s.is_dir)) {
        try {
          const text = await fs.readFile(`${sub.path}/nova.plugin.json`);
          const r = validateManifest(JSON.parse(text));
          if (!r.valid) {
            console.warn('[nova] 语言包清单非法', sub.path, r.errors);
            continue;
          }
          this.absorb(sub.path, JSON.parse(text) as NovaManifest);
          count++;
        } catch {
          /* 无清单的目录跳过 */
        }
      }
    }
    return count;
  }

  private absorb(root: string, m: NovaManifest): void {
    this.packs.set(m.id, m);
    for (const lang of m.contributes?.languages ?? []) {
      for (const ext of lang.extensions) {
        const lower = ext.toLowerCase();
        const prev = this.byExt.get(lower);
        if (!prev || ext.length >= prev.ext.length) {
          this.byExt.set(lower, {
            langId: lang.id,
            ext: lower,
            packId: m.id,
            packName: m.name,
            pluginRoot: root,
            grammarPath: lang.textmate,
            lsp: lang.lsp,
          });
        }
      }
    }
    for (const d of m.contributes?.debuggers ?? []) {
      for (const ext of d.extensions) {
        this.debuggers.push({
          type: d.type, label: d.label, command: d.command, args: d.args,
          pluginRoot: root, ext: ext.toLowerCase(),
        });
      }
    }
  }

  /** 最长后缀优先 */
  detect(fileName: string): LangHit | undefined {
    const lower = fileName.toLowerCase();
    let best: LangHit | undefined;
    for (const [ext, hit] of this.byExt) {
      if (lower.endsWith(ext) && (!best || ext.length > best.ext.length)) best = hit;
    }
    return best;
  }

  listPacks(): NovaManifest[] {
    return [...this.packs.values()];
  }

  /** 按最长后缀匹配调试器（DAP） */
  detectDebugger(fileName: string): DebuggerHit | undefined {
    const lower = fileName.toLowerCase();
    let best: DebuggerHit | undefined;
    for (const d of this.debuggers) {
      if (lower.endsWith(d.ext) && (!best || d.ext.length > best.ext.length)) best = d;
    }
    return best;
  }
}

export const langRegistry = new LangRegistry();

