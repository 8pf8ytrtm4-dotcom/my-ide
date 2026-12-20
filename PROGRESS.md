# Nova IDE — PROGRESS

> 每完成一个任务回写本文件。任务队列 T1~T17。

## 当前状态
- **进行中**：T5 语言包插件（T1~T4 已完成）

## 已完成

### T4 ✅ 插件宿主：schema / 生命周期 / 权限沙箱（2026-12-20）
- `core/src/plugin-host/`：`host.ts`（发现→加载→激活→命令调用→停用→卸载→dispose）、`worker.ts`（每插件一个 worker_thread，RPC 通道）、`rpc.ts`（消息协议+PermissionDenied）、`semver.ts`（engines 极简 range 校验）。
- 沙箱：宿主侧权限门卫（fs:read/fs:write/ui/log 白名单）+ 路径围栏（仅插件根目录+工作区）；未声明即拒绝。
- 懒加载：worker 仅在 activate 时创建；依赖递归先加载（成环检测）；主动 terminate 不误报崩溃（exit 守卫修复）。
- 示例插件：`plugins/languages/nova-hello-lang`（fs:read+ui，读自身清单+注册命令）、`plugins/ai/nova-ai-guard`（零权限，readFile 被拦截）。
- Schema：`docs/nova.plugin.schema.json`（与 validate.ts 语义一致，供编辑器/市场）。
- 验证：`npm run demo:host -w @nova/core` 全绿——发现2插件→激活→命令返回 `Hello, Nova!`→沙箱拦截 `PermissionDenied`→停用干净无误报。
### T3 ✅ Monaco 编辑器 + Tab/分屏 + 文件树读写（2026-12-20）
- Rust 侧自定义命令：`pick_folder`(rfd) / `read_dir`(目录优先排序) / `read_file`(UTF-8 lossy, 4MB 限) / `write_file`。
- 前端：`fs.ts`（Tauri invoke + 浏览器 mock /demo 工作区降级）、`useWorkspace.ts`（目录树懒加载、文档缓存、编辑器分组状态机）、`FileTree.tsx`、`EditorArea.tsx`（Tab 条+脏点+关闭、分组分屏）、`editor/monacoSetup.ts`。
- 快捷键：Ctrl+O 打开、Ctrl+S 保存、Ctrl+\ 分屏、Ctrl+K/B 沿用；命令面板同步补齐。
- 修复：Monaco 主题色禁 alpha（rgba 崩溃白屏）→ 硬编码 #RRGGBB 三色板；monaco 0.58 exports 映射 → 改用包根入口 `monaco-editor`；`Ctrl+\` 未绑全局 → 已补。
- 验证（浏览器 4 轮 PASS）：树加载→打开 main.c→Monaco 语法高亮→编辑脏点→Ctrl+S 消点→Ctrl+\ 双分组→控制台零错误。
- [需核实] 真实磁盘读写与原生目录对话框：Rust 命令代码就绪，待桌面窗口人工点验（浏览器环境走 mock）。
### T2 ✅ 毛玻璃窗口壳 + 主题系统 + 命令面板（2026-12-20）
- 技术：Tauri 2（cargo 修复后定稿）+ React 18 + Tailwind 4 + Vite 6。
- 结构：`shell/{index.html,vite.config.ts,src/,src-tauri/}`，npm workspace `@nova/shell`。
- UI：自绘标题栏（拖拽+窗口按钮）、活动栏（文件/Git/AI/插件）、侧栏四视图、编辑区占位、状态栏（分支/UTF-8/主题）、命令面板（Ctrl+K，模糊过滤+键盘导航）。
- 主题：暗/亮/高对比三套 CSS 变量 + 毛玻璃 `backdrop-filter`，高对比自动关模糊；localStorage 持久化；动效 150ms ≤200ms 红线。
- 修复：vite 监视 `src-tauri/target` 导致 EBUSY 崩溃（`watch.ignored`）；rust-std 组件"假安装"（remove/add 修复）；crates.io 直连卡死（rsproxy 镜像，见 DECISIONS D7）；生成 `app-icon.png` + `tauri icon` 全套图标。
- 验证：tsc -b ✔、vite build ✔、cargo build ✔、浏览器 PASS（结构/渐变/半透明/无控制台错误）、命令面板+主题切换 PASS（data-theme=light）、`tauri dev` 实窗口 "Nova IDE" 截屏确认 ✔。
### T1 ✅ monorepo + 插件协议 v1 + GitHub 关联（2026-12-20）
- 目录：`core/ plugins/{languages,compilers,ai,converters}/ installer/ docs/`，npm workspaces，根 tsconfig references。
- 协议 v1：`core/src/protocol/{types,validate,index}.ts`（零依赖校验器，返回全部错误）+ `docs/plugin-protocol-v1.md`。
- `@nova/core` CoreEngine：注册/依赖检查/按后缀语言识别（最长后缀优先）。
- 构建：`build.cmd`（tsc -b）通过；`run.cmd` → demo 输出校验/注册/识别全流程 ✔。
- GitHub：origin → `https://gh-proxy.com/https://github.com/8pf8ytrtm4-dotcom/my-ide.git`，main 已推送 `0d3b096`；PAT 存 Windows 凭据管理器（host gh-proxy.com）。
- 修复：rustup cargo 组件损坏（remove/add）；全局 insteadOf 指向失效 ghproxy.com（本仓库用绝对 URL 绕开）。

## 任务队列
| # | 任务 | 状态 |
| --- | --- | --- |
| T1 | monorepo(core/plugins/{languages,compilers,ai,converters}/installer/docs) + 插件协议 v1 | ✅ DONE |
| T2 | 毛玻璃窗口壳 + 主题系统 | ✅ DONE |
| T3 | Monaco/CodeMirror + Tab/分屏 + 文件树 | ✅ DONE |
| T4 | 插件宿主：schema/生命周期/权限沙箱 | ✅ DONE |
| T5 | 语言包插件(TextMate+Tree-sitter) + 后缀识别 | ⬜ |
| T6 | LSP 客户端 + DAP 调试 | ⬜ |
| T7 | 内置终端 xterm.js 多 Shell 分屏 | ⬜ |
| T8 | AI 网关（多 provider/补全/对话/RAG） | ⬜ |
| T9 | 工具链管理器（PATH/自定义/多版本/MSYS2 探测） | ⬜ |
| T10 | 依赖识别与自动拉取 | ⬜ |
| T11 | 文档转换 + 编码检测转换 | ⬜ |
| T12 | GitHub OAuth/克隆/PR/Release/同步 | ⬜ |
| T13 | 自动更新（可回退） | ⬜ |
| T14 | 容器/虚拟机与远程开发 | ⬜ |
| T15 | 设置中心 + 快捷键 + 命令面板全量 | ⬜ |
| T16 | 安装器模块化（默认最小） | ⬜ |
| T17 | 打包发布(Windows) + 冒烟测试 + README | ⬜ |

## 已知问题
- rustup 的 cargo 组件曾损坏（toolchain 内 cargo.exe 缺失），修复进行中，影响 Tauri 选型（见 DECISIONS.md）。
- 本机无 `gh` CLI，GitHub 推送走 git + 凭据管理器。

## 下一步
- T5：语言包插件（TextMate+Tree-sitter）+ 后缀→语言识别与"安装语言包"提示。
