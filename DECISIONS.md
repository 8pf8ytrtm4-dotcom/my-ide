# Nova IDE — DECISIONS（技术选型与为什么）

## D1. Monorepo：npm workspaces（T1）
- **选择**：npm workspaces，根 `package.json` 声明 `core / installer / plugins/*`。
- **为什么**：零额外工具（不引入 pnpm/turbo），Node 24 自带，安装体积与构建链最简；符合"核心极小"哲学——构建工具本身也不引入全家桶。
- **代价**：无远程缓存；单机开发足够。

## D2. 插件协议 v1：JSON 清单 + TypeScript 类型 + 零依赖校验器（T1）
- **选择**：`nova.plugin.json`（protocol:1）+ `core/src/protocol/{types,validate}.ts`，手写校验器。
- **为什么**：
  - JSON 清单对"市场/安装器/更新器"都可读，不绑定 TS；
  - 不引 ajv——核心依赖数要少，协议字段有限，手写校验可控且返回全部错误；
  - 类型与校验同源（`validate.ts` 用 `types.ts` 的白名单），防止漂移。
- **红线**：权限白名单、懒加载 activationEvents、可回退 update.source 写进协议，不是可选项。

## D3. 桌面壳：Tauri（优先）/ Electron（降级）
- **状态（T2 定稿）**：Tauri。rustup cargo 组件已修复（`rustup component remove/add cargo` → cargo 1.96.0 可用），VS2022 Community（含 VC 工具链）已安装，cargo/crates.io 与 npm 均可达 [需核实：static.crates.io 实测见 D7]。
- **选择**：Tauri——安装包 ~10MB 级、内存低、WebView2 在 Win10/11 通常自带，最贴合"核心 <30MB"红线。
- **降级方案**：cargo 若无法修复（网络/镜像问题），改用 Electron（开发快、node-pty/pty 原生模块生态成熟），代价是分发体积 ~100MB+，需在 README 说明并靠"最小安装"缓解。**绝不因壳选型阻塞任务队列。**
- **Rust 源码下载慢**：用 `RUSTUP_DIST_SERVER=https://rsproxy.cn` 镜像（国内）。

## D4. CoreEngine 用 TypeScript 而非 Rust
- **选择**：核心逻辑（工作区/FS/VFS/插件注册表/协议）写成 `@nova/core`（TS 库），壳（Tauri/Electron）只做窗口与 IPC。
- **为什么**：LSP/DAP/xterm/Monaco 生态全在 Node 侧；插件宿主用 worker_threads 隔离即可实现权限沙箱；换壳（Tauri↔Electron）时核心零改动。Rust 侧只保留窗口、系统托盘、打包等薄层。

## D5. 语言支持：零内置，语言包 = 插件
- **选择**：宿主只有"后缀 → 语言 id"匹配逻辑（最长后缀优先），高亮/LSP/Tree-sitter 全由 `languages[]` 贡献点提供，未命中提示安装语言包。
- **为什么**：满足"200+ 语言按需、不内置全家桶"；与 VS Code 生态的 TextMate 语法兼容，可直接复用现成语法文件。

## D7. 国内网络镜像（实测结论，T2）
- **crates.io 直连卡死**（cargo 0 CPU、0 下载），改用 rsproxy 稀疏索引：`~/.cargo/config.toml` → `sparse+https://rsproxy.cn/index/`，222 个 crate 秒下。
- **rustup 组件"假安装"**：`rust-std`/`cargo` 都出现"up to date 但文件缺失"（toolchain 目录里没有对应文件），修复一律是 `rustup component remove X && rustup component add X`，配合 `RUSTUP_DIST_SERVER=https://rsproxy.cn`。
- **GitHub**：`github.com` 主站被墙（超时），`api.github.com` 可达；`ghproxy.com` 已死，可用代理是 `gh-proxy.com`（git smart HTTP 实测通）。

## D8. 编辑器选 Monaco（T3）
- **选择**：`monaco-editor@0.58` npm 包根入口 `monaco-editor`（含 css/html/json/ts 语言注册）+ 手动 worker 装配（`monaco-editor/editor/editor.worker?worker`）。
- **为什么**：VS Code 同源、语法高亮/多 Tab/分屏成熟；0.58 的 package exports 把子路径映射到 `esm/vs/*`，旧教程的 `esm/vs/...` 写法在 bundler 解析下会失败（实测），故走根入口。
- **红线**：主题颜色必须 #RRGGBB（Monaco 拒绝 alpha，实测白屏崩溃）；语言包完整覆盖留给 T5 插件，不内置。
- **代价**：bundle ~4.3MB（gzip 1.1MB），仅开发/首屏一次性成本，核心 <30MB 红线不受影响（Monaco 随前端打包，非"全家桶下载"）。

