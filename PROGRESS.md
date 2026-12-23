# Nova IDE — PROGRESS

> 每完成一个任务回写本文件。任务队列 T1~T17 + T18。

## 当前状态
- **T1~T16、T18 全部完成**；T17 打包发布完成 → **任务队列清空**，进入 TODO 池迭代。

## 已完成

### T17 ✅ 打包发布（Windows NSIS）+ 冒烟测试 + README（2026-12-23）
- `tauri.conf.json` bundle 启用（targets: nsis、currentUser 安装模式、图标集）；`build-installer.bat`（**纯 ASCII bat**——含中文注释的 bat 被 cmd 按 GBK 解析会破坏命令结构，教训）。
- **NSIS 离线布防（网络被墙的完整解法，见 D24）**：`tauri build` 下载 `nsis-3.13.zip` 报 `Peer disconnected`/`timeout: global` → 从 tauri-v2.13.1 源码（GitHub API 直连可取）确认缓存逻辑：`%LOCALAPPDATA%\tauri\NSIS-3.13\`（**目录名带版本后缀**）+ `NSIS.exe` SHA1=`6D45D4E8...` 校验 + `Plugins\x86-unicode\additional\nsis_tauri_utils.dll`（nsis_tauri_utils-v0.6.1 的 zip 资产，非 dll 直链）→ 全部经 gh-proxy 手工下载布防后缓存命中，打包通过。
- **产物**：`Nova IDE_0.1.0_x64-setup.exe` **4.20 MiB**（核心 <30MB 红线达标）。
- **冒烟**：`/S /D=C:\NovaSmoke` 静默安装 exit 0 → `nova-shell.exe` 启动 → 窗口标题 "Nova IDE"、内存 28MB ✔（产物 exe 名为 crate 名 nova-shell 而非 productName，记 TODO 调 `mainBinaryName`）。
- **发布**：GitHub Release `v0.1.0`（PAT 创建 + uploads.github.com 上传 setup.exe 4.2MB，body 含 SHA256 与特性清单）→ https://github.com/8pf8ytrtm4-dotcom/my-ide/releases/tag/v0.1.0 —— 更新中心（T13）从此可读到真实 Release。
- **README.md**：特性表 / 快速开始 / 快捷键表 / 目录结构 / 设计文档链接。

### T16 ✅ 模块化安装器：组件中心（默认最小安装）（2026-12-21）
- **设计**：安装器 = 应用内"组件中心"侧栏视图（📦入口，HeaderBar 面板组）——**默认最小安装：仅 Nova Core 必装（~10MB）**，其余组件按需；NSIS 安装包组件勾选页随 T17 打包提供。
- `shell/src/installer.ts`：7 项组件清单（核心【必装】/ Sameko-GCC 工具链 / 语言包 / 文档转换引擎 / AI 网关 / GitHub 集成 / 示例工作区）+ **真实探测**——GCC 探 `c:\IDE\Sameko-GCC\bin\g++.exe` 目录（不在 PATH，D21）+ tool_detect PATH 兜底；转换引擎真实跑 `convertDoc`；AI/GitHub 探 localStorage 配置键（nova.ai.config / nova.github.pat）；示例探 nova_workspace+readDir。
- `components/ComponentsPanel.tsx`：分类分组 + 状态徽章（已安装/未配置/未安装）+ 探测详情 + 跳转动作（工具链管理器/插件市场/AI/Git）。
- 接线：SidebarView 加 `'components'`（ActivityBar 类型 + Sidebar TITLES/渲染 + onNavigate 穿透 App）。
- E2E（chrome-devtools）：点📦 → 面板渲染 7 组件，状态全部正确（Core/语言/转换=已安装；AI/GitHub=未配置）✔。**桌面端组件状态截图待 computer-use 扩展恢复后补**（扩展间歇 6001；浏览器端 tool_detect/nova_workspace 走 mock 是已知降级）。
- 提交 `280f800`。

### T18 ✅ Sameko 风格集成（UI 复刻 + Sameko-GCC + 内置半屏浏览器）（2026-12-21）
- **T18.1 顶部 header**：`HeaderBar.tsx` 替代 TitleBar+ActivityBar——54px（Sameko --header-height）+ Nova 胶囊 logo + 6 菜单（文件/编辑/查看/运行/AI/设置，点外关闭）+ 4 组分组工具栏（文件/编辑/运行/面板，Win11 taskbar 风格 36×34 圆角10）+ 窗口按钮；菜单与工具栏均走命令表。
- **T18.3 胶囊 tab + 卡片布局**：EditorArea Tab 改 `h-8 rounded-full` 胶囊（active accent 描边+填充、非 active hover 上浮、×圆形红底）；App 布局改 **侧栏与编辑器各自独立圆角 20px 卡片、gap-3/p-3**（Sameko --radius:20px 浮动卡片），终端/debug 面板收进编辑器卡片底部，状态栏全宽贴底（h-7）。
- **T18.4 状态栏**：补 **行列（Monaco onDidChangeCursorPosition→App state）、语言（langFor）、缩进（settings.tabSize）**——`cpp | 空格2 | 第1行，1列 | UTF-8`。
- **T18.5 Sameko-GCC 编译链**：`compileOf(file)`（.c→gcc c17 / .cpp 系→g++ c++23，同目录产物）→ `buildAction` → 终端 `cmd && exe`；命令表 `nova.build.compile/run/buildRun` **F9/F10/F11**（与 Sameko 一致），调试单步让位 Ctrl+Shift+F10/F11，F5/Shift+F5 调试保留；工具栏运行组 canBuild 门控。Sameko-GCC（1.24GB winlibs）已复制 `c:\IDE\Sameko-GCC`（.gitignore）。
- **T18.6 内置半屏浏览器**：`BrowserPanel.tsx` iframe 嵌编辑器右半——地址栏（回车访问、无点降级搜索）+ **题库预设洛谷/Codeforces/力扣/AtCoder/AcWing** + 登录态随 WebView2 存储持久 + X-Frame-Options 拒载时"外部打开"兜底（open_url）；HeaderBar 面板组 🌐 按钮（active 态）。
- **E2E**：computer-use 真机——hello.cpp 打开→胶囊 tab+运行组启用 → 点 F11 → **终端真实执行 `Sameko-GCC\bin\g++.exe -g -std=c++23 -o hello hello.cpp && hello.exe` 输出 `Hello from Nova + Sameko-GCC!`/`sum = 3`** ✔；chrome-devtools DOM 断言（header 54px/菜单 6 项/工具栏 24 钮/卡片 20px/状态栏行列 ✔）+ 运行菜单下拉（仅编译F9/仅运行F10/编译运行F11/调试F5 ✔）+ 浏览器面板（预设 5 项、输入 URL→iframe src、面板 367×575 ✔）。
- **验证路径备忘**：computer-use 扩展（ide_mcp.config.ext.computer-use）间歇性 6001 断连——断连时用 **chrome-devtools MCP 连 http://localhost:1420** 做 DOM 级验证（UI 渲染/交互可测，仅 Tauri invoke 功能不可测）。
- 提交：`06ab7b8`（18.1-18.5）、`5bf23ee`（18.6）。

### T15 ✅ 设置中心（JSON+GUI）+ 快捷键系统 + 命令面板全量（2026-12-21）
- `settings/store.ts`：**settings.json 单一数据源**（`%APPDATA%/NovaIDE/settings.json`，浏览器降级 localStorage，迁移旧 nova.theme 键）——GUI 与 JSON 视图共用读写；含 theme/fontSize/fontFamily/tabSize/defaultShell/aiInline/keybindings；useSettings hook 订阅。
- `components/SettingsPanel.tsx`：三 tab——常规（主题三选/字号/字体/Tab宽度/默认Shell/AI行内开关/恢复默认）、**快捷键**（命令列表 + 录制按键组合 + 还原）、**JSON**（原始文本直接编辑、应用即持久化）。
- `keymap.ts`：comboOf/matchCombo（规范化 Ctrl→Alt→Shift→键，Ctrl 含 Meta）；**App 全局 keydown 改为查表分发**（命令表默认 keybinding + settings.keybindings 覆盖；chord 多段序列跳过记 TODO；面板类命令保持开关语义）。
- 设置联动：EditorArea 字号/字体/Tab 宽度即时生效（editor.updateOptions + 全模型 updateOptions）、TerminalPanel 默认 Shell 初始化、主题统一走 store（theme.ts 保留列表/nextTheme）、主题默认键改 Ctrl+Alt+T、AI Ctrl+L 接入分发。
- 命令面板全量 26+ 条（新增 nova.settings.open"设置"分类）。
- E2E：设置面板三 tab 渲染 ✔ → GUI 改字号 → **settings.json 实时写盘验证**（fontSize 持久化，GUI/JSON 双向闭环）✔ → build ✔。快捷键录制与 JSON 应用的按键级 E2E 简化为代码审查（记 TODO 补）。

### T18 预研：Sameko Dev C++ 集成（2026-12-21，用户新需求）
- 用户要求：以 Sameko Dev C++ 为模板（UI 格式差不多）+ 加内置浏览器（半屏，登录题库后直接访问）。
- **调研结论：Sameko 是 MIT 开源**（`QuangquyNguyenvo/Sameko-Dev-CPP`，Electron+Monaco，v1.6.1）——**无需反编译**，源码已解压至 `c:\IDE\sameko-reference`（保留 MIT LICENSE；直接用开源源码合法，反编译搬代码被否决：版权在复制时产生 + 伪代码不可维护）。
- **Sameko-GCC 工具链已复制**：`c:\IDE\Sameko-GCC`（1.24GB/37377 文件，winlibs GCC 16.1.0 + GDB 17.2 + CMake 4.3 + Ninja 完整套装）。
- Sameko UI 已截图研究：顶部一体化菜单+工具栏（新建/仅编译F9/仅运行F10/编译运行F11/调试/断点/面板切换/设置）、标签页编辑器、右侧测试用例面板（输入/预期/输出对比）、底部 dock（终端/问题/测试/对拍）、状态栏（行列/缩进/C++23）。
- 源码结构已梳理：`src/index.html`(176KB) + `src/styles/`（base/toolbar/panel-layout/themes）+ `renderer/app/`（layout/build/settings）+ `features/`（terminal/file-explorer/debugger）。

### T14 ✅ 容器/虚拟机与远程开发（2026-12-21）
- 新侧栏视图"容器与远程"（ActivityBar 立方体图标 + 命令面板"容器"分类）。
- Rust `runtime_detect`：docker/podman 用 PATH 探测；**WSL 必须用 `wsl --list --quiet` 退出码判断**（wsl.exe 始终存在于 System32，仅探测文件会误报）；ssh 同 PATH。
- 面板四段：运行时徽章（红绿点）、容器（未装 → winget 安装 Docker Desktop/Podman 引导 + 官网链接）、WSL2（未启用 → `wsl --install` 一键终端执行）、SSH 远程（连接 CRUD 持久化 `%APPDATA%/NovaIDE/ssh.json` → "连接"经终端 `ssh [-p port] user@host` 直连）。
- 真机 E2E：徽章 Docker✗ Podman✗ WSL✗ SSH✓（与本机真实环境逐一吻合）✔ → 容器/WSL 段如实降级为安装引导 ✔ → 保存连接 local-ssh/127.0.0.1:22（持久化+列表渲染）✔ → 点"连接"→ 终端真实执行 `ssh 127.0.0.1` → `Connection refused`（本机无 sshd，输出正确）✔。
- **远程 IDE 全量**（VS Code Remote 架构：远程 LSP/文件系统挂载）记 TODO，MVP = 终端直连。

### T14 期间的工具链事故与修复（重要教训）
- T13 E2E 点的 `rustup update` 真实执行后组件损坏：rustc.exe/rust-std 丢失，且 rustup 清单报 "up to date"（**假安装再现**，同 D3 历史问题）。
- 修复：`rustup component remove rustc/rust-std` → `add`（remove 清清单后 add 才真正下载）；**rustup 默认 dist server 国内下载卡死在 0 字节 → 持久化用户环境变量 `RUSTUP_DIST_SERVER=https://rsproxy.cn`、`RUSTUP_UPDATE_ROOT=https://rsproxy.cn/rustup`**（与 D7 cargo 镜像同源）。
- 连带影响：tauri dev 两次启动失败（端口 1420 被残留 vite 占用 → 杀进程释放；E0463 全量编译失败 → std 修复后 1m36s 编译成功）。
- 教训：**更新类按钮的 E2E 会真实改变本机环境**——后续 T15~T17 演示更新类操作需预判副作用。

