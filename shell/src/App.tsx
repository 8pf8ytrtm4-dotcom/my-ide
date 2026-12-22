import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import HeaderBar, { compileOf } from './components/HeaderBar';
import BrowserPanel from './components/BrowserPanel';
import { type SidebarView } from './components/ActivityBar';
import Sidebar from './components/Sidebar';
import StatusBar from './components/StatusBar';
import CommandPalette from './components/CommandPalette';
import EditorPlaceholder from './components/EditorPlaceholder';
import EditorArea from './components/EditorArea';
import { applyTheme, nextTheme, THEMES, type ThemeId } from './theme';
import { useSettings } from './settings/store';
import { matchCombo } from './keymap';
import { buildCommands } from './commands';
import { invokeWindow } from './window';
import { useWorkspace } from './useWorkspace';
import { monaco, registerNovaThemes, languageFor } from './editor/monacoSetup';
import { langRegistry } from './langs/registry';
import { ensureTextMate } from './langs/textmate';
import { ensureLsp } from './lsp/monacoLsp';
import { useDebugger } from './debug/useDebugger';
import DebugPanel from './components/DebugPanel';
import TerminalPanel from './components/TerminalPanel';
import { setupInlineCompletions, toggleInline as toggleInlinePref } from './ai/inline';
import { loadConfig } from './ai/gateway';
import { readBytes, detectEncoding, convertFileToUtf8 } from './convert/encoding';
import { convertDoc } from './convert/docconv';
import { fs, isTauri } from './fs';

const SIDEBAR_WIDTH = 264;

