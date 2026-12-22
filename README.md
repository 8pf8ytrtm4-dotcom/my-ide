# Nova IDE

现代化、多语言、插件化、AI 驱动的桌面 IDE —— 基于 **Tauri 2 + React 18 + Monaco**，核心极小（<30MB），语言 / 编译器 / AI / 文档转换全部**插件化按需下载**。

UI 采用 Sameko Dev C++ 风格复刻（顶部一体化菜单工具栏、胶囊标签页、浮动圆角卡片布局、状态栏行列/语言/缩进），编译运行接入 Sameko-GCC（winlibs GCC 16）工具链。

## 特性

| 模块 | 说明 |
|---|---|
| Sameko 风格 UI | 54px 顶部 header（菜单 + 分组工具栏）、胶囊 Tab、20px 圆角卡片布局、底部 dock、状态栏 |
| 编辑器 | Monaco 0.58、多分组分屏、TextMate 语法高亮、断点、查找替换 |
| 编译运行 | **F9 仅编译 / F10 仅运行 / F11 编译运行**（Sameko 快捷键），接入 Sameko-GCC g++ -std=c++23，终端真实执行 |
| 内置终端 | xterm.js 多 Shell 会话、分屏、依赖安装命令执行 |
| 调试 | DAP 适配（launch/断点/单步，单步 Ctrl+Shift+F10/F11 让位运行键） |
| LSP 客户端 | 自写分帧客户端：补全 / 跳转 / 诊断 / 悬停 |
| 插件系统 | JSON 清单协议 v1、生命周期、权限沙箱、懒加载 |
| 语言包 | 零内置语言，后缀识别 + 按需安装语言包插件 |
| AI 网关 | 多 provider 配置、行内补全、对话、RAG |
| GitHub 集成 | PAT 登录、克隆、PR / Release / 同步 |
| 更新中心 | 本体 / 编译器 / 库 / 插件更新与回退 |
| 容器与远程 | Docker / Podman / WSL / SSH 探测与直连 |
| 设置中心 | JSON + GUI 双视图、快捷键录制、settings.json 单一数据源 |
| 组件中心 | 模块化安装器：**默认最小安装（仅核心必装）**，7 组件真实探测 |
| 内置浏览器 | 半屏 iframe，登录题库账号后直接访问（洛谷 / CF / 力扣 / AtCoder / AcWing 快捷入口） |

## 快速开始

```bat
:: 开发（Windows）
build.cmd          :: 前端类型检查 + 构建
npx tauri dev      :: 启动开发窗口

:: 打包 Windows 安装包（NSIS，用户级安装）
build-installer.bat
:: 产物: shell\src-tauri\target\release\bundle\nsis\*.exe
```

依赖：Node 24+、Rust（rustup）、WebView2（Win10/11 自带）。Rust 国内镜像见 `DECISIONS.md` D7。

## 常用快捷键

| 快捷键 | 功能 |
|---|---|
| Ctrl+K | 命令面板 |
| Ctrl+O / Ctrl+S | 打开文件夹 / 保存 |
| Ctrl+` | 终端 |
| Ctrl+E / Ctrl+L | 侧栏 / AI 助手 |
| F9 / F10 / F11 | 仅编译 / 仅运行 / 编译并运行 |
| F5 / Shift+F5 | 开始调试 / 停止调试 |
| Ctrl+Shift+F10 / F11 | 调试单步 / 单步进入 |
| Ctrl+Alt+T | 切换主题 |

## 目录结构

```
├── core/        @nova/core     — 插件协议、后缀识别、主题（换壳零改动）
├── shell/       @nova/shell    — Tauri 壳 + React UI（编辑器/终端/AI/Git…）
├── installer/   @nova/installer— 模块化安装器（组件清单）
├── plugins/     语言包 / 编译器 / 转换器 / AI 插件
├── demo-workspace/  示例工作区
├── build.cmd            前端构建
└── build-installer.bat  Windows 安装包构建
```

## 设计文档

- [PROGRESS.md](PROGRESS.md) — 任务队列与进度（T1~T18）
- [DECISIONS.md](DECISIONS.md) — 架构决策记录（D1~D23）

## 许可证

开发中（未发布）。Sameko Dev C++ 为 MIT 许可参考项目（`sameko-reference/` 保留其 LICENSE）；Sameko-GCC 为 GPL 工具链，正常分发使用。