### T13 ✅ 自动更新中心（本体/编译器/库/插件/模型）+ 回退入口（2026-12-21）
- 新侧栏视图"更新中心"（ActivityBar 下载图标 + 命令面板"更新"分类）。
- **本体**：`updates/check.ts` 走 GitHub Releases API（真实网络）→ 当前 v0.1.0 vs 最新，历史 Release 列表 = 回退下载入口；无 release 时如实显示"暂无发布（T17 首发后可下载）"。自动替换需 tauri-plugin-updater + 签名密钥，记 TODO。
- **编译器**：tool_detect 实扫 → node/python/rustc/git 各带"更新"按钮（预设命令 → 终端执行）；回退 = T9 工具链多版本切换。
- **库**：`npm outdated`（检查过期）+ `npm ci`（按 lockfile 精确回装 = 库的回退点）。
- **插件**：语言包随本体版本回退；插件级快照回退随插件市场安装流程，记 TODO。**模型**：mock 模式无模型文件，真实 provider 后列模型清单回退。
- 真机 E2E：打开更新中心 → 检查更新显示真实 API 空结果 ✔ → 工具链段渲染 4 项+版本 ✔ → 点 rustc"更新" → 终端真实执行 `rustup update`（下载组件中）✔。

### T12 ✅ GitHub 集成：认证 / 克隆 / 提交同步 / PR·Release（2026-12-21）
- 认证：PAT 登录（`git/api.ts` verifyToken → GET /user），Token 存 `%APPDATA%/NovaIDE/github.json`，启动自动重新验证；退出清除。OAuth 设备流需注册 GitHub App 拿 client_id，记 TODO。
- 源代码管理侧栏（`GitPanel`）：PAT 登录区、克隆表单（终端执行 `git clone` 到工作区父目录）、提交/状态/拉取/推送/同步（全部经 T7 终端执行、输出可见）、协作区读 `.git/config` 解析 origin → PR/Release/仓库页深链。
- Rust 新增 `open_url`（cmd /start 打开系统浏览器，仅 http/https）。
- 真机 E2E：PAT 验证 → 显示 `8pf8ytrtm4-dotcom`（真实 api.github.com 调用）✔；刷新后登录态自动恢复 ✔；提交 "T12 demo: initial commit" → 终端执行 → git log `58e7f4d`、工作区干净 ✔；添加 origin 后协作区出现 Pull Requests / Releases / 仓库页三个按钮 ✔。
- **网络**：api.github.com 可达（D7 实测），github.com 主站走 gh-proxy 或系统代理。

