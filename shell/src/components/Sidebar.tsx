import type { SidebarView } from './ActivityBar';

interface Props {
  view: SidebarView;
  width: number;
}

const TITLES: Record<SidebarView, string> = {
  files: '资源管理器',
  git: '源代码管理',
  ai: 'AI 助手',
  plugins: '插件市场',
};

function Placeholder({ text }: { text: string }) {
  return (
    <div className="px-4 py-6 text-[12px] leading-6 text-[var(--fg-dim)]">
      <div className="mb-2 text-[13px] font-medium text-[var(--fg)]">T2 壳预览</div>
      {text}
    </div>
  );
}

/** 侧栏：文件/Git/AI/插件 四个视图（T3 起接入真实数据） */
export default function Sidebar({ view, width }: Props) {
  return (
    <aside
      className="glass shrink-0 overflow-y-auto border-r transition-nova"
      style={{ width }}
    >
      <div className="flex h-10 items-center justify-between px-4">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-dim)]">
          {TITLES[view]}
        </span>
        <button className="transition-nova rounded-md px-1.5 text-[var(--fg-dim)] hover:bg-[var(--hover)]" title="更多操作">
          …
        </button>
      </div>
      {view === 'files' && (
        <Placeholder text={'文件树与读写将在 T3 接入（Monaco + 工作区 FS）。\n当前仅展示壳布局：活动栏 → 侧栏 → 编辑区 → 状态栏。'} />
      )}
      {view === 'git' && <Placeholder text={'克隆 / 提交 / PR / Issue 将在 T12 接入 GitHub OAuth 后点亮。'} />}
      {view === 'ai' && <Placeholder text={'AI 对话与补全将在 T8 接入（OpenAI / Claude / Ollama 网关）。'} />}
      {view === 'plugins' && <Placeholder text={'语言包 / 编译器 / 转换器插件市场将在 T4~T5 接入插件宿主后点亮。'} />}
    </aside>
  );
}