export default function App() {
  const [settings, updateSettings] = useSettings();
  const theme = settings.theme;
  useEffect(() => {
    applyTheme(settings.theme);
  }, [settings.theme]);
  const [sidebarView, setSidebarView] = useState<SidebarView>('files');
  /** 半屏内置浏览器（T18.6） */
  const [browserOpen, setBrowserOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  /** 未识别扩展名（需要安装语言包） */
  const [unknownExt, setUnknownExt] = useState<string | null>(null);
  const [debugVisible, setDebugVisible] = useState(false);
  /** 终端面板显隐（T7） */
  const [termVisible, setTermVisible] = useState(false);
  /** 待投递到终端的命令（T10 依赖拉取） */
  const [termPendingCmd, setTermPendingCmd] = useState<string | null>(null);
  /** 活动文件编码（T11 检测） */
  const [fileEnc, setFileEnc] = useState<string | undefined>(undefined);
  /** 光标位置（T18 状态栏） */
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  /** LSP 状态（状态栏指示） */
  const [lsp, setLsp] = useState<{ status: 'off' | 'ready' | 'error'; lang?: string; msg?: string }>({ status: 'off' });
  const ws = useWorkspace();
  const dbg = useDebugger();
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

  // NOVA_WORKSPACE 自动工作区（E2E 冒烟 / 开发免选目录）
  useEffect(() => {
    if (!isTauri) return;
    void (async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const p = await invoke<string | null>('nova_workspace');
        if (p) await ws.openPath(p);
      } catch (e) {
        console.warn('[nova] 自动工作区打开失败', e);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        // LSP：语言包声明了服务器则启动（必须 await——否则模型挂载早于
        // wired 注册，didOpen 丢失，服务器永远不推送诊断）
        if (hit.lsp && isTauri) {
          try {
            await ensureLsp(hit, hit.langId, ws.root);
            setLsp({ status: 'ready', lang: hit.langId });
          } catch (e) {
            console.warn('[nova] LSP 启动失败', e);
            setLsp({ status: 'error', lang: hit.langId, msg: e instanceof Error ? e.message : String(e) });
          }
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
  }, [ws.root]);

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
  const cycleTheme = useCallback(
    () => void updateSettings({ theme: nextTheme(theme) }),
    [theme, updateSettings],
  );
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const openFolder = useCallback(() => void ws.openFolder(), [ws]);
  const saveActive = useCallback(() => void ws.saveFile(), [ws]);
  const splitEditor = useCallback(() => ws.split(), [ws]);

  /* ---------- 调试 ---------- */
  const debugStart = useCallback(() => {
    setDebugVisible(true);
    if (dbg.state.status === 'stopped') void dbg.cont();
    else if (dbg.state.status === 'idle' && ws.activePath) void dbg.launch(ws.activePath, ws.root);
  }, [dbg, ws.activePath, ws.root]);

  const debugStop = useCallback(() => void dbg.stop(), [dbg]);
  const debugNext = useCallback(() => {
    setDebugVisible(true);
    void dbg.next();
  }, [dbg]);
  const debugStepIn = useCallback(() => {
    setDebugVisible(true);
    void dbg.stepIn();
  }, [dbg]);
  const toggleDebugPanel = useCallback(() => setDebugVisible((v) => !v), []);
  const toggleTerminal = useCallback(() => setTermVisible((v) => !v), []);

  /* ---------- AI（T8） ---------- */
  const openAi = useCallback(() => {
    setSidebarView('ai');
    setSidebarOpen(true);
  }, []);
  const toggleInlineCmd = useCallback(() => {
    void toggleInlinePref().then((on) => console.log(`[nova] AI 行内补全：${on ? '开' : '关'}`));
  }, []);
  const openTools = useCallback(() => {
    setSidebarView('tools');
    setSidebarOpen(true);
  }, []);
  const openDeps = useCallback(() => {
    setSidebarView('deps');
    setSidebarOpen(true);
  }, []);
  const openUpdates = useCallback(() => {
    setSidebarView('updates');
    setSidebarOpen(true);
  }, []);
  const openContainers = useCallback(() => {
    setSidebarView('containers');
    setSidebarOpen(true);
  }, []);
  const openSettings = useCallback(() => {
    setSidebarView('settings');
    setSidebarOpen(true);
  }, []);

  /** 侧栏视图切换（原 ActivityBar 语义：同视图点击=收起） */
  const toggleView = useCallback(
    (v: SidebarView) => {
      if (v === sidebarView && sidebarOpen) setSidebarOpen(false);
      else {
        setSidebarView(v);
        setSidebarOpen(true);
      }
    },
    [sidebarView, sidebarOpen],
  );

  /** 编译/运行（T18，Sameko-GCC 经终端执行） */
  const buildAction = useCallback(
    (kind: 'compile' | 'run' | 'both') => {
      const p = ws.activePath;
      if (!p) return;
      const c = compileOf(p);
      if (!c) return;
      if (kind === 'run') runCmdInTerminal(`"${c.bin}.exe"`);
      else if (kind === 'compile') runCmdInTerminal(c.cmd);
      else runCmdInTerminal(`${c.cmd} && "${c.bin}.exe"`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ws.activePath],
  );
  /** 在内置终端执行命令（打开面板并投递，T10） */
  const runCmdInTerminal = useCallback((cmd: string) => {
    setTermVisible(true);
    setTermPendingCmd(cmd);
  }, []);

  // 活动文件编码检测（T11）
  useEffect(() => {
    if (!ws.activePath || !isTauri) {
      setFileEnc(undefined);
      return;
    }
    let cancelled = false;
    void readBytes(ws.activePath)
      .then((b) => {
        if (!cancelled) setFileEnc(detectEncoding(b));
      })
      .catch(() => {
        if (!cancelled) setFileEnc(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [ws.activePath]);

  /* ---------- 文档转换 / 编码转换（T11） ---------- */
  const convertTo = useCallback(
    async (target: 'html' | 'md') => {
      const p = ws.activePath;
      if (!p) return;
      const content = ws.docs[p]?.content ?? (await fs.readFile(p));
      const { outPath, outContent } = convertDoc(p, content, target);
      await fs.writeFile(outPath, outContent);
      await openFile(outPath);
      console.log(`[nova] 转换完成：${p} → ${outPath}`);
    },
    [ws.activePath, ws.docs, openFile],
  );

  const convertEncToUtf8 = useCallback(async () => {
    const p = ws.activePath;
    if (!p || !isTauri) return;
    try {
      const { from, changed } = await convertFileToUtf8(p);
      if (changed) {
        await ws.reloadFile(p);
        setFileEnc('UTF-8');
        console.log(`[nova] 编码转换：${from} → UTF-8（${p}）`);
      } else {
        console.log(`[nova] 已是 UTF-8，无需转换（${p}）`);
      }
    } catch (e) {
      console.warn('[nova] 编码转换失败', e);
    }
  }, [ws]);

  // AI 网关：启动加载配置 + 注册行内补全
  useEffect(() => {
    void loadConfig();
    setupInlineCompletions();
  }, []);

  /** 调用栈点击 → 跳转到活动编辑器对应行 */
  const revealLine = useCallback(
    (line1: number) => {
      const editor = monaco.editor
        .getEditors()
        .find((e) => e.getModel()?.uri.path.replace(/^\//, '') === (ws.activePath ?? '').replace(/\\/g, '/')) 
        ?? monaco.editor.getEditors()[0];
      const model = editor?.getModel();
      if (!editor || !model) return;
      editor.setPosition({ lineNumber: line1, column: 1 });
      editor.revealLineInCenter(line1);
    },
    [ws.activePath],
  );

  const commands = useMemo(
    () =>
      buildCommands({
        toggleSidebar, cycleTheme, openPalette,
        windowAction: invokeWindow,
        openFolder, saveActive, splitEditor,
        debugStart, debugStop, debugNext, debugStepIn, toggleDebugPanel, toggleTerminal,
        openAi, toggleInline: toggleInlineCmd, openTools, openDeps, openUpdates, openContainers, openSettings,
        buildOnly: () => buildAction('compile'),
        runOnly: () => buildAction('run'),
        buildRun: () => buildAction('both'),
        convertToHtml: () => void convertTo('html'),
        convertToMd: () => void convertTo('md'),
        encToUtf8: () => void convertEncToUtf8(),
      }),
    [toggleSidebar, cycleTheme, openPalette, openFolder, saveActive, splitEditor,
     debugStart, debugStop, debugNext, debugStepIn, toggleDebugPanel, toggleTerminal,
     openAi, toggleInlineCmd, openTools, openDeps, openUpdates, openContainers, openSettings, buildAction, convertTo, convertEncToUtf8],
  );

  // 全局快捷键：基于命令表 keybinding + 设置覆盖分发（T15）
  // chord（多段序列）不参与单事件匹配；Escape 关闭面板
  const effectiveKeys = useMemo(() => {
    const list: Array<{ id: string; combo: string; run: () => void }> = [];
    for (const c of commands) {
      const combo = settings.keybindings[c.id] ?? c.keybinding ?? '';
      if (combo && !combo.includes(' ')) list.push({ id: c.id, combo, run: c.run });
    }
    return list;
  }, [commands, settings.keybindings]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const hit = effectiveKeys.find((k) => matchCombo(e, k.combo));
      if (hit) {
        e.preventDefault();
        // 面板类动作为开关语义（命令表 run 是打开）
        if (hit.id === 'nova.view.commandPalette') setPaletteOpen((v) => !v);
        else if (hit.id === 'nova.term.toggle') setTermVisible((v) => !v);
        else if (hit.id === 'nova.view.toggleSidebar') toggleSidebar();
        else hit.run();
        return;
      }
      if (e.key === 'Escape') setPaletteOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [effectiveKeys, toggleSidebar]);

  const themeLabel = THEMES.find((t) => t.id === theme)?.label ?? '暗色';
  const activeDoc = ws.activePath ? ws.docs[ws.activePath] : undefined;
  const hasTabs = ws.groups.some((g) => g.paths.length > 0);

  const wsView = useMemo(() => ({ ...ws, openFile }), [ws, openFile]);

  // 开发期调试句柄（浏览器 QA 用）
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__nova = { monaco, langRegistry, langCache: langCache.current };
  }

  return (
    <div className="flex h-full flex-col">
      <HeaderBar
        commands={commands}
        sidebarView={sidebarView}
        sidebarOpen={sidebarOpen}
        onToggleView={toggleView}
        onOpenPalette={openPalette}
        onRunCmd={runCmdInTerminal}
        activePath={ws.activePath}
        termVisible={termVisible}
        onToggleTerminal={toggleTerminal}
        browserOpen={browserOpen}
        onToggleBrowser={() => setBrowserOpen((v) => !v)}
      />
      {/* 卡片区（T18 Sameko 式：侧栏与编辑器各自独立圆角卡片，gap-3/p-3） */}
      <div className="flex min-h-0 flex-1 gap-3 p-3">
        {sidebarOpen && (
          <div className="glass-strong flex shrink-0 flex-col overflow-hidden rounded-[20px] border border-[var(--border)] shadow-xl">
            <Sidebar
              view={sidebarView}
              width={SIDEBAR_WIDTH}
              ws={wsView}
              onRunCmd={runCmdInTerminal}
              commands={commands}
              onNavigate={(v) => {
                setSidebarView(v);
                setSidebarOpen(true);
              }}
            />
          </div>
        )}
        <main className="glass-strong flex min-w-0 flex-1 flex-col overflow-hidden rounded-[20px] border border-[var(--border)] shadow-xl">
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
              <div className="flex min-w-0 flex-1">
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
                      breakpoints={g.active ? dbg.breakpoints[g.active] : undefined}
                      onActivate={() => ws.focusGroup(g.id)}
                      onSetActive={ws.setActive}
                      onCloseFile={ws.closeFile}
                      onCloseGroup={() => ws.closeGroup(g.id)}
                      onChange={ws.updateDoc}
                      onFocus={() => ws.focusGroup(g.id)}
                      onToggleBreakpoint={(p, l) => void dbg.toggleBreakpoint(p, l)}
                      onCursor={(line, col) => setCursor({ line, col })}
                    />
                  </div>
                ))
              ) : (
                <div className="min-w-0 flex-1">
                  <EditorPlaceholder />
                </div>
              )}
              </div>
              {/* 半屏内置浏览器（T18.6） */}
              {browserOpen && <BrowserPanel onClose={() => setBrowserOpen(false)} />}
            </div>
            {debugVisible && (
              <DebugPanel
                state={dbg.state}
                onContinue={debugStart}
                onNext={debugNext}
                onStepIn={debugStepIn}
                onStop={debugStop}
                onClose={() => setDebugVisible(false)}
                onStackClick={revealLine}
              />
            )}
            {termVisible && (
              <TerminalPanel
                cwd={ws.root ?? undefined}
                onClose={() => setTermVisible(false)}
                pendingCmd={termPendingCmd}
                onPendingConsumed={() => setTermPendingCmd(null)}
              />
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
        lsp={lsp}
        enc={fileEnc}
        cursor={cursor}
        language={ws.activePath ? langFor(ws.activePath) : undefined}
        indent={settings.tabSize}
      />
      <CommandPalette open={paletteOpen} commands={commands} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