### T11 ✅ 文档转换引擎 + 编码检测转换（2026-12-21）
- 文档转换 `convert/docconv.ts`：Markdown→HTML（`marked` + 内联样式外壳模板）、HTML→Markdown（`turndown`），输出同名新文件不覆盖原文；命令面板"转换"分类两条命令。
- 编码 `convert/encoding.ts`：启发式检测（BOM → 严格 UTF-8 → UTF-16 空字节分布 → GBK/Big5 乱码率比较）+ 任意编码→UTF-8 原地写回；Rust 新增 `read_file_b64`（原始字节，不做 lossy）。
- 状态栏：活动文件编码实时显示（非 UTF-8 琥珀色 + tooltip 提示可转换）；`useWorkspace.reloadFile` 强制重读 + **EditorArea 增加 doc.content→模型回写 effect**（否则转换后编辑器仍是旧内容）。
- 真机 E2E：GBK 文件打开→状态栏"GBK"+乱码内容 ✔ →命令面板执行"转换为 UTF-8"→磁盘 116B(GBK)→161B(UTF-8)、编辑器显示正常中文、状态栏 UTF-8 ✔ →README.md 执行"转换为 HTML"→README.html 生成并自动打开（完整 HTML+高亮）✔。
- **修复的三个真实坑**：① 文件树 `loaded` 后不再重读——应用启动后新建的文件要整页刷新才出现（记录为已知行为，TODO 加刷新按钮）；② 转换后 Monaco 模型与 doc 不同步 → 新增回写 effect（onChange 双向等值，无循环）；③ 误点侧栏↻（是"打开文件夹"非刷新）弹出原生对话框，已取消。
- 反向编码转换（UTF-8→GBK 输出）需 iconv 类库，记 TODO。