## D9. 插件宿主：worker_threads + 宿主侧权限门卫（T4）
- **选择**：每插件一个 `worker_threads`，插件只能经消息 RPC 调宿主 API；权限与路径围栏全部在宿主 `handleApi` 里强制校验。
- **为什么**：worker 有独立 V8 隔离与消息通道，天然形成"能力面"——插件拿到的只有 ctx；相比 vm 模块，worker 不需要 hack ESM 加载器。
- **已知残余风险 [需核实]**：插件仍可自行 `import('node:fs')` 绕过 ctx（Node 无法纯 JS 真隔离）。协议文档已注明，彻底隔离留给 T14（OS 级沙箱/容器）。这是"协议层强制 + 后续 OS 层兜底"的两段式设计，不假装已完全沙箱化。
- **懒加载红线**：worker 只在 activate 创建；发现/加载阶段零进程开销。

## D10. TextMate 栈：vscode-textmate + vscode-oniguruma（T5）
- **选择**：官方 VS Code 库（vscode-textmate@9 ESM + oniguruma wasm 随 npm 分发），自写 ~60 行 monaco TokensProvider 桥。
- **弃用**：monaco-textmate/monaco-editor-textmate——依赖已废弃的 onigasm、CJS 内 `require('path')`，Vite 下要打 polyfill。
- **实测坑（写给未来的自己）**：① monaco 0.58 主题 trie 按 '.' 走路径 → provider 只能传**最内层 scope**；② 模型 tokenization 要求 state 为真值且有 clone()/equals()（返回 null 会静默降级为全灰 plaintext，且不报错）；③ `editor.tokenize()` API 与模型渲染走两条路径，调试必须看 DOM 的 mtk class 而不是 tokenize() 输出。
- **Tree-sitter**：monaco 0.58 已内置 tree-sitter 后端（`treeSitterTokenizationImpl`）但未暴露公开 API [需核实]，wasm grammar 按需下载管线推迟，协议字段 `treeSitter` 保留。

## D11. LSP/DAP 技术栈（T6）
- **选择**：自写 JSON-RPC over stdio 客户端（`FramedConnection` 分帧，LSP/DAP 共用）+ Rust 侧 `proc_*` 字节桥（base64 经事件转发）；不引现成 LSP 客户端库。
- **为什么**：协议帧简单（Content-Length 分帧），自写 ~200 行可控零依赖；Rust 进程管理保证子进程生命周期与 Tauri 同源。
- **实测坑**：① Tauri 2 capability 系统——renderer 调 `event.listen` 需要 `core:event:allow-listen`，默认 capabilities 不含，必须建 `src-tauri/capabilities/default.json` 声明 `core:default`（否则 LSP/DAP 数据通道全被拒）；② npm workspace 聚合目录的 `package.json` 带 `type:module`，其下所有 `.js` 被 Node 当 ESM 解析，插件脚本用 `require` 会崩 → 演示适配器用 `.cjs` 后缀；③ DAP 适配器可能不发 `initialized` 事件 → `Promise.race([initialized, sleep(800)])` 兜底；DAP 请求 15s 超时防 UI 卡"启动中"。

## D12. 终端：portable-pty(ConPTY) + xterm.js（T7）
- **选择**：Rust `portable-pty 0.8`（WezTerm 出品，Windows 走 ConPTY）+ 前端 `@xterm/xterm` + `@xterm/addon-fit`。
- **为什么**：portable-pty 是纯 Rust 抽象（Win/Unix 同 API），无需 winpty；xterm.js 是 VS Code 同款终端渲染。数据走与 LSP/DAP 相同的 base64 事件通道（复用 proc.ts 模式）。
- **实测坑**：① `pair.master` 类型是 `Box<dyn MasterPty + Send>`（**无 Sync**），字段类型写错会 E0308；② React StrictMode 双挂载会双建会话 → 挂载 effect 必须做 disposed 竞态回收；③ 面板卸载必须 kill 后端 PTY（只 dispose 前端会漏进程）。
- **代价**：xterm bundle ~300KB（gzip ~100KB），随前端打包不违核心红线。

