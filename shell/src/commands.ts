/**
 * 命令注册表：命令面板（Ctrl+K）的数据源。
 * T15 会扩展为全量命令 + 插件贡献命令。
 */
export interface Command {
  id: string;
  title: string;
  category: string;
  keybinding?: string;
  run: () => void | Promise<void>;
}

export interface CommandContext {
  toggleSidebar: () => void;
  cycleTheme: () => void;
  openPalette: () => void;
  windowAction: (action: 'minimize' | 'maximize' | 'close') => void;
  openFolder: () => void;
  saveActive: () => void;
  splitEditor: () => void;
}

export function buildCommands(ctx: CommandContext): Command[] {
  return [
    // 文件
    { id: 'nova.file.openFolder', title: '打开文件夹…', category: '文件', keybinding: 'Ctrl+O', run: ctx.openFolder },
    { id: 'nova.file.save', title: '保存当前文件', category: '文件', keybinding: 'Ctrl+S', run: ctx.saveActive },
    // 视图
    { id: 'nova.view.toggleSidebar', title: '切换侧栏显示/隐藏', category: '视图', keybinding: 'Ctrl+B', run: ctx.toggleSidebar },
    { id: 'nova.view.commandPalette', title: '打开命令面板', category: '视图', keybinding: 'Ctrl+K', run: ctx.openPalette },
    { id: 'nova.view.split', title: '向右分屏（编辑器分组）', category: '视图', keybinding: 'Ctrl+\\', run: ctx.splitEditor },
    // 外观
    { id: 'nova.theme.cycle', title: '切换主题（暗/亮/高对比）', category: '外观', keybinding: 'Ctrl+K Ctrl+T', run: ctx.cycleTheme },
    // 窗口
    { id: 'nova.window.minimize', title: '窗口：最小化', category: '窗口', run: () => ctx.windowAction('minimize') },
    { id: 'nova.window.maximize', title: '窗口：最大化/还原', category: '窗口', run: () => ctx.windowAction('maximize') },
    { id: 'nova.window.close', title: '窗口：关闭', category: '窗口', run: () => ctx.windowAction('close') },
    // 后续任务占位
    { id: 'nova.git.clone', title: '克隆仓库…（T12 实现）', category: 'Git', run: () => {} },
    { id: 'nova.ai.chat', title: 'AI 对话（T8 实现）', category: 'AI', keybinding: 'Ctrl+L', run: () => {} },
  ];
}