### T10 ✅ 依赖识别与自动拉取（2026-12-20）
- 扫描器 `deps/scan.ts`：工作区根目录识别 7 种清单——package.json / requirements.txt / Cargo.toml / go.mod / composer.json / Gemfile / pom.xml，各自解析器（JSON、行解析、TOML 段、go require 块、Maven dependency 正则）+ 对应拉取命令。
- UI：活动栏新增"依赖"视图（`DepsPanel`）——清单卡片（生态标签/依赖 chips@版本/命令行预览）+ `▶ 拉取` 一键执行；命令面板"依赖：识别清单并在终端拉取"。
- 拉取链路复用 T7 终端：App `runCmdInTerminal` → 打开终端面板 → `pendingCmd` 投递 → 写入活跃会话（cwd=工作区根）。
- 真机 E2E：demo-workspace 加 `package.json`（left-pad+minimist）→ "1 个清单 · 2 个依赖" + chips ✔ → 点 ▶拉取 → 终端打开并**真实执行 `npm install`**（npm 输出 deprecated 警告，left-pad 下载中）✔。
- **修复的两个真实坑**：① pendingCmd 与面板自动建会话 StrictMode 竞态 → 等会话就绪+ref 单次投递（不自建会话）；② **ConPTY 回车是 `\r` 不是 `\n`**（`\n` 只换行不执行）。
- 决策：MVP 为"点击拉取"（显式触发），非打开工作区即自动安装（避免意外执行网络安装）；pyproject/CMakeLists 未解析记 TODO。

