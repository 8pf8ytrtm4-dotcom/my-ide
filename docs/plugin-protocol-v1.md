# Nova 插件协议 v1

> 协议版本：`protocol: 1`。宿主与插件共同遵守；破坏性变更必须升到 v2 并保留 v1 加载器至少一个大版本。

## 1. 设计红线

1. **核心极小（<30MB）**：语言、编译器、SDK、AI、虚拟机、文档转换全部是插件，按需下载，绝不内置全家桶。
2. **最小安装**：安装器只装 Core；语言包/编译器/AI 模型/转换器全部勾选安装。
3. **懒加载**：插件只有在 `activationEvents` 命中时才 `activate`，核心启动不预载任何插件。
4. **权限沙箱**：插件清单必须显式声明 `permissions`，宿主只注入受权限约束的 API；未声明即无权。
5. **可回退**：插件可锁定版本、可降级；更新失败自动回退到上一个可用版本。

## 2. 清单 `nova.plugin.json`

```jsonc
{
  "protocol": 1,                       // 必须为 1
  "id": "nova.languages.cpp",          // 反向域名唯一 id
  "name": "C/C++ 语言包",
  "version": "1.2.0",                  // semver
  "publisher": "nova",
  "description": "...",
  "main": "index.js",                  // 宿主进程入口（ESM）
  "ui": "ui.js",                       // 可选：渲染端入口
  "engines": { "nova": ">=0.1.0" },
  "activationEvents": ["onLanguage:cpp", "onCommand:nova.lang.cpp.installLsp"],
  "contributes": { /* 见 §3 */ },
  "permissions": ["fs:read", "network", "lsp"],   // 见 §5
  "dependencies": ["nova.base.common"],           // 宿主拓扑排序加载
  "update": { "kind": "github", "source": "owner/repo", "channel": "stable" }
}
```

校验规则（`core/src/protocol/validate.ts`）：
- `protocol` 必须为 `1`；`id`、`name`、`version`（semver）、`engines.nova` 必填；
- `permissions` 只能是 §5 白名单内的值；
- 返回**全部**错误而非首个，便于一次修完。

## 3. 贡献点（contributes）

| 贡献点 | 用途 |
| --- | --- |
| `commands[]` | `{id, title, category, icon}` → 命令面板（Ctrl+K） |
| `keybindings[]` | `{command, key, when}`，key 为 Monaco 风格 `ctrl+k ctrl+s` |
| `languages[]` | `{id, extensions, aliases, configuration, textmate, treeSitter, lsp}` |
| `themes[]` | `{id, label, type: dark\|light\|hc, path}` |
| `settings[]` | `{key, type, default, enum?, description}` → 设置中心 GUI 自动渲染 |
| `views[]` | `{id, title, container: sidebar\|panel\|bottom, icon}` |

**语言包插件**是 `languages[]` 的唯一来源：TextMate 语法负责高亮，Tree-sitter（wasm，按需下载）负责结构化，`lsp.command` 负责补全/跳转/诊断。宿主按文件后缀匹配 `extensions`（最长后缀优先），未匹配时 UI 提示"安装语言包"，从市场拉取。

## 4. 生命周期与状态机

```
install → installed → load → loaded → activate → activated
                ↑                              |
                └──── deactivate ←─────────────┘
任意状态 → uninstall → uninstalled；校验失败/加载异常 → error（可重试）
```

插件入口导出：

```js
export async function activate(ctx) { /* ctx 受权限约束 */ }
export async function deactivate() {}
```

`NovaPluginContext` 由宿主注入：`readFile/writeFile`（受 `fs:read/fs:write` 约束）、`registerCommand`（受 `ui` 约束）、`log`。

## 5. 权限白名单（沙箱）

| 权限 | 能力 |
| --- | --- |
| `fs:read` / `fs:write` | 读写工作区内文件 |
| `network` | 出站网络（依赖拉取、市场、API） |
| `process` | 派生子进程（编译器、构建） |
| `terminal` | 向内置终端写入 |
| `lsp` / `dap` | 注册语言服务 / 调试适配器 |
| `git` | 调用内置 Git |
| `ai` | 调用 AI 网关 |
| `ui` | 注册命令与 UI 扩展 |

未声明的权限对应的宿主 API 直接抛 `PermissionDenied`，插件进程级隔离（worker_threads/子进程，[需核实：Node 版本对 worker 内 vm 权限的限制，降级方案：child_process + IPC 白名单]）。

## 6. 插件来源

`update.kind`: `github`（GitHub 仓库/Release）| `marketplace`（官方市场）| `url`（直链）。三者都必须能锁定版本与回退。

## 7. 版本兼容

- 宿主 `engines.nova` 用 semver range 校验，不满足则拒绝激活并提示升级宿主或降级插件。
- 协议字段只增不改；新增可选字段不升版本，语义变更升 `protocol`。