## D13. AI 网关：OpenAI 兼容协议单栈 + 离线演示模式（T8）
- **选择**：所有 provider 走 OpenAI 兼容 `/chat/completions`（OpenAI/DeepSeek/Ollama 的 `/v1` 全兼容），一套 SSE 客户端；另设 `mock` 演示 provider 保证无密钥也能全流程体验与 E2E。
- **为什么**：不引 SDK（openai/anthropic 包）——核心依赖红线；Ollama 本地即 OpenAI 兼容，覆盖"本地免费"场景；mock 模式让"默认最小安装"开箱可玩。
- **RAG 起步用关键词检索而非 embedding**：零 API 成本、离线可用、对小工作区足够；向量检索记 TODO（协议与 UI 已按引用 chips 设计，可无痛升级）。
- **配置存 `%APPDATA%/NovaIDE/ai.json`**（新 Rust 命令 `nova_config_dir`）：随用户不随仓库；浏览器模式降级 localStorage。
- **实测坑**：monaco 0.58 的 InlineCompletionsProvider 必须实现 `disposeInlineCompletions`（`freeInlineCompletions` 已移除）；Ollama 默认 CORS 拒绝非 localhost 来源，需 `OLLAMA_ORIGINS` [需核实]。

## D14. 工具链探测放 Rust 侧（T9）
- **选择**：`tool_detect` 在 Rust 里手工扫 PATH + 子进程 `--version`，前端只做展示与自定义配置。
- **为什么**：PATH/PATHEXT/进程 spawn 是 OS 层职责（与 T6 进程桥同层）；前端拿不到真实 PATH（WebView 环境受限），且探测要跑 ~20 个子进程，放 Rust 不阻塞 UI 线程（命令本身在 Tauri 线程池执行）。
- **实测坑**：PATH 查找必须**优先带扩展名**（.exe/.cmd/.bat）——否则 `npm` 命中 `C:\Program Files\nodejs\npm`（无后缀 sh 脚本），`--version` 无输出。版本解析对 `--version` 失败的工具降级试 `-version`（java 8 兼容），再取首行非空。
- **多版本**：同名自定义条目与 PATH 条目并存（source 标签区分），MVP 不做版本切换执行，留 T16 安装器联动。

## D15. 依赖拉取复用内置终端（T10）
- **选择**：`▶ 拉取` 不另造输出窗，直接把安装命令投递到 T7 终端面板执行（`pendingCmd` 机制），用户可见实时输出、可交互（输密码/确认）。
- **为什么**：安装命令本质是 shell 任务，PTY 已具备；单一执行通道避免"后台静默安装"的信任问题——**MVP 显式点击触发，不做打开工作区即自动安装**。
- **实测坑**：① ConPTY 写入的回车必须是 `\r`（`\n` 只产生换行不执行命令）；② pendingCmd 与面板首建会话在 StrictMode 下竞态——投递 effect 必须等 `slots/sessions` 就绪且用 ref 保证单次写入，否则命令会丢或重复。

## D16. 文档转换与编码（T11）
- **选择**：md↔html 用 `marked` + `turndown`（各 ~10KB 级、浏览器安全，不自写解析器）；编码检测自写启发式（BOM/严格 UTF-8/空字节/乱码率），解码用浏览器内置 `TextDecoder`（gbk/big5/utf-16 全支持）。
- **为什么**：转换是 shell 层功能非核心红线依赖；TextDecoder 免去 iconv 体积，但**只支持解码**——转换方向定为"任意→UTF-8"（IDE 标准，覆盖 GBK 文件进 UTF-8 工作流的主场景），UTF-8→GBK 输出记 TODO。
- **实测坑**：① `read_file` 的 UTF-8 lossy 会把 GBK 读成乱码且不可逆 → 编码功能必须用新命令 `read_file_b64` 拿原始字节；② 转换写盘后 Monaco 模型不会自动更新（模型创建时一次性读 doc）→ 需要 doc.content→model 回写 effect（与 onChange 等值互不循环）；③ 文件树节点 `loaded` 后只做展开折叠不重读磁盘——外部新建文件需整页刷新，TODO 加刷新按钮。

