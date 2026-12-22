/**
 * 顶部 header（T18，Sameko 风格）：胶囊 logo + 菜单组下拉 + 工具栏 tool-group + 窗口按钮。
 * 替代旧 TitleBar；侧栏视图切换并入（去常驻 ActivityBar，贴 Sameko 抽屉式）。
 * 编辑类按钮经 window.__novaEditor 触发 Monaco 内置 action；编译运行经终端执行 Sameko-GCC。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { invokeWindow, isTauri } from '../window';
import type { Command } from '../commands';
import type { SidebarView } from './ActivityBar';

export const SAMEKO_GCC = 'c:\\IDE\\Sameko-GCC\\bin';

/** C/C++ 编译命令（Sameko-GCC）；非源文件返回 null */
export function compileOf(file: string): { cc: string; bin: string; cmd: string } | null {
  const m = /^(.*)\.(c|cc|cpp|cxx|c\+\+|mm)$/i.exec(file);
  if (!m) return null;
  const isC = /\.c$/i.test(file);
  const bin = file.replace(/\.[^.]+$/, '');
  const cc = `${SAMEKO_GCC}\\${isC ? 'gcc.exe' : 'g++.exe'}`;
  const std = isC ? '-std=c17' : '-std=c++23';
  return { cc, bin, cmd: `"${cc}" -g ${std} -o "${bin}" "${file}"` };
}

function mono(action: string) {
  const ed = (window as unknown as { __novaEditor?: { trigger: (s: string, h: string, p: null) => void } }).__novaEditor;
  ed?.trigger('nova', action, null);
}

interface Props {
  commands: Command[];
  sidebarView: SidebarView;
  sidebarOpen: boolean;
  onToggleView: (v: SidebarView) => void;
  onOpenPalette: () => void;
  onRunCmd: (cmd: string) => void;
  activePath?: string | null;
  termVisible: boolean;
  onToggleTerminal: () => void;
  /** 半屏内置浏览器（T18.6） */
  browserOpen: boolean;
  onToggleBrowser: () => void;
}

interface MenuDef {
  label: string;
  items: Array<{ title: string; run: () => void; shortcut?: string; danger?: boolean }>;
}

/* ---------- 图标（线性 18px，风格对齐 Phosphor） ---------- */
const I = (d: string) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const ICONS = {
  folder: I('M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z'),
  save: I('M5 4h11l3 3v13H5V4zM8 4v5h7V4M8 20v-6h8v6'),
  undo: I('M8 8H5V5M5.5 8.5A7 7 0 1 1 5 13'),
  redo: I('M16 8h3V5M18.5 8.5A7 7 0 1 0 19 13'),
  cut: I('M6 6l12 12M18 6L6 18M8.5 8.5a3 3 0 1 0 0.01 0M8.5 15.5a3 3 0 1 0 0.01 0'),
  copy: I('M9 9h10v10H9zM5 15V5h10'),
  paste: I('M9 4h6v3H9zM7 6H5v14h14V6h-2M9 12h6M9 16h4'),
  find: I('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.5 16.5L21 21'),
  compile: I('M4 6h16M4 12h10M4 18h16M17 10l3 3-3 3'),
  play: I('M7 5l12 7-12 7V5z'),
  buildRun: I('M5 5v6h6M5.5 11A7.5 7.5 0 1 0 8 5.5M14 10l5 3-5 3v-6z'),
  debug: I('M8 9h8v7a4 4 0 0 1-8 0V9zM5 12H3M21 12h-2M6.5 7L5 5.5M17.5 7L19 5.5M9 5h6'),
  bp: I('M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'),
  files: I('M4 5h6l2 2h8v12H4V5z'),
  ai: I('M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z'),
  terminal: I('M5 6l5 5-5 5M12 17h7'),
  browser: I('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.4 4 5.6 4 9s-1.5 6.6-4 9c-2.5-2.4-4-5.6-4-9s1.5-6.6 4-9z'),
  pkg: I('M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8'),
  settings: I('M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 13a7.7 7.7 0 0 0 0-2l2-1.5-2-3.4-2.3 1a7.7 7.7 0 0 0-1.7-1L15 3H9l-.4 2.6a7.7 7.7 0 0 0-1.7 1l-2.3-1-2 3.4L4.6 11a7.7 7.7 0 0 0 0 2l-2 1.5 2 3.4 2.3-1a7.7 7.7 0 0 0 1.7 1L9 21h6l.4-2.6a7.7 7.7 0 0 0 1.7-1l2.3 1 2-3.4-2-1.5z'),
};

