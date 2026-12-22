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
  debugStart: () => void;
  debugStop: () => void;
  debugNext: () => void;
  debugStepIn: () => void;
  toggleDebugPanel: () => void;
  toggleTerminal: () => void;
  openAi: () => void;
  toggleInline: () => void;
  openTools: () => void;
  openUpdates: () => void;
  openContainers: () => void;
  openSettings: () => void;
  /** T18 编译运行（Sameko-GCC） */
  buildOnly: () => void;
  runOnly: () => void;
  buildRun: () => void;
  openDeps: () => void;
  convertToHtml: () => void;
  convertToMd: () => void;
  encToUtf8: () => void;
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
    { id: 'nova.theme.cycle', title: '切换主题（暗/亮/高对比）', category: '外观', keybinding: 'Ctrl+Alt+T', run: ctx.cycleTheme },
    // 调试
    { id: 'nova.debug.start', title: '调试：启动/继续（当前文件）', category: '调试', keybinding: 'F5', run: ctx.debugStart },
    // T18 对齐 Sameko：F10/F11 归运行，调试单步让位到 Ctrl+Shift 组合
    { id: 'nova.debug.next', title: '调试：单步跳过', category: '调试', keybinding: 'Ctrl+Shift+F10', run: ctx.debugNext },
    { id: 'nova.debug.stepIn', title: '调试：单步进入', category: '调试', keybinding: 'Ctrl+Shift+F11', run: ctx.debugStepIn },
    { id: 'nova.debug.stop', title: '调试：停止', category: '调试', keybinding: 'Shift+F5', run: ctx.debugStop },
    { id: 'nova.debug.togglePanel', title: '调试：显示/隐藏调试面板', category: '调试', run: ctx.toggleDebugPanel },

    // T18 编译运行（Sameko 快捷键习惯）
    { id: 'nova.build.compile', title: '运行：仅编译（Sameko-GCC）', category: '运行', keybinding: 'F9', run: ctx.buildOnly },
    { id: 'nova.build.run', title: '运行：仅运行（已有二进制）', category: '运行', keybinding: 'F10', run: ctx.runOnly },
    { id: 'nova.build.buildRun', title: '运行：编译并运行', category: '运行', keybinding: 'F11', run: ctx.buildRun },
    // 终端
    { id: 'nova.term.toggle', title: '终端：显示/隐藏终端面板', category: '终端', keybinding: 'Ctrl+`', run: ctx.toggleTerminal },
    // AI（T8）
    { id: 'nova.ai.open', title: 'AI：打开 AI 助手侧栏', category: 'AI', keybinding: 'Ctrl+L', run: ctx.openAi },
    { id: 'nova.ai.inlineToggle', title: 'AI：行内补全 开/关', category: 'AI', run: ctx.toggleInline },
    // 工具链（T9）
    { id: 'nova.tools.open', title: '工具链：打开工具链侧栏（探测 PATH/自定义/MSYS2）', category: '工具链', run: ctx.openTools },
    { id: 'nova.updates.open', title: '更新中心：检查本体/编译器/库更新与回退', category: '更新', run: ctx.openUpdates },
    { id: 'nova.containers.open', title: '容器与远程：Docker/WSL 检测、SSH 远程连接', category: '容器', run: ctx.openContainers },
    { id: 'nova.settings.open', title: '设置：打开设置中心（常规/快捷键/JSON）', category: '视图', run: ctx.openSettings },
    // 依赖（T10）
    { id: 'nova.deps.open', title: '依赖：识别清单并在终端拉取', category: '依赖', run: ctx.openDeps },
    // 文档转换 / 编码（T11）
    { id: 'nova.convert.toHtml', title: '转换：当前 Markdown → HTML（另存同名 .html）', category: '转换', run: ctx.convertToHtml },
    { id: 'nova.convert.toMd', title: '转换：当前 HTML → Markdown（另存同名 .md）', category: '转换', run: ctx.convertToMd },
    { id: 'nova.enc.toUtf8', title: '编码：当前文件转换为 UTF-8（原地写回）', category: '转换', run: ctx.encToUtf8 },
    // 窗口
    { id: 'nova.window.minimize', title: '窗口：最小化', category: '窗口', run: () => ctx.windowAction('minimize') },
    { id: 'nova.window.maximize', title: '窗口：最大化/还原', category: '窗口', run: () => ctx.windowAction('maximize') },
    { id: 'nova.window.close', title: '窗口：关闭', category: '窗口', run: () => ctx.windowAction('close') },
    // 后续任务占位
    { id: 'nova.git.clone', title: '克隆仓库…（T12 实现）', category: 'Git', run: () => {} },
    { id: 'nova.ai.chat', title: 'AI 对话（已并入 AI 助手侧栏）', category: 'AI', run: ctx.openAi },
  ];
}