## D17. GitHub 集成（T12）
- **选择**：认证用 PAT（已有的凭据）+ REST /user 验证，存 `nova_config_dir/github.json`；git 操作（clone/commit/pull/push）**全部经内置终端执行**，不引入 git2 类库（体积大、平台编译复杂）；PR/Release 走深链 + Rust `open_url` 系统浏览器。
- **为什么**：与 D15 依赖拉取同思路——终端执行可观察、可交互、零桥接代码；PR/Release 的完整 CRUD（创建分支/评论/发版）是 Web 交互，MVP 用深链直达，记 TODO。
- **OAuth 设备流**：需要注册 GitHub App 获取 client_id（需用户在 github.com 操作），记 TODO；PAT 覆盖同等能力。
- **实测**：api.github.com 国内可达；`git add -A && git commit` 经 pendingCmd 投递终端真实执行成功（58e7f4d）。

## D18. 更新中心（T13）
- **选择**：本体更新检查走 GitHub Releases API（前端 fetch，无后端）；**不做二进制自替换**——回退 = 历史 Release 下载入口；库回退 = `npm ci` 按 lockfile 精确回装；编译器回退 = T9 工具链多版本切换；插件/模型回退随各自安装流程（记 TODO）。
- **为什么不直接上 tauri-plugin-updater**：需要签名私钥（minisign/tauri signer）+ 发布产物 + 更新端点，属于 T17 发布流程的一部分；T13 先交付检查/入口/组件动作的完整 UI 与真实网络验证，自动替换标 [需核实] 联调 TODO。
- **组件更新命令预设**：rustup update / pip -U / npm outdated 等经终端执行（复用 D15 机制），不静默改用户环境。

## D19. 容器/虚拟机/远程（T14）
- **选择**：运行时探测放 Rust（`runtime_detect`）；**WSL 判定用 `wsl --list --quiet` 退出码而非 which**（wsl.exe 常驻 System32，未安装也存在）；容器/WSL 未装时如实降级为 winget/一键安装引导；SSH 连接配置存 `nova_config_dir/ssh.json`，连接动作经终端执行（复用 D15）。
- **为什么不直接封装 docker API**：本机无 Docker，无法验证；终端执行可观察可交互，装上即用。远程 IDE 全量（Remote LSP/FS 挂载）记 TODO。
- **工具链事故教训（T13→T14）**：rustup update 导致 rustc/rust-std 丢失 + 清单假安装（remove/add 修复）+ 默认 dist server 卡死 → 已持久化 `RUSTUP_DIST_SERVER=https://rsproxy.cn`；更新类按钮的 E2E 会真实改环境，演示前须预判副作用。

## D20. 设置中心与快捷键（T15）
- **选择**：`settings.json`（config dir）为单一数据源，GUI/JSON 双视图共用同一读写；快捷键 = 命令表默认 keybinding + `settings.keybindings` 覆盖，App keydown 统一查表分发（不再硬编码 if-else）。
- **为什么**：设置与快捷键必须可被 GUI 和 JSON 双向编辑且即时持久化——单一数据源避免双状态漂移；查表分发让"改键"成为纯数据操作。chord 多段序列暂不支持（单事件匹配），记 TODO。
- **字号/tabSize 等编辑器设置**通过 editor.updateOptions + 全模型 updateOptions 即时生效，不重建模型（保留撤销历史）。

## D21. Sameko Dev C++ 集成路线（T18）
- **反编译被否决**，改用两条合法路径：① Sameko 是 **MIT 开源**（QuangquyNguyenvo/Sameko-Dev-CPP，Electron+Monaco）→ 源码直接解压工作区研究与借鉴（保留 LICENSE）；② UI 复刻走"读其 CSS/结构 → 自研实现"，不搬代码（版权在复制时产生，与是否发布无关；且伪代码不可维护、接不进 Tauri+React 架构）。
- **底子保持 Nova（T1~T15 成果）**，理由：Sameko 是 Electron、Nova 是 Tauri+React，功能移植等于重做 T1~T14；而两者同用 Monaco，复刻 UI 风格成本可控。
- **Sameko-GCC 工具链**（winlibs GCC 16.1.0，1.24GB）复制到 `c:\IDE\Sameko-GCC`——GPL 工具链正常使用，接入 Nova 工具链探测与 C/C++ 编译运行。
- 内置浏览器（半屏、题库登录态）：Tauri 多 webview 实现 [需核实：tauri2 同窗多 webview API]，降级方案为独立 WebviewWindow 贴边。

