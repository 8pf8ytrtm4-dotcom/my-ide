import { useEffect, useRef } from 'react';
import { languageFor, monaco, themeFor } from '../editor/monacoSetup';
import type { EditorGroup, FileDoc } from '../useWorkspace';
import { attachModelIfLsp } from '../lsp/monacoLsp';
import { breakpointDecorations } from '../debug/useDebugger';
import { useSettings } from '../settings/store';

/** 模块级模型缓存：同一文件多分组共享，关闭 Tab 不销毁（保留撤销历史） */
const models = new Map<string, monaco.editor.ITextModel>();

interface HostProps {
  path: string;
  doc: FileDoc;
  theme: string;
  langId: string;
  breakpoints?: Set<number>;
  onChange: (path: string, content: string) => void;
  onFocus: () => void;
  onToggleBreakpoint: (path: string, line0: number) => void;
  onCursor?: (line: number, col: number) => void;
}

function MonacoHost({ path, doc, theme, langId, breakpoints, onChange, onFocus, onToggleBreakpoint, onCursor }: HostProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const handlers = useRef({ onChange, onFocus, onToggleBreakpoint, onCursor, path });
  handlers.current = { onChange, onFocus, onToggleBreakpoint, onCursor, path };
  const [settings] = useSettings();

  // 创建编辑器（一次）
  useEffect(() => {
    const editor = monaco.editor.create(containerRef.current!, {
      model: null,
      theme: themeFor(theme),
      fontSize: settings.fontSize,
      fontFamily: settings.fontFamily,
      minimap: { enabled: true },
      automaticLayout: true,
      scrollBeyondLastLine: false,
      padding: { top: 10 },
      renderLineHighlight: 'line',
      smoothScrolling: true,
      glyphMargin: true,
    });
    editorRef.current = editor;
    // HeaderBar 工具栏的编辑/断点按钮经此触发 Monaco 内置 action（T18）
    (window as unknown as Record<string, unknown>).__novaEditor = editor;
    const sub = editor.onDidChangeModelContent(() => {
      const m = editor.getModel();
      // 用最新 path（切换文件后闭包里的旧 path 会写错文档）
      if (m) handlers.current.onChange(handlers.current.path, m.getValue());
    });
    // 断点：点击行号槽（glyph margin）
    const mouseSub = editor.onMouseDown((e) => {
      if (
        e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN &&
        e.target.position &&
        handlers.current.onToggleBreakpoint
      ) {
        handlers.current.onToggleBreakpoint(handlers.current.path, e.target.position.lineNumber - 1);
      }
    });
    editor.onDidFocusEditorText(() => handlers.current.onFocus());
    // 光标位置 → 状态栏（T18）
    const cursorSub = editor.onDidChangeCursorPosition((e) =>
      handlers.current.onCursor?.(e.position.lineNumber, e.position.column),
    );
    return () => {
      sub.dispose();
      mouseSub.dispose();
      cursorSub.dispose();
      editor.dispose();
      editorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 切换文件 → 挂载对应模型 + LSP didOpen
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    let model = models.get(path);
    if (!model || model.isDisposed()) {
      model = monaco.editor.createModel(doc.content, langId || languageFor(doc.name), monaco.Uri.file(path));
      models.set(path, model);
    }
    if (editor.getModel() !== model) editor.setModel(model);
    void attachModelIfLsp(model);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, langId]);

  // 外部刷新（编码转换/磁盘变更 reloadFile）→ doc.content 与模型不一致时回写
  useEffect(() => {
    const model = models.get(path);
    if (!model || model.isDisposed()) return;
    if (model.getValue() !== doc.content) model.setValue(doc.content);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.content, path]);

  // 设置中心：字号/字体/Tab 宽度即时生效（T15）
  useEffect(() => {
    editorRef.current?.updateOptions({ fontSize: settings.fontSize, fontFamily: settings.fontFamily });
    for (const m of monaco.editor.getModels()) {
      if (!m.isDisposed()) m.updateOptions({ tabSize: settings.tabSize, insertSpaces: true });
    }
  }, [settings.fontSize, settings.fontFamily, settings.tabSize]);

  // 断点装饰（按模型挂载）
  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model) return;
    let ids = editor.deltaDecorations([], breakpointDecorations(breakpoints));
    return () => {
      ids = editor.deltaDecorations(ids, []);
    };
  }, [path, breakpoints]);

  // 主题切换
  useEffect(() => {
    monaco.editor.setTheme(themeFor(theme));
  }, [theme]);

  return <div ref={containerRef} className="h-full w-full" data-testid={`monaco-${path}`} />;
}

