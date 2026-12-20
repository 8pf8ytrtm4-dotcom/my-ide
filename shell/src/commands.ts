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
}

export function buildCommands(ctx: CommandContext): Command[] {
  return [
    // 视图
    { id: 'nova.view.toggleSidebar', title: '切换侧栏显示/隐藏', category: '视图', keybinding: 'Ctrl+B', run: ctx.toggleSidebar },
    { id: 'nova.view.commandPalette', title: '打开命令面板', category: '视图', keybinding: 'Ctrl+K', run: ctx.openPalette },
    // 外观
    { id: 'nova.theme.cycle', title: '切换主题（暗/亮/高对比）', category: '外观', keybinding: 'Ctrl+K Ctrl+T', run: ctx.cycleTheme },
    // 窗口
    { id: 'nova.window.minimize', title: '窗口：最小化', category: '窗口', run: () => ctx.windowAction('minimize') },
    { id: 'nova.window.maximize', title: '窗口：最大化/还原', category: '窗口', run: () => ctx.windowAction('maximize') },
    { id: 'nova.window.close', title: '窗口：关闭', category: '窗口', run: () => ctx.windowAction('close') },
    // 后续任务占位（T3 起逐步点亮）
    { id: 'nova.file.open', title: '打开文件…（T3 实现）', category: '文件', keybinding: 'Ctrl+O', run: () => {} },
    { id: 'nova.file.save', title: '保存文件（T3 实现）', category: '文件', keybinding: 'Ctrl+S', run: () => {} },
    { id: 'nova.git.clone', title: '克隆仓库…（T12 实现）', category: 'Git', run: () => {} },
    { id: 'nova.ai.chat', title: 'AI 对话（T8 实现）', category: 'AI', keybinding: 'Ctrl+L', run: () => {} },
  ];
}
