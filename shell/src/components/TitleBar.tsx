import { useEffect, useState } from 'react';
import { invokeWindow, isTauri } from '../window';

interface Props {
  onOpenPalette: () => void;
}

/** 无边框窗口的自绘标题栏（可拖拽 + 自定义窗口按钮） */
export default function TitleBar({ onOpenPalette }: Props) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    let mounted = true;
    import('@tauri-apps/api/window')
      .then(({ getCurrentWindow }) => getCurrentWindow().isMaximized())
      .then((v) => mounted && setMaximized(v))
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const act = async (a: 'minimize' | 'maximize' | 'close') => {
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

  return (
    <header
      data-tauri-drag-region
      className="title-drag glass flex h-10 shrink-0 items-center justify-between border-b px-3"
    >
      <div className="title-no-drag flex items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[var(--accent)] text-[11px] font-bold text-white">
          N
        </span>
        <span className="text-[13px] font-semibold tracking-wide">Nova IDE</span>
        <span className="ml-3 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] text-[var(--fg-dim)]">
          未打开工作区
        </span>
      </div>

      {/* 中央：快捷搜索入口 */}
      <button
        onClick={onOpenPalette}
        title="命令面板 Ctrl+K"
        className="title-no-drag transition-nova absolute left-1/2 hidden h-6 w-72 -translate-x-1/2 items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--glass-strong)] px-3 text-[12px] text-[var(--fg-dim)] hover:border-[var(--accent)] md:flex"
      >
        <span>搜索命令、文件…</span>
        <kbd className="rounded border border-[var(--border)] px-1 text-[10px]">Ctrl K</kbd>
      </button>

      <div className="title-no-drag flex items-center">
        {(
          [
            { a: 'minimize', d: 'M4 12h16' },
            { a: 'maximize', d: maximized ? 'M6 6h12v12H6z M4 4h16v16H4z' : 'M5 5h14v14H5z' },
            { a: 'close', d: 'M6 6l12 12M18 6L6 18' },
          ] as const
        ).map(({ a, d }) => (
          <button
            key={a}
            onClick={() => void act(a)}
            aria-label={a}
            className={`transition-nova flex h-8 w-11 items-center justify-center rounded-lg text-[var(--fg-dim)] hover:bg-[var(--hover)] ${
              a === 'close' ? 'hover:bg-[var(--danger)] hover:text-white' : ''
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