### T9 ✅ 工具链管理器：PATH / 自定义 / 多版本 / MSYS2 探测（2026-12-20）
- Rust `tool_detect(custom)`：PATH 手工扫描（PATHEXT 后缀，**优先带扩展名**——否则 npm 命中无后缀脚本拿不到版本）+ 逐个 `--version`（空则 `-version`）取首行 + MSYS2 常见目录探测（C:\msys64 等 + pacman 可用性）；已知 19 项（node/npm/python/pip/gcc/g++/clang/rustc/cargo/go/java/git/cmake/make/dotnet/php/ruby/perl/docker）。
- UI `ToolsPanel.tsx`：活动栏新增"工具链"视图——绿/黄/红状态点、版本+路径（tooltip 全路径）、来源标签（PATH/自定义/MSYS2）、缺失工具 chips、重新探测、自定义工具添加（名称+路径，多版本同名并存）+ 移除；配置持久化 `%APPDATA%/NovaIDE/tools.json`。
- 命令：`工具链：打开工具链侧栏`。
- 真机 E2E：探测"已发现 13 项 · 缺失 7 项"（node v24.16.0 / Python 3.12.3 / gcc+g++ MSYS2 16.2.0 / rustc+cargo 1.96.0 / openjdk 21 / git 2.56.1 / dotnet 11 / PHP 8.4.22 / msys2 pacman 可用）✔；npm 修复后 11.13.0（npm.cmd）✔；自定义 pythonB 添加→"已发现 14 项"+自定义标签+版本 Python 3.12.3+移除按钮✔。

