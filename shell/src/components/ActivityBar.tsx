export type SidebarView = 'files' | 'git' | 'ai' | 'plugins' | 'tools' | 'deps' | 'updates' | 'containers' | 'settings' | 'components';

interface Props {
  active: SidebarView;
  onSelect: (v: SidebarView) => void;
}

const ICONS: Record<SidebarView, JSX.Element> = {
  files: (
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
  ),
  git: (
    <>
      <circle cx="6" cy="6" r="2.4" />
      <circle cx="6" cy="18" r="2.4" />
      <circle cx="18" cy="8" r="2.4" />
      <path d="M6 8.4v7.2M18 10.4c0 4-4 3.6-8 5.2" />
    </>
  ),
  ai: (
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3zM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z" />
  ),
  plugins: (
    <path d="M10 3h4v2.5a1.5 1.5 0 1 0 3 0V6h3a1 1 0 0 1 1 1v3h-2.5a1.5 1.5 0 1 0 0 3H18v3a1 1 0 0 1-1 1h-3v-2.5a1.5 1.5 0 1 0-3 0V17H8a1 1 0 0 1-1-1v-3H4.5a1.5 1.5 0 1 1 0-3H7V7a1 1 0 0 1 1-1h2V3z" />
  ),
  tools: (
    <>
      <path d="M14.7 6.3a4.5 4.5 0 0 0-6 5.6L4 16.6V20h3.4l4.7-4.7a4.5 4.5 0 0 0 5.6-6L15.4 12 12 8.6l2.7-2.3z" />
    </>
  ),
  deps: (
    <>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
      <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
    </>
  ),
  updates: (
    <>
      <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" />
      <path d="M5 19h14" />
    </>
  ),
  containers: (
    <>
      <path d="M4 7.5L12 3l8 4.5v9L12 21l-8-4.5v-9z" />
      <path d="M4 7.5L12 12l8-4.5M12 12v9" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4L6 18M18 18l-1.6-1.6M7.6 7.6L6 6" />
    </>
  ),
  components: (
    <>
      <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
      <path d="M3 8l9 5 9-5M12 13v8" />
    </>
  ),
};

const LABELS: Record<SidebarView, string> = {
  files: '文件',
  git: '源代码管理',
  ai: 'AI 助手',
  plugins: '插件市场',
  tools: '工具链',
  deps: '依赖',
  updates: '更新中心',
  containers: '容器与远程',
  settings: '设置',
  components: '组件中心',
};

/** 左侧活动栏：文件 / Git / AI / 插件 */
export default function ActivityBar({ active, onSelect }: Props) {
  return (
    <nav className="glass flex w-12 shrink-0 flex-col items-center gap-1 border-r py-2">
      {(Object.keys(ICONS) as SidebarView[]).map((view) => (
        <button
          key={view}
          title={LABELS[view]}
          onClick={() => onSelect(view)}
          className={`transition-nova relative flex h-10 w-10 items-center justify-center rounded-xl ${
            active === view
              ? 'bg-[var(--accent-soft)] text-[var(--fg)]'
              : 'text-[var(--fg-dim)] hover:bg-[var(--hover)] hover:text-[var(--fg)]'
          }`}
        >
          {active === view && (
            <span className="absolute -left-2 h-5 w-0.5 rounded-full bg-[var(--accent)]" />
          )}
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            {ICONS[view]}
          </svg>
        </button>
      ))}
    </nav>
  );
}
