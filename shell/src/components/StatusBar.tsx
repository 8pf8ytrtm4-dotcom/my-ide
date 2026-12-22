import type { ThemeId } from '../theme';

interface Props {
  theme: ThemeId;
  themeLabel: string;
  onCycleTheme: () => void;
  workspace?: string;
  activeFile?: string;
  dirty?: boolean;
  lsp?: { status: 'off' | 'ready' | 'error'; lang?: string; msg?: string };
  /** 活动文件的检测编码（T11） */
  enc?: string;
  /** 光标位置（T18） */
  cursor?: { line: number; col: number };
  /** 语言 id（T18） */
  language?: string;
  /** Tab 宽度（T18） */
  indent?: number;
}

/** 底栏：状态 / 编码 / 分支 / 主题 + 行列/语言/缩进（Sameko 式） */
export default function StatusBar({ theme, themeLabel, onCycleTheme, workspace, activeFile, dirty, lsp, enc, cursor, language, indent }: Props) {
  const encLabel = enc ?? 'UTF-8';
  const encOk = encLabel.startsWith('UTF-8') && !encLabel.includes('BOM');
  return (
    <footer className="glass flex h-7 shrink-0 items-center justify-between border-t px-3 text-[11px] text-[var(--fg-dim)]">
      <div className="flex items-center gap-4">
        <span className="flex items-center gap-1">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="6" cy="6" r="2.4" />
            <circle cx="6" cy="18" r="2.4" />
            <circle cx="18" cy="8" r="2.4" />
            <path d="M6 8.4v7.2M18 10.4c0 4-4 3.6-8 5.2" />
          </svg>
          main
        </span>
        <span>{workspace ? `工作区：${workspace}` : '工作区未打开'}</span>
        {activeFile && (
          <span className="flex items-center gap-1.5 text-[var(--fg)]">
            {dirty && <span className="h-2 w-2 rounded-full bg-[var(--accent)]" title="未保存" />}
            {activeFile}
          </span>
        )}
        <span className="text-[var(--ok)]">● Core 就绪</span>
        {lsp && lsp.status === 'ready' && (
          <span className="text-[var(--ok)]" title={`语言服务已连接：${lsp.lang}`}>
            LSP {lsp.lang}
          </span>
        )}
        {lsp && lsp.status === 'error' && (
          <span className="max-w-[320px] truncate text-[var(--danger)]" title={lsp.msg ?? ''}>
            LSP ✗ {lsp.msg ?? lsp.lang}
          </span>
        )}
      </div>
      <div className="flex items-center gap-4">
        {language && <span className="text-[var(--fg)]">{language}</span>}
        {indent !== undefined && <span>空格{indent}</span>}
        {cursor && <span>第 {cursor.line} 行，{cursor.col} 列</span>}
        <span
          className={encOk ? '' : 'text-[#d29922]'}
          title={encOk ? '文件编码' : `检测到 ${encLabel}——命令面板可转换为 UTF-8`}
        >
          {encLabel}
        </span>
        <span>LF</span>
        <button
          onClick={onCycleTheme}
          title={`当前主题：${themeLabel}（点击切换）`}
          className="transition-nova rounded-md px-2 py-0.5 hover:bg-[var(--hover)] hover:text-[var(--fg)]"
        >
          {theme === 'hc' ? '高对比' : theme === 'light' ? '亮色' : '暗色'}
        </button>
        <span>Nova 0.1.0</span>
      </div>
    </footer>
  );
}