## D22. T18 实施决策（Sameko 复刻落地）
- **半屏浏览器最终实现 = 前端 iframe**（非 Tauri 多 webview、非独立窗口）：真·半屏嵌入编辑器右侧（flex 分栏），零 Rust 成本；登录态随 WebView2 持久存储跨页面保留。**已知代价**：拒绝 X-Frame-Options/frame-ancestors 的题库站点 iframe 载入失败 → 兜底"外部打开"按钮（open_url 系统浏览器）。若后续实测主流题库大面积拒载，再升级 D21 的多 webview 方案 [需核实]。
- **F9/F10/F11 分工与 Sameko 对齐**：F9=仅编译、F10=仅运行、F11=编译运行（Sameko 快捷键习惯）；**调试单步让位** Ctrl+Shift+F10/F11（原 F10/F11），F5/Shift+F5 调试启停保留——运行类与调试类不抢键。
- **编译走终端而非后台任务**：复用 xterm 终端执行（D15 精神），用户可见完整命令与输出、可交互输入（hello.cpp 的 cin 需要），零新增 Rust 通道。
- **验证双轨**：computer-use 扩展间歇性 6001 断连 → 断连窗口期用 chrome-devtools MCP 直连 localhost:1420 做 DOM 级断言/交互验证（UI 可测；仅 Tauri invoke 功能须等 computer-use）。

## D23. 安装器形态：应用内组件中心优先（T16）
- **选择**：模块化安装器的主交付 = 应用内"组件中心"侧栏视图（7 组件真实探测 + 跳转动作），**仅核心必装的默认最小策略**在产品层落地；Windows 安装程序（NSIS）保持单核心包（~10MB），组件勾选页随 T17 打包补充。
- **为什么**：NSIS 自定义组件页需对抗 Tauri 物化模板的宏结构 [需核实]，且大组件（Sameko-GCC 1.24GB）本就不该进安装包——"按需下载"哲学与 T9 工具链管理器/T5 插件市场/T13 更新中心一致，组件中心是它们的统一入口而非重复实现。
- **代价**：非技术用户首次安装时看不到组件勾选（在应用内发现）——可接受，README 引导。

## D24. NSIS 打包的离线缓存布防（T17，国内网络）
- **问题**：`tauri build` 从 GitHub Releases 下载 `nsis-3.13.zip` / `nsis_tauri_utils.zip` 必然 `Peer disconnected`/`timeout`（本机无代理，gh-proxy 是 URL 前缀代理无法给 reqwest 用——其 HTTPS 走 CONNECT 隧道无法改写）。
- **解法（已验证）**：读 tauri-v2.13.1 源码（**api.github.com 直连可用**，T12 已知）拿到缓存契约 → 经 gh-proxy 手工下载后布防：
  1. `%LOCALAPPDATA%\tauri\NSIS-3.13\`（`NSIS_CACHE_DIRECTORY = "NSIS-3.13"`，**不是 NSIS**）——zip 内 `nsis-3.13/` 前缀目录需剥掉平铺；
  2. `NSIS.exe` SHA1 必须 = `6D45D4E8CCF18FE1FDAC9164058F356102A2ECF2`（`verify_nsis_exe` 不过会 `remove_dir_all` 重下）；
  3. `Plugins\x86-unicode\additional\nsis_tauri_utils.dll` ← `nsis-tauri-utils` release 的 **zip 资产**（v0.6.1，非 dll 直链 404）。
- **教训**：缓存目录名/校验常量随 CLI 版本变化——**先取同版本源码再布防**，别猜路径（我先后猜错 `NSIS`、`nsis-3.13` 两次）；bat 脚本含中文会被 cmd GBK 解析破坏 → bat 保持纯 ASCII。

## D6. GitHub 仓库关联（T1）
- origin = `https://ghproxy.com/https://github.com/8pf8ytrtm4-dotcom/my-ide.git`（用户已配置的代理地址）。
- 本机无 `gh` CLI → PR/Issue/Release（T12）将用 GitHub REST API + 个人访问令牌/设备流 OAuth 实现，[需核实] 仓库可见性与令牌 scope。
