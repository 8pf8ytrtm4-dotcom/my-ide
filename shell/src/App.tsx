import { useCallback, useEffect, useMemo, useState } from 'react';
import TitleBar from './components/TitleBar';
import ActivityBar, { type SidebarView } from './components/ActivityBar';
import Sidebar from './components/Sidebar';
import StatusBar from './components/StatusBar';
import CommandPalette from './components/CommandPalette';
import EditorPlaceholder from './components/EditorPlaceholder';
import EditorArea from './components/EditorArea';
import { applyTheme, loadTheme, nextTheme, THEMES, type ThemeId } from './theme';
import { buildCommands } from './commands';
import { invokeWindow } from './window';
import { useWorkspace } from './useWorkspace';
import { registerNovaThemes } from './editor/monacoSetup';

const SIDEBAR_WIDTH = 264;

export default function App() {
  const [theme, setTheme] = useState<ThemeId>(loadTheme);
  const [sidebarView, setSidebarView] = useState<SidebarView>('files');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const ws = useWorkspace();

  useEffect(() => {
    applyTheme(theme);
    registerNovaThemes();
  }, [theme]);

  const toggleSidebar = useCallback(() => setSidebarOpen((v) => !v), []);
  const cycleTheme = useCallback(() => setTheme((t) => nextTheme(t)), []);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const openFolder = useCallback(() => void ws.openFolder(), [ws]);
  const saveActive = useCallback(() => void ws.saveFile(), [ws]);
  const splitEditor = useCallback(() => ws.split(), [ws]);

  const commands = useMemo(
    () =>
      buildCommands({
        toggleSidebar, cycleTheme, openPalette,
        windowAction: invokeWindow,
        openFolder, saveActive, splitEditor,
      }),
    [toggleSidebar, cycleTheme, openPalette, openFolder, saveActive, splitEditor],
  );

  // 全局快捷键：Ctrl+K 面板 / Ctrl+B 侧栏 / Ctrl+S 保存 / Ctrl+O 打开 / Esc 关闭
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (ctrl && !e.shiftKey && key === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (ctrl && key === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (ctrl && key === 's') {
        e.preventDefault();
        void ws.saveFile();
      } else if (ctrl && key === 'o') {
        e.preventDefault();
        void ws.openFolder();
      } else if (ctrl && e.key === '\\') {
        e.preventDefault();
        ws.split();
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleSidebar, ws]);

  const themeLabel = THEMES.find((t) => t.id === theme)?.label ?? '暗色';
  const activeDoc = ws.activePath ? ws.docs[ws.activePath] : undefined;
  const hasTabs = ws.groups.some((g) => g.paths.length > 0);

  return (
    <div className="flex h-full flex-col gap-1.5 p-1.5">
      <div className="glass-strong flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--border)] shadow-2xl">
        <TitleBar onOpenPalette={openPalette} />
        <div className="flex min-h-0 flex-1">
          <ActivityBar
            active={sidebarView}
            onSelect={(v) => {
              if (v === sidebarView && sidebarOpen) setSidebarOpen(false);
              else {
                setSidebarView(v);
                setSidebarOpen(true);
              }
            }}
          />
          {sidebarOpen && <Sidebar view={sidebarView} width={SIDEBAR_WIDTH} ws={ws} />}
          <main className="flex min-w-0 flex-1">
            {hasTabs ? (
              ws.groups.map((g, i) => (
                <div key={g.id} className="flex min-w-0 flex-1">
                  {i > 0 && <div className="w-px shrink-0 bg-[var(--border)]" />}
                  <EditorArea
                    group={g}
                    docs={ws.docs}
                    theme={theme}
                    isActive={g.active === ws.activePath}
                    showCloseGroup={ws.groups.length > 1}
                    onActivate={() => ws.focusGroup(g.id)}
                    onSetActive={ws.setActive}
                    onCloseFile={ws.closeFile}
                    onCloseGroup={() => ws.closeGroup(g.id)}
                    onChange={ws.updateDoc}
                    onFocus={() => ws.focusGroup(g.id)}
                  />
                </div>
              ))
            ) : (
              <div className="min-w-0 flex-1">
                <EditorPlaceholder />
              </div>
            )}
          </main>
        </div>
        <StatusBar
          theme={theme}
          themeLabel={themeLabel}
          onCycleTheme={cycleTheme}
          workspace={ws.root ? ws.root.split(/[\\/]/).filter(Boolean).pop() ?? ws.root : undefined}
          activeFile={activeDoc?.name}
          dirty={activeDoc?.dirty ?? false}
        />
      </div>
      <CommandPalette open={paletteOpen} commands={commands} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