### T8 ✅ AI 网关：多 Provider / 配置 / 补全 / 对话 / RAG（2026-12-20）
- 网关 `ai/gateway.ts`：统一 OpenAI 兼容协议（OpenAI/DeepSeek/Ollama/自定义 base URL）+ **演示模式（mock，离线流式回声）**；SSE 流式解析、`completeOnce` 单次补全；配置持久化到 `%APPDATA%/NovaIDE/ai.json`（新 Rust 命令 `nova_config_dir`，浏览器降级 localStorage）。
- RAG `ai/rag.ts`：工作区关键词检索（12 行滑窗、词频加权、跳过 node_modules/target/.git、二进制与 >64KB 排除），`buildContext` 注入 `文件:行号` 上下文；无 embedding 依赖即可用（向量检索记 TODO）。
- 行内补全 `ai/inline.ts`：Monaco InlineCompletionsProvider（monaco 0.58 需 `disposeInlineCompletions`），800ms 节流、行尾非空格才触发，开关持久化。
- UI `components/AiPanel.tsx`：侧栏 AI 视图——provider 下拉、⚙ 配置表单（baseURL/key/model/补全开关）、流式对话气泡、RAG 引用 chips（点击开文件）、建索引/清空、消息 localStorage 持久化。
- 命令：`AI：打开 AI 助手侧栏 (Ctrl+L)`、`AI：行内补全 开/关`。
- 真机 E2E：AI 侧栏渲染 ✔、mock 流式回复 ✔、自动索引"索引 2 文件" ✔、RAG 上下文注入（greet 查询命中 hello.hello:1/:13）✔、引用 chips ✔、编辑器输入 `zzzz` 后 ghost text `/* TODO: AI 补全（演示模式示意） */` ✔。
- [需核实] 真实 provider（OpenAI/DeepSeek/Ollama）HTTP 路径代码就绪但未用真实密钥验证；Ollama 需设 `OLLAMA_ORIGINS` 放行。

