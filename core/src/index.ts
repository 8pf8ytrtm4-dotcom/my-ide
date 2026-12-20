/**
 * Nova CoreEngine —— 极小内核
 * 职责：工作区/FS/VFS 抽象、插件注册表、IPC 路由。
 * 红线：不内置任何语言/编译器/AI/转换实现，全部经插件协议接入。
 */
import { assertManifest, type NovaManifest, type PluginState } from './protocol/index.js';

export * from './protocol/index.js';
export * from './plugin-host/index.js';

export interface PluginRecord {
  manifest: NovaManifest;
  state: PluginState;
  /** 插件安装根目录 */
  root: string;
}

export class CoreEngine {
  private plugins = new Map<string, PluginRecord>();

  /** 注册（安装）插件清单 */
  register(manifestJson: unknown, root: string): PluginRecord {
    const manifest = assertManifest(manifestJson);
    if (this.plugins.has(manifest.id)) {
      throw new Error(`插件 id 冲突: ${manifest.id}`);
    }
    // 依赖检查：依赖必须已注册（宿主负责拓扑排序激活）
    for (const dep of manifest.dependencies ?? []) {
      if (!this.plugins.has(dep)) {
        throw new Error(`缺少依赖插件: ${dep}（由 ${manifest.id} 依赖）`);
      }
    }
    const record: PluginRecord = { manifest, state: 'installed', root };
    this.plugins.set(manifest.id, record);
    return record;
  }

  get(id: string): PluginRecord | undefined {
    return this.plugins.get(id);
  }

  list(): PluginRecord[] {
    return [...this.plugins.values()];
  }

  /** 按后缀识别语言（由语言包插件 contribute.languages 驱动） */
  detectLanguage(fileName: string): string | undefined {
    const lower = fileName.toLowerCase();
    let best: { len: number; id: string } | undefined;
    for (const rec of this.plugins.values()) {
      for (const lang of rec.manifest.contributes?.languages ?? []) {
        for (const ext of lang.extensions) {
          if (lower.endsWith(ext.toLowerCase()) && (!best || ext.length > best.len)) {
            best = { len: ext.length, id: lang.id };
          }
        }
      }
    }
    return best?.id;
  }

  /** 卸载插件（状态迁移到 uninstalled，T4 补充真正清理） */
  unregister(id: string): void {
    const rec = this.plugins.get(id);
    if (!rec) throw new Error(`插件不存在: ${id}`);
    rec.state = 'uninstalled';
    this.plugins.delete(id);
  }
}
