/**
 * Nova 插件协议 v1 —— 类型定义
 * 红线：核心极小，一切语言/编译器/AI/转换能力均为插件，按需下载。
 */

/** 协议版本号，宿主与插件共同遵守 */
export const NOVA_PROTOCOL_VERSION = 1 as const;

/** 宿主要求的引擎范围（semver range 字符串） */
export interface NovaEngines {
  nova: string;
}

/** 插件声明的权限（沙箱白名单，未声明即无权） */
export type NovaPermission =
  | 'fs:read'        // 读工作区文件
  | 'fs:write'       // 写工作区文件
  | 'network'        // 出站网络（依赖拉取、API 调用）
  | 'process'        // 派生子进程（编译器/构建）
  | 'terminal'       // 向内置终端写入
  | 'lsp'            // 注册/通信语言服务
  | 'dap'            // 注册调试适配器
  | 'git'            // 调用内置 Git
  | 'ai'             // 调用 AI 网关
  | 'ui';            // 注册 UI 扩展点

/** 贡献点：命令 */
export interface NovaCommandContribution {
  id: string;                 // 全局唯一，形如 "nova.languages.install"
  title: string;              // 命令面板中显示名
  category?: string;          // 分组（如 "语言"、"Git"）
  icon?: string;              // codicon 名或插件内资源路径
}

/** 贡献点：键位绑定 */
export interface NovaKeybindingContribution {
  command: string;
  key: string;                // 形如 "ctrl+k ctrl+s"（Monaco 风格）
  when?: string;              // 上下文条件表达式
}

/** 贡献点：语言（语言包插件核心） */
export interface NovaLanguageContribution {
  id: string;                 // 如 "cpp"
  extensions: string[];       // 如 [".cpp", ".hpp"]
  aliases?: string[];
  configuration?: string;     // 语言配置（注释、括号）相对路径
  /** TextMate 语法文件（vscode-textmate 可读的 tmLanguage.json） */
  textmate?: string;
  /** Tree-sitter grammar（wasm 文件路径，按需下载不随包内置） */
  treeSitter?: string;
  /** LSP 启动命令（由语言包插件提供，宿主不内置任何语言服务） */
  lsp?: { command: string; args?: string[] };
}

/** 贡献点：主题 */
export interface NovaThemeContribution {
  id: string;
  label: string;
  type: 'dark' | 'light' | 'hc';
  path: string;               // 主题 JSON 相对路径
}

/** 贡献点：设置项 schema（设置中心 GUI 由其渲染） */
export interface NovaSettingContribution {
  key: string;
  type: 'string' | 'number' | 'boolean' | 'enum';
  default: unknown;
  enum?: string[];
  description?: string;
}

/** 贡献点：侧栏视图 */
export interface NovaViewContribution {
  id: string;
  title: string;
  container: 'sidebar' | 'panel' | 'bottom';
  icon?: string;
}

/** 贡献点：调试器适配（DAP） */
export interface NovaDebuggerContribution {
  /** 调试器类型 id（如 hello/cpp/node） */
  type: string;
  label: string;
  /** DAP 服务器启动命令（args 支持 ${pluginRoot} 占位） */
  command: string;
  args?: string[];
  /** 适用文件扩展名（如 [".hello"]） */
  extensions: string[];
}

export interface NovaContributes {
  commands?: NovaCommandContribution[];
  keybindings?: NovaKeybindingContribution[];
  languages?: NovaLanguageContribution[];
  themes?: NovaThemeContribution[];
  settings?: NovaSettingContribution[];
  views?: NovaViewContribution[];
  debuggers?: NovaDebuggerContribution[];
}

/** 激活事件（懒加载：命中才 activate，核心不预载任何插件） */
export type NovaActivationEvent =
  | `onLanguage:${string}`
  | `onCommand:${string}`
  | 'onStartup'
  | 'onView:sidebar'
  | 'onTerminal';

/** 更新来源（自动更新 + 可回退） */
export interface NovaUpdateSource {
  kind: 'github' | 'marketplace' | 'url';
  /** github: "owner/repo"；url: 下载地址模板 */
  source: string;
  channel?: 'stable' | 'beta';
}

/** 插件清单（nova.plugin.json） */
export interface NovaManifest {
  /** 协议版本，必须为 1 */
  protocol: typeof NOVA_PROTOCOL_VERSION;
  /** 反向域名唯一 id，如 "nova.languages.cpp" */
  id: string;
  name: string;
  /** semver */
  version: string;
  publisher?: string;
  description?: string;
  /** 入口模块（相对插件根目录，ESM） */
  main?: string;
  /** 渲染端 UI 入口（可选，贡献 webview/视图时提供） */
  ui?: string;
  engines: NovaEngines;
  activationEvents?: NovaActivationEvent[];
  contributes?: NovaContributes;
  /** 沙箱权限白名单 */
  permissions?: NovaPermission[];
  /** 依赖的其他插件 id（宿主负责拓扑排序加载） */
  dependencies?: string[];
  update?: NovaUpdateSource;
}

/** 插件安装状态（宿主内部生命周期） */
export type PluginState =
  | 'installed'
  | 'loaded'
  | 'activated'
  | 'deactivated'
  | 'uninstalled'
  | 'error';

/** 插件生命周期钩子（宿主调用的插件导出接口） */
export interface NovaPlugin {
  activate(ctx: NovaPluginContext): void | Promise<void>;
  deactivate?(): void | Promise<void>;
}

/** 宿主注入给插件的受权限约束的上下文 */
export interface NovaPluginContext {
  readonly manifest: NovaManifest;
  /** 受 fs:read 权限约束的文件读取 */
  readFile(path: string): Promise<string>;
  /** 受 fs:write 权限约束的文件写入 */
  writeFile(path: string, content: string): Promise<void>;
  /** 注册命令（受 ui 权限） */
  registerCommand(id: string, handler: (...args: unknown[]) => unknown): void;
  /** 日志 */
  log(message: string): void;
}
