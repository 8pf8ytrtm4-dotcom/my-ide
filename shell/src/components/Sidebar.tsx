import type { SidebarView } from './ActivityBar';
import FileTree from './FileTree';
import AiPanel from './AiPanel';
import ToolsPanel from './ToolsPanel';
import DepsPanel from './DepsPanel';
import { GitPanel } from './GitPanel';
import { UpdatePanel } from './UpdatePanel';
import { ContainersPanel } from './ContainersPanel';
import { SettingsPanel } from './SettingsPanel';
import { ComponentsPanel } from './ComponentsPanel';
import type { useWorkspace } from '../useWorkspace';

type Workspace = ReturnType<typeof useWorkspace>;

interface Props {
  view: SidebarView;
  width: number;
  ws: Workspace;
  /** 依赖面板 → 在终端执行命令 */
  onRunCmd: (cmd: string) => void;
  /** 设置中心：命令引用（快捷键列表） */
  commands: Array<{ id: string; title: string; keybinding?: string }>;
  /** 组件中心等面板内部跳转视图 */
  onNavigate?: (v: SidebarView) => void;
}

const TITLES: Record<SidebarView, string> = {
  files: '资源管理器',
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

function Placeholder({ text }: { text: string }) {
  return (
    <div className="whitespace-pre-wrap px-4 py-6 text-[12px] leading-6 text-[var(--fg-dim)]">
      {text}
    </div>
  );
}

/** 侧栏：文件树（T3）/ Git / AI / 插件 / 工具链 / 依赖 */
export default function Sidebar({ view, width, ws, onRunCmd, commands, onNavigate }: Props) {
  return (
    <aside className="h-full shrink-0 overflow-y-auto" style={{ width }}>
      <div className="flex h-10 items-center justify-between px-4">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-dim)]">
          {TITLES[view]}
        </span>
        {view === 'files' && ws.root && (
          <button
            onClick={() => void ws.openFolder()}
            title="打开文件夹"
            className="transition-nova rounded-md px-1.5 text-[var(--fg-dim)] hover:bg-[var(--hover)] hover:text-[var(--fg)]"
          >
            ↻
          </button>
        )}
      </div>

      {view === 'files' && (
        <div className="pb-3">
          {!ws.root ? (
            <div className="px-4 py-2">
              <button
                onClick={() => void ws.openFolder()}
                className="transition-nova w-full rounded-lg border border-[var(--border)] bg-[var(--accent-soft)] px-3 py-2 text-[12px] text-[var(--fg)] hover:border-[var(--accent)]"
              >
                打开文件夹…（Ctrl+O）
              </button>
              <div className="mt-3 px-1 text-[11px] leading-5 text-[var(--fg-dim)]">
                选择一个工作区目录，文件树将展示其结构；点击文件在编辑器中打开，Ctrl+S 保存。
              </div>
            </div>
          ) : (
            ws.tree && (
              <FileTree
                node={ws.tree}
                activePath={ws.activePath}
                onToggle={(n) => void ws.toggleDir(n)}
                onOpenFile={(p) => void ws.openFile(p)}
              />
            )
          )}
        </div>
      )}
      {view === 'git' && <GitPanel root={ws.root} onRunCmd={onRunCmd} />}
      {view === 'ai' && <AiPanel ws={ws} />}
      {view === 'plugins' && <Placeholder text={'语言包 / 编译器 / 转换器插件市场将在 T4~T5 接入插件宿主后点亮。'} />}
      {view === 'tools' && <ToolsPanel />}
      {view === 'deps' && <DepsPanel ws={ws} onRunCmd={onRunCmd} />}
      {view === 'updates' && <UpdatePanel onRunCmd={onRunCmd} />}
      {view === 'containers' && <ContainersPanel onRunCmd={onRunCmd} />}
      {view === 'components' && <ComponentsPanel onNavigate={(v) => onNavigate?.(v)} />}
      {view === 'settings' && <SettingsPanel commands={commands} />}
    </aside>
  );
}
