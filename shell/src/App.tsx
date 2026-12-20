import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { monaco, registerNovaThemes, languageFor } from './editor/monacoSetup';
import { langRegistry } from './langs/registry';
import { ensureTextMate } from './langs/textmate';
import { fs, isTauri } from './fs';

const SIDEBAR_WIDTH = 264;

export default function App() {
  const [theme, setTheme] = useState<ThemeId>(loadTheme);
  const [sidebarView, setSidebarView] = useState<SidebarView>('files');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  /** 未识别扩展名（需要安装语言包） */
  const [unknownExt, setUnknownExt] = useState<string | null>(null);
  const ws = useWorkspace();
  const langCache = useRef(new Map<string, string>());

  useEffect(() => {
    applyTheme(theme);
    registerNovaThemes();
  }, [theme]);

  // 启动时扫描已安装语言包插件（本体零内置语言）
  useEffect(() => {
    void (async () => {
      try {
        let roots: string[] = [];
        if (isTauri) {
          const { invoke } = await import('@tauri-apps/api/core');
          const root = await invoke<string | null>('nova_root');
          if (root) {
            roots = ['languages', 'compilers', 'ai', 'converters'].map((d) => `${root}/plugins/${d}`);
          }
        }
        const n = await langRegistry.scan(roots);
        console.log(`[nova] 语言包扫描完成: ${n} 个`);
      } catch (e) {
        console.warn('[nova] 语言包扫描失败', e);
      }
    })();
  }, []);

  /** 打开文件前接线语言：插件注册表 → TextMate → 内置回退 → 未识别提示 */
  const ensureLanguage = useCallback(async (path: string): Promise<string> => {
    const name = path.split(/[\\/]/).pop() ?? path;
    const hit = langRegistry.detect(name);
    if (hit) {
      try {
        if (hit.grammarPath) {
          await ensureTextMate(hit.langId, () => fs.readFile(`${hit.pluginRoot}/${hit.grammarPath}`));
        } else if (!monaco.languages.getLanguages().some((l) => l.id === hit.langId)) {
          monaco.languages.register({ id: hit.langId });
        }
        setUnknownExt(null);
        return hit.langId;
      } catch (e) {
        console.warn('[nova] TextMate 接线失败，回退内置', e);
      }
    }
    const lang = languageFor(name);
    if (lang !== 'plaintext') {
      setUnknownExt(null);
      return lang;
    }
    const ext = /\.([^.]+)$/.exec(name)?.[1];
    setUnknownExt(ext ? `.${ext}` : null);
    return 'plaintext';
  }, []);

  const openFile = useCallback(
    async (path: string) => {
      const lang = await ensureLanguage(path);
      langCache.current.set(path, lang);
      await ws.openFile(path);
    },
    [ws, ensureLanguage],
  );

  const langFor = useCallback(
    (path: string) =>
      langCache.current.get(path) ?? languageFor(path.split(/[\\/]/).pop() ?? path),
    [],
  );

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

  const wsView = useMemo(() => ({ ...ws, openFile }), [ws, openFile]);

  // 开发期调试句柄（浏览器 QA 用）
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__nova = { monaco, langRegistry, langCache: langCache.current };
  }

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
          {sidebarOpen && <Sidebar view={sidebarView} width={SIDEBAR_WIDTH} ws={wsView} />}
          <main className="flex min-w-0 flex-1 flex-col">
            {unknownExt && hasTabs && (
              <div className="glass flex shrink-0 items-center gap-3 border-b px-4 py-1.5 text-[12px] text-[var(--fg-dim)]">
                <span className="text-[var(--accent)]">⚠</span>
                <span>
                  未识别扩展名 <b className="text-[var(--fg)]">{unknownExt}</b> —— 尚未安装对应语言包
                </span>
                <button
                  onClick={() => {
                    setSidebarView('plugins');
                    setSidebarOpen(true);
                  }}
                  className="transition-nova rounded-md border border-[var(--border)] px-2 py-0.5 hover:border-[var(--accent)] hover:text-[var(--fg)]"
                >
                  打开插件市场
                </button>
                <button
                  onClick={() => setUnknownExt(null)}
                  className="transition-nova ml-auto rounded-md px-2 py-0.5 hover:bg-[var(--hover)]"
                >
                  ✕
                </button>
              </div>
            )}
            <div className="flex min-h-0 flex-1">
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
                      langFor={langFor}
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
            </div>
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