### T7 ✅ 内置终端 xterm.js 多 Shell 分屏（2026-12-20）
- Rust：`portable-pty 0.8`（ConPTY）——`term_start/term_write/term_resize/term_kill`，输出经 `term-data/term-eof` 事件 base64 转发；支持 cmd/PowerShell/pwsh/bash，cwd=工作区根。
- 前端：`ipc/term.ts`（与 proc.ts 同构的监听分发）+ `components/TerminalPanel.tsx`（xterm + FitAddon，会话 Tab、Shell 下拉、左右分屏、焦点槽高亮、ResizeObserver 自动 fit、关闭面板回收全部 PTY）。
- 交互：Ctrl+` 开关（全局快捷键 + 命令面板"终端：显示/隐藏终端面板"）；面板在调试面板下方。
- 真机 E2E：开面板自动 1 个会话 ✔、`echo hello-nova-777` 回显 ✔、cwd=c:\IDE\demo-workspace ✔、◫分屏出双终端（CMD 2+CMD 3）✔、关闭分屏回收会话 ✔。
- **修复的两个真实坑**：① React StrictMode 双挂载会建 2 个会话 → 挂载 effect 加 disposed 竞态守卫（撤销即回收）；② 面板卸载原先只 dispose 前端不 kill 后端 → 卸载时统一 `term.kill`。另：portable-pty 的 master 是 `Box<dyn MasterPty + Send>`（无 Sync），类型要写对。

### T6 ✅ LSP 客户端 + DAP 调试（2026-12-20）
- 进程桥（Rust）：`proc_start/proc_write/proc_stop` 字节桥 + base64 经 `proc-data/proc-eof` 事件转发（stdout/stderr 独立线程）。
- 分帧：`shell/src/ipc/framed.ts` `FramedConnection`（Content-Length 帧，LSP/DAP 共用）。
- LSP 客户端：`lsp/client.ts`（initialize 握手、request/notify、didOpen/didChange/didClose、completion/hover/definition、publishDiagnostics）+ `lsp/monacoLsp.ts`（幂等启动、Monaco provider 注册、诊断→setModelMarkers、模型挂载同步）。
- DAP 客户端：`dap/client.ts`（同构分帧、15s 请求超时兜底）+ `debug/useDebugger.ts`（launch/断点/继续/单步/停止/调用栈/变量）+ `components/DebugPanel.tsx`（输出/调用栈/变量三栏、F5/F10/F11/Shift+F5）。
- 协议 v1 新增 `contributes.debuggers[]`（type/label/command/extensions），validate + JSON Schema 同步。
- 演示插件：`nova-hello-lang` 增加 `lsp` 贡献点（hello-lsp.js：TODO 诊断/补全/hover/definition）；新增 `plugins/compilers/nova-hello-dap`（hello-dap.cjs：行级步进+断点+朴素变量）。
- **真机 E2E（Computer Use 全程验证）**：状态栏 `LSP hello` 绿色 ✔、TODO 行诊断波浪线 ✔、F5 启动调试停在 entry ✔、调用栈 greet:4 ✔、F10 单步到 greet:6 ✔、变量面板显示 `msg` ✔、Shift+F5 干净结束 ✔。
- **修复的三个真实坑**：① Tauri 2 默认 capabilities 不含 `core:event:allow-listen`，renderer 调 `listen()` 被拒 → 新增 `src-tauri/capabilities/default.json`（`core:default`）；② T1 的 `plugins/*/package.json` 带 `type:module`，`.js` 调试适配器被当 ESM 崩溃 → 改名 `.cjs`；③ HMR 热更新瞬时白屏 → 整页刷新恢复（非代码错误）。
- 已知缺口：补全/悬停/跳转真机只验了诊断（管线同源，功能已实现）；DAP 演示适配器变量为朴素解析（`<未求值: ...>` 属预期）；演示 LSP/DAP 依赖系统 node（T17 需随包 JS runtime，记 TODO）。

### T5 ✅ 语言包插件（TextMate）+ 后缀识别 + 安装提示（2026-12-20）
- 依赖定稿：`vscode-textmate@9` + `vscode-oniguruma(wasm)`（弃 monaco-textmate：依赖老旧 onigasm 且 CJS 引 node:path）。
- `shell/src/langs/registry.ts`：扫描插件目录的 `contributes.languages`（浏览器模式用内嵌包降级），最长后缀优先识别。
- `shell/src/langs/textmate.ts`：oniguruma wasm（npm 自带，零下载）→ parseRawGrammar → monaco TokensProvider。
- UI：打开文件先接线语言（插件→TextMate→monaco 内置→plaintext），未识别扩展名显示琥珀横幅"未识别扩展名 .xyz——尚未安装对应语言包 + 打开插件市场"。
- 示例：`plugins/languages/nova-hello-lang` 增加 `syntaxes/hello.tmLanguage.json`（.hello 语法）+ mock 工作区 `hello.hello`/`notes.xyz`。
- Rust 新增 `nova_root()`（NOVA_ROOT 覆盖 / cwd 上溯找 plugins/），供真实环境扫描语言包。
- **修复的三个真实坑**：
  1. monaco 主题 trie 只认 `.` 路径不认空格 scope 链 → 传最内层 scope；
  2. 模型要求 `getInitialState()` 返回**真值**（null=放弃 tokenization，全灰）且 state 需 `clone()/equals()`；
  3. `defineTheme` 禁 alpha 颜色（T3 已修）+ 三主题补 TextMate scope 规则。
- 验证：浏览器 QA——`hello.hello` 注释绿斜体/关键字紫/函数名/字符串红（mtk9i/mtk20/mtk15/mtk29）✔、`.xyz` 横幅 ✔、控制台无错误 ✔。
- 已知缺口：**Tree-sitter**——monaco 0.58 内部有 tree-sitter 后端但无公开 API，wasm grammar 按需下载管线记入 TODO（协议字段已预留 `treeSitter`）。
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
| T5 | 语言包插件(TextMate+Tree-sitter) + 后缀识别 | ✅ DONE |
| T6 | LSP 客户端 + DAP 调试 | ✅ DONE |
| T7 | 内置终端 xterm.js 多 Shell 分屏 | ✅ DONE |
| T8 | AI 网关（多 provider/补全/对话/RAG） | ✅ DONE |
| T9 | 工具链管理器（PATH/自定义/多版本/MSYS2 探测） | ✅ DONE |
| T10 | 依赖识别与自动拉取 | ✅ DONE |
| T11 | 文档转换 + 编码检测转换 | ✅ DONE |
| T12 | GitHub 认证/克隆/PR/Release/同步 | ✅ DONE |
| T13 | 自动更新（可回退） | ✅ DONE |
| T14 | 容器/虚拟机与远程开发 | ✅ DONE |
| T15 | 设置中心 + 快捷键 + 命令面板全量 | ✅ DONE |
| T16 | 安装器模块化（默认最小） | ⬜ |
| T17 | 打包发布(Windows) + 冒烟测试 + README | ⬜ |
| T18 | Sameko 风格集成（UI 复刻 + Sameko-GCC + 内置半屏浏览器） | 🔄 |

## 已知问题
- rustup 的 cargo 组件曾损坏（toolchain 内 cargo.exe 缺失），修复进行中，影响 Tauri 选型（见 DECISIONS.md）。
- 本机无 `gh` CLI，GitHub 推送走 git + 凭据管理器。

## 下一步
- T18 实施方案（Nova 为底复刻 Sameko UI，保留全部功能）：
  1. **顶部 header 54px**：Nova 胶囊 logo + 菜单组（文件/编辑/查看/运行/AI/设置 下拉=命令子集）+ 工具栏 tool-group 分组（文件组：新建/打开/保存｜编辑组：撤销/重做/剪切/复制/粘贴/查找｜运行组：仅编译F9/仅运行F10/编译运行F11/调试F5/断点｜面板组：文件树/AI/终端/设置切换）+ 窗口按钮；保留拖拽区；**去掉顶部命令搜索框**（Ctrl+K 保留）。
  2. **去常驻 ActivityBar → 侧栏抽屉化**（贴 Sameko：Ctrl+E 文件资源管理器抽屉，工具栏按钮切换视图，其余面板进"查看"菜单）。
  3. **胶囊 tab**（圆角20、活动深色填充、圆形×）+ **编辑器浮动卡片**（main padding12/gap12、卡片圆角20+边框+阴影）。
  4. **底部 dock**：终端 + 问题（LSP 诊断）tabs；**状态栏**补：行列号（Monaco cursor）、语言 id、缩进（空格N）。
  5. **Sameko-GCC 接入**：`c:\IDE\Sameko-GCC\bin` 进工具链探测（tools.json custom 或 PATH），运行组按钮经终端 `gcc/g++ 编译 && 运行`，F9/F10/F11 入命令表。
  6. **内置半屏浏览器**：右侧半屏 webview（题库登录态持久化），Tauri2 同窗多 webview [需核实]，降级独立窗口贴边。
  7. E2E 截图对比 + commit。
- TODO：Tree-sitter wasm grammar 按需下载管线（monaco 0.58 无公开 API，[需核实]）。
- TODO：演示 LSP/DAP 依赖系统 node，T17 打包需随包 JS runtime 或 sidecar。
- TODO：AI 向量 RAG（embeddings）升级；真实 provider 需密钥联调 [需核实]。
- TODO：依赖扫描补 pyproject.toml / CMakeLists（当前仅识别 7 种清单）。
- TODO：文件树手动刷新按钮（loaded 后不重读）；反向编码转换（UTF-8→GBK 需 iconv）。
