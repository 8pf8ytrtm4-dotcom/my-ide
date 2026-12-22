import { invoke } from '@tauri-apps/api/core';
import { convertDoc } from './convert/docconv';
import { fs } from './fs';

/**
 * 模块化安装器（T16）——组件清单与真实探测。
 * 默认最小安装：核心必装，其余组件按需（应用内组件中心勾选/安装）。
 */

export interface CompState {
  status: 'ok' | 'missing' | 'unconfigured';
  detail: string;
}

export interface NovaComponent {
  id: string;
  name: string;
  desc: string;
  category: '核心' | '语言' | '工具链' | '功能' | '集成' | '示例';
  sizeLabel: string;
  /** 核心组件必装、不可卸载 */
  required?: boolean;
  probe: () => Promise<CompState>;
  /** 面板动作（跳转侧栏视图） */
  actionLabel?: string;
  actionView?: string;
}

interface ToolInfo {
  name: string;
  version: string | null;
  source: string;
}

async function probeGcc(): Promise<CompState> {
  // 优先探测 Sameko-GCC 组件目录（D21：独立于 PATH 的 1.24GB 工具链）
  try {
    const entries = await fs.readDir('c:\\IDE\\Sameko-GCC\\bin');
    const exe = entries.find((e) => /^g\+\+\.exe$/i.test(e.name));
    if (exe) return { status: 'ok', detail: 'Sameko-GCC 已安装（c:\\IDE\\Sameko-GCC，winlibs GCC 16）' };
  } catch {
    /* 目录不存在 → 继续 PATH 探测 */
  }
  try {
    const list = await invoke<ToolInfo[]>('tool_detect', { custom: [] });
    const g = list.find((t) => /g\+\+/i.test(t.name));
    if (g?.version) return { status: 'ok', detail: `g++ ${g.version}（${g.source}）` };
    const any = list.find((t) => /gcc|mingw|msys/i.test(t.name));
    if (any?.version) return { status: 'ok', detail: `${any.name} ${any.version}` };
    return { status: 'missing', detail: '未探测到 C/C++ 编译器' };
  } catch {
    return { status: 'missing', detail: '探测失败' };
  }
}

async function probeConverter(): Promise<CompState> {
  try {
    const r = convertDoc('demo.html', '<h1>Nova</h1>', 'md');
    if (r.outContent.includes('Nova')) return { status: 'ok', detail: '引擎可用（HTML↔MD，含编码检测）' };
    return { status: 'missing', detail: '转换结果异常' };
  } catch (e) {
    return { status: 'missing', detail: `转换失败：${String(e)}` };
  }
}

function probeLocalStorage(key: string, okDetail: string, missDetail: string): CompState {
  try {
    return localStorage.getItem(key)
      ? { status: 'ok', detail: okDetail }
      : { status: 'unconfigured', detail: missDetail };
  } catch {
    return { status: 'unconfigured', detail: missDetail };
  }
}

async function probeSamples(): Promise<CompState> {
  try {
    const root = await invoke<string | null>('nova_workspace');
    if (!root) return { status: 'unconfigured', detail: '未打开工作区' };
    const entries = await fs.readDir(root);
    const hit = entries.find((e) => /^hello\.(cpp|c)$/i.test(e.name));
    return hit
      ? { status: 'ok', detail: `示例 hello.cpp 已在工作区` }
      : { status: 'missing', detail: '工作区内无示例文件' };
  } catch {
    return { status: 'missing', detail: '探测失败' };
  }
}

/** 组件清单：核心必装，其余默认不装（最小安装） */
export const COMPONENTS: NovaComponent[] = [
  {
    id: 'core',
    name: 'Nova Core 核心',
    desc: '窗口壳 / 文件系统 / 插件宿主 / 内置终端 / 命令面板',
    category: '核心',
    sizeLabel: '~10 MB',
    required: true,
    probe: async () => ({ status: 'ok', detail: 'v0.1.0 已安装（必装组件）' }),
  },
  {
    id: 'gcc',
    name: 'C/C++ 工具链（Sameko-GCC）',
    desc: 'winlibs GCC + GDB + CMake + Ninja，供 F9/F10/F11 编译运行',
    category: '工具链',
    sizeLabel: '1.24 GB',
    probe: probeGcc,
    actionLabel: '工具链管理器',
    actionView: 'tools',
  },
  {
    id: 'languages',
    name: '语言包（TextMate 语法）',
    desc: '多语言高亮与后缀识别，未装语言按需提示安装',
    category: '语言',
    sizeLabel: '按语言 ~2 MB',
    probe: async () => ({ status: 'ok', detail: '内置 C/C++/Python/JS/TS/JSON/MD 等语法' }),
    actionLabel: '插件市场',
    actionView: 'plugins',
  },
  {
    id: 'convert',
    name: '文档转换引擎',
    desc: 'HTML/Markdown/Office 转换 + 编码检测转换（GBK→UTF-8 等）',
    category: '功能',
    sizeLabel: '~1 MB',
    probe: probeConverter,
    actionLabel: '命令面板试转换',
    actionView: 'settings',
  },
  {
    id: 'ai',
    name: 'AI 网关（多 Provider）',
    desc: '补全 / 对话 / RAG，需自行配置 provider 与 API Key',
    category: '功能',
    sizeLabel: '配置即启用',
    probe: async () => probeLocalStorage('nova.ai.config', '已配置 provider', '未配置 provider（需 API Key）'),
    actionLabel: '打开 AI 助手',
    actionView: 'ai',
  },
  {
    id: 'github',
    name: 'GitHub 集成',
    desc: 'PAT 登录 / 克隆 / PR / Release / 同步',
    category: '集成',
    sizeLabel: '配置即启用',
    probe: async () => probeLocalStorage('nova.github.pat', 'PAT 已保存', '未登录（需 Personal Access Token）'),
    actionLabel: '源代码管理',
    actionView: 'git',
  },
  {
    id: 'samples',
    name: '示例工作区',
    desc: 'demo-workspace 示例（hello.cpp 等演示文件）',
    category: '示例',
    sizeLabel: '~10 KB',
    probe: probeSamples,
  },
];
