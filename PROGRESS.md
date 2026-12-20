# Nova IDE — PROGRESS

> 每完成一个任务回写本文件。任务队列 T1~T17。

## 当前状态
- **进行中**：T1 初始化 monorepo + 插件协议 v1 + 关联 GitHub 仓库

## 已完成
（暂无）

## 任务队列
| # | 任务 | 状态 |
| --- | --- | --- |
| T1 | monorepo(core/plugins/{languages,compilers,ai,converters}/installer/docs) + 插件协议 v1 | ✅ DONE |
| T2 | 毛玻璃窗口壳 + 主题系统 | ⬜ |
| T3 | Monaco/CodeMirror + Tab/分屏 + 文件树 | ⬜ |
| T4 | 插件宿主：schema/生命周期/权限沙箱 | ⬜ |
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
- T1 收尾：npm install → build → demo → 首次 commit/push 关联仓库 → 回写本文件。