/** 工具栏图标按钮（Sameko：36×34 圆角10，hover 软 tile，active 上色） */
function Tool({
  title,
  onClick,
  children,
  active,
  disabled,
  testid,
}: {
  title: string;
  onClick: () => void;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  testid?: string;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      disabled={disabled}
      data-testid={testid}
      className={`flex h-[34px] w-9 items-center justify-center rounded-[10px] text-[var(--fg-dim)] transition-colors disabled:opacity-35 ${
        active ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'hover:bg-[var(--hover)] hover:text-[var(--fg)]'
      }`}
    >
      {children}
    </button>
  );
}

function Group({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-0.5 rounded-[14px] bg-[var(--glass-strong)] p-[3px] shadow-[inset_0_0_0_1px_var(--border)]">
      {children}
    </div>
  );
}

export default function HeaderBar({
  commands,
  sidebarView,
  sidebarOpen,
  onToggleView,
  onOpenPalette,
  onRunCmd,
  activePath,
  termVisible,
  onToggleTerminal,
  browserOpen,
  onToggleBrowser,
}: Props) {
  const [maximized, setMaximized] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const cmd = (id: string) => commands.find((c) => c.id === id);

  // 点击外部关闭菜单
  useEffect(() => {
    if (!menu) return;
    const h = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [menu]);

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    import('@tauri-apps/api/window')
      .then(({ getCurrentWindow }) => getCurrentWindow().isMaximized())
      .then((v) => alive && setMaximized(v))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const winAct = async (a: 'minimize' | 'maximize' | 'close') => {
    await invokeWindow(a);
    if (a === 'maximize' && isTauri()) {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        setMaximized(await getCurrentWindow().isMaximized());
      } catch {
        /* ignore */
      }
    }
  };

  const run = (id: string) => {
    setMenu(null);
    cmd(id)?.run();
  };

  const src = activePath ?? null;
  const canBuild = !!src && !!compileOf(src);

  const build = (kind: 'compile' | 'run' | 'both') => {
    if (!src) return;
    if (kind === 'run') {
      const c = compileOf(src);
      if (c) onRunCmd(`"${c.bin}.exe"`);
      return;
    }
    const c = compileOf(src);
    if (!c) return;
    onRunCmd(kind === 'compile' ? c.cmd : `${c.cmd} && "${c.bin}.exe"`);
  };

  const menus: MenuDef[] = [
    {
      label: '文件',
      items: [
        { title: '打开文件夹…', run: () => run('nova.file.openFolder'), shortcut: 'Ctrl+O' },
        { title: '保存', run: () => run('nova.file.save'), shortcut: 'Ctrl+S' },
        { title: '向右分屏', run: () => run('nova.view.split'), shortcut: 'Ctrl+\\' },
      ],
    },
    {
      label: '编辑',
      items: [
        { title: '撤销', run: () => mono('undo'), shortcut: 'Ctrl+Z' },
        { title: '重做', run: () => mono('redo'), shortcut: 'Ctrl+Y' },
        { title: '剪切', run: () => mono('editor.action.clipboardCutAction'), shortcut: 'Ctrl+X' },
        { title: '复制', run: () => mono('editor.action.clipboardCopyAction'), shortcut: 'Ctrl+C' },
        { title: '粘贴', run: () => mono('editor.action.clipboardPasteAction'), shortcut: 'Ctrl+V' },
        { title: '查找', run: () => mono('actions.find'), shortcut: 'Ctrl+F' },
        { title: '替换', run: () => mono('editor.action.startFindReplaceAction'), shortcut: 'Ctrl+H' },
      ],
    },
    {
      label: '查看',
      items: [
        { title: '命令面板', run: () => run('nova.view.commandPalette'), shortcut: 'Ctrl+K' },
        { title: '侧栏显示/隐藏', run: () => run('nova.view.toggleSidebar'), shortcut: 'Ctrl+B' },
        { title: '终端', run: onToggleTerminal, shortcut: 'Ctrl+`' },
        { title: '文件资源管理器', run: () => onToggleView('files'), shortcut: 'Ctrl+E' },
        { title: 'AI 助手', run: () => run('nova.ai.open'), shortcut: 'Ctrl+L' },
        { title: '插件市场', run: () => onToggleView('plugins') },
        { title: '工具链', run: () => run('nova.tools.open') },
        { title: '依赖', run: () => run('nova.deps.open') },
        { title: '更新中心', run: () => run('nova.updates.open') },
        { title: '容器与远程', run: () => run('nova.containers.open') },
        { title: '设置', run: () => run('nova.settings.open') },
      ],
    },
    {
      label: '运行',
      items: [
        { title: '仅编译', run: () => build('compile'), shortcut: 'F9' },
        { title: '仅运行', run: () => build('run'), shortcut: 'F10' },
        { title: '编译并运行', run: () => build('both'), shortcut: 'F11' },
        { title: '开始调试', run: () => run('nova.debug.start'), shortcut: 'F5' },
        { title: '停止调试', run: () => run('nova.debug.stop'), shortcut: 'Shift+F5' },
        { title: '切换断点', run: () => mono('editor.debug.action.toggleBreakpoint') },
      ],
    },
    {
      label: 'AI',
      items: [
        { title: '打开 AI 助手', run: () => run('nova.ai.open'), shortcut: 'Ctrl+L' },
        { title: '行内补全 开/关', run: () => run('nova.ai.inlineToggle') },
      ],
    },
    {
      label: '设置',
      items: [
        { title: '设置中心', run: () => run('nova.settings.open') },
        { title: '切换主题', run: () => run('nova.theme.cycle'), shortcut: 'Ctrl+Alt+T' },
      ],
    },
  ];

  return (
    <header
      data-tauri-drag-region
      className="flex h-[54px] shrink-0 items-center gap-3 border-b-2 border-[var(--border)] bg-[var(--glass-strong)] px-4"
    >
      {/* 胶囊 logo */}
      <div className="flex h-9 shrink-0 items-center rounded-[30px] border border-[var(--border)] bg-[var(--accent)] px-4 text-[15px] font-bold tracking-wide text-white">
        Nova
      </div>

      {/* 菜单组 */}
      <div ref={menuRef} className="relative flex shrink-0 items-center gap-1 rounded-xl bg-[var(--glass)] p-1">
        {menus.map((m) => (
          <button
            key={m.label}
            onClick={() => setMenu(menu === m.label ? null : m.label)}
            className={`rounded-lg px-3.5 py-1.5 text-[13px] font-bold transition-colors ${
              menu === m.label ? 'bg-[var(--accent)] text-white' : 'text-[var(--fg-dim)] hover:bg-[var(--hover)] hover:text-[var(--fg)]'
            }`}
          >
            {m.label}
          </button>
        ))}
        {menu && (
          <div className="absolute left-0 top-full z-[2500] mt-1 min-w-56 rounded-2xl border border-[var(--border)] bg-[var(--glass-strong)] p-2 shadow-2xl backdrop-blur-xl">
            {menus
              .find((m) => m.label === menu)!
              .items.map((it) => (
                <button
                  key={it.title}
                  onClick={it.run}
                  className="flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-left text-[13px] text-[var(--fg)] hover:bg-[var(--hover)]"
                >
                  <span>{it.title}</span>
                  {it.shortcut && <span className="text-[11px] text-[var(--fg-dim)]">{it.shortcut}</span>}
                </button>
              ))}
          </div>
        )}
      </div>

      {/* 工具栏 */}
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
        <Group>
          <Tool title="打开文件夹 (Ctrl+O)" onClick={() => run('nova.file.openFolder')}>{ICONS.folder}</Tool>
          <Tool title="保存 (Ctrl+S)" onClick={() => run('nova.file.save')} disabled={!src}>{ICONS.save}</Tool>
        </Group>
        <Group>
          <Tool title="撤销 (Ctrl+Z)" onClick={() => mono('undo')}>{ICONS.undo}</Tool>
          <Tool title="重做 (Ctrl+Y)" onClick={() => mono('redo')}>{ICONS.redo}</Tool>
          <Tool title="剪切 (Ctrl+X)" onClick={() => mono('editor.action.clipboardCutAction')}>{ICONS.cut}</Tool>
          <Tool title="复制 (Ctrl+C)" onClick={() => mono('editor.action.clipboardCopyAction')}>{ICONS.copy}</Tool>
          <Tool title="粘贴 (Ctrl+V)" onClick={() => mono('editor.action.clipboardPasteAction')}>{ICONS.paste}</Tool>
          <Tool title="查找 (Ctrl+F)" onClick={() => mono('actions.find')}>{ICONS.find}</Tool>
        </Group>
        <Group>
          <Tool title="仅编译 (F9)" onClick={() => build('compile')} disabled={!canBuild} testid="tb-compile">{ICONS.compile}</Tool>
          <Tool title="仅运行 (F10)" onClick={() => build('run')} disabled={!canBuild} testid="tb-run">{ICONS.play}</Tool>
          <Tool title="编译并运行 (F11)" onClick={() => build('both')} disabled={!canBuild} testid="tb-buildrun">{ICONS.buildRun}</Tool>
          <Tool title="开始调试 (F5)" onClick={() => run('nova.debug.start')} disabled={!src}>{ICONS.debug}</Tool>
          <Tool title="切换断点" onClick={() => mono('editor.debug.action.toggleBreakpoint')} disabled={!src}>{ICONS.bp}</Tool>
        </Group>
        <Group>
          <Tool title="文件资源管理器 (Ctrl+E)" onClick={() => onToggleView('files')} active={sidebarOpen && sidebarView === 'files'}>{ICONS.files}</Tool>
          <Tool title="AI 助手 (Ctrl+L)" onClick={() => run('nova.ai.open')} active={sidebarOpen && sidebarView === 'ai'}>{ICONS.ai}</Tool>
          <Tool title="终端 (Ctrl+`)" onClick={onToggleTerminal} active={termVisible}>{ICONS.terminal}</Tool>
          <Tool title="内置浏览器（半屏）" onClick={onToggleBrowser} active={browserOpen}>{ICONS.browser}</Tool>
          <Tool title="组件中心（模块化安装）" onClick={() => onToggleView('components')} active={sidebarOpen && sidebarView === 'components'}>{ICONS.pkg}</Tool>
          <Tool title="设置" onClick={() => run('nova.settings.open')} active={sidebarOpen && sidebarView === 'settings'}>{ICONS.settings}</Tool>
        </Group>
      </div>

      {/* 窗口按钮 */}
      <div className="flex shrink-0 items-center">
        {(
          [
            { a: 'minimize', d: 'M5 12h14' },
            { a: 'maximize', d: maximized ? 'M6 6h12v12H6z M4 4h16v16H4z' : 'M5 5h14v14H5z' },
            { a: 'close', d: 'M6 6l12 12M18 6L6 18' },
          ] as const
        ).map(({ a, d }) => (
          <button
            key={a}
            onClick={() => void winAct(a)}
            aria-label={a}
            className={`flex h-[54px] w-12 items-center justify-center text-[var(--fg-dim)] transition-colors ${
              a === 'close' ? 'hover:bg-[var(--danger)] hover:text-white' : 'hover:bg-[var(--hover)] hover:text-[var(--fg)]'
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d={d} />
            </svg>
          </button>
        ))}
      </div>
    </header>
  );
}