interface Props {
  group: EditorGroup;
  docs: Record<string, FileDoc>;
  theme: string;
  isActive: boolean;
  showCloseGroup: boolean;
  langFor: (path: string) => string;
  breakpoints?: Set<number>;
  onActivate: () => void;
  onSetActive: (groupId: number, path: string) => void;
  onCloseFile: (path: string) => void;
  onCloseGroup: () => void;
  onChange: (path: string, content: string) => void;
  onFocus: () => void;
  onToggleBreakpoint: (path: string, line0: number) => void;
  onCursor?: (line: number, col: number) => void;
}

/** 编辑器分组：Tab 条 + Monaco，支持多分组分屏 */
export default function EditorArea({
  group, docs, theme, isActive, showCloseGroup, langFor, breakpoints,
  onActivate, onSetActive, onCloseFile, onCloseGroup, onChange, onFocus, onToggleBreakpoint, onCursor,
}: Props) {
  const activeDoc = group.active ? docs[group.active] : undefined;

  return (
    <div
      onMouseDown={onActivate}
      className={`flex min-w-0 flex-1 flex-col ${isActive ? '' : 'opacity-90'}`}
    >
      {/* Tab 条（T18 Sameko 胶囊 tab） */}
      <div className="flex h-11 shrink-0 items-center gap-2 overflow-x-auto border-b border-[var(--border)] bg-[var(--glass)] px-3">
        {group.paths.map((p) => {
          const doc = docs[p];
          const active = group.active === p;
          return (
            <div
              key={p}
              onClick={() => onSetActive(group.id, p)}
              onAuxClick={(e) => e.button === 1 && onCloseFile(p)}
              className={`transition-nova group flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 text-[12.5px] font-semibold ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--fg)] shadow-sm'
                  : 'border-[var(--border)] bg-[var(--glass-strong)] text-[var(--fg-dim)] hover:-translate-y-0.5 hover:text-[var(--fg)]'
              }`}
              title={p}
            >
              <span className="max-w-[160px] truncate">{doc?.name ?? p.split(/[\\/]/).pop()}</span>
              {doc?.dirty ? (
                <span className="h-2 w-2 rounded-full bg-[var(--accent)]" title="未保存" />
              ) : (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseFile(p);
                  }}
                  className="hidden h-4 w-4 items-center justify-center rounded-full text-[var(--fg-dim)] hover:bg-[var(--danger)] hover:text-white group-hover:flex"
                  aria-label="关闭"
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
        <div className="ml-auto flex items-center">
          {showCloseGroup && (
            <button
              onClick={onCloseGroup}
              title="关闭此分组"
              className="transition-nova rounded-md px-2 py-0.5 text-[11px] text-[var(--fg-dim)] hover:bg-[var(--hover)]"
            >
              ✕ 分组
            </button>
          )}
        </div>
      </div>

      {/* 编辑区 */}
      <div className="min-h-0 flex-1 bg-[var(--glass-strong)]/40">
        {group.active && activeDoc ? (
          <MonacoHost
            path={group.active}
            doc={activeDoc}
            theme={theme}
            langId={langFor(group.active)}
            breakpoints={breakpoints}
            onChange={onChange}
            onFocus={onFocus}
            onToggleBreakpoint={onToggleBreakpoint}
            onCursor={onCursor}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[12px] text-[var(--fg-dim)]">
            从左侧文件树打开文件，或按 Ctrl+K
          </div>
        )}
      </div>
    </div>
  );
}
