import { useCallback, useEffect, useMemo, useState } from 'react';
import TitleBar from './components/TitleBar';
import ActivityBar, { type SidebarView } from './components/ActivityBar';
import Sidebar from './components/Sidebar';
import StatusBar from './components/StatusBar';
import CommandPalette from './components/CommandPalette';
import EditorPlaceholder from './components/EditorPlaceholder';
import { applyTheme, loadTheme, nextTheme, THEMES, type ThemeId } from './theme';
import { buildCommands } from './commands';
import { invokeWindow } from './window';

const SIDEBAR_WIDTH = 264;

export default function App() {
  const [theme, setTheme] = useState<ThemeId>(loadTheme);
  const [sidebarView, setSidebarView] = useState<SidebarView>('files');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleSidebar = useCallback(() => setSidebarOpen((v) => !v), []);
  const cycleTheme = useCallback(() => setTheme((t) => nextTheme(t)), []);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const windowAction = useCallback(
    (action: 'minimize' | 'maximize' | 'close') => invokeWindow(action),
    [],
  );

  const commands = useMemo(
    () => buildCommands({ toggleSidebar, cycleTheme, openPalette, windowAction }),
    [toggleSidebar, cycleTheme, openPalette, windowAction],
  );

  // 全局快捷键：Ctrl+K 命令面板、Ctrl+B 侧栏、Esc 关闭面板
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (ctrl && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleSidebar]);

  const themeLabel = THEMES.find((t) => t.id === theme)?.label ?? '暗色';

  return (
    <div className="flex h-full flex-col gap-1.5 p-1.5">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--border)] glass-strong shadow-2xl">
        <TitleBar onOpenPalette={openPalette} />
        <div className="flex min-h-0 flex-1">
          <ActivityBar active={sidebarView} onSelect={(v) => {
            if (v === sidebarView && sidebarOpen) setSidebarOpen(false);
            else {
              setSidebarView(v);
              setSidebarOpen(true);
            }
          }} />
          {sidebarOpen && <Sidebar view={sidebarView} width={SIDEBAR_WIDTH} />}
          <main className="min-w-0 flex-1 bg-[var(--glass)]/40">
            <EditorPlaceholder />
          </main>
        </div>
        <StatusBar
          theme={theme}
          themeLabel={themeLabel}
          onCycleTheme={cycleTheme}
        />
      </div>
      <CommandPalette open={paletteOpen} commands={commands} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
