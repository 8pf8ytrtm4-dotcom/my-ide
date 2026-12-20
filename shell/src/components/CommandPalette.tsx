import { useEffect, useMemo, useRef, useState } from 'react';
import type { Command } from '../commands';

interface Props {
  open: boolean;
  commands: Command[];
  onClose: () => void;
}

/** 命令面板（Ctrl+K）：模糊过滤 + 键盘导航 */
export default function CommandPalette({ open, commands, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) =>
      `${c.category} ${c.title} ${c.id}`.toLowerCase().includes(q),
    );
  }, [query, commands]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setIndex(0);
      // 等待入场动画帧后再聚焦，避免输入被吞
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (index >= filtered.length) setIndex(0);
  }, [filtered, index]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${index}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  if (!open) return null;

  const execute = async (cmd: Command) => {
    onClose();
    await cmd.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-[14vh]"
      onClick={onClose}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div
        className="palette-in glass-strong w-[620px] max-w-[92vw] overflow-hidden rounded-xl border shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="命令面板"
      >
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, filtered.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter' && filtered[index]) {
              e.preventDefault();
              void execute(filtered[index]);
            }
          }}
          placeholder="输入命令名称…（↑↓ 选择，Enter 执行，Esc 关闭）"
          className="w-full bg-transparent px-4 py-3 text-[14px] text-[var(--fg)] outline-none placeholder:text-[var(--fg-dim)]"
        />
        <div ref={listRef} className="max-h-[46vh] overflow-y-auto border-t border-[var(--border)] py-1">
          {filtered.length === 0 && (
            <div className="px-4 py-3 text-[12px] text-[var(--fg-dim)]">无匹配命令</div>
          )}
          {filtered.map((cmd, i) => (
            <button
              key={cmd.id}
              data-idx={i}
              onMouseEnter={() => setIndex(i)}
              onClick={() => void execute(cmd)}
              className={`transition-nova flex w-full items-center justify-between px-4 py-2 text-left text-[13px] ${
                i === index ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--hover)]'
              }`}
            >
              <span className="flex items-center gap-2">
                <span className="rounded border border-[var(--border)] px-1 text-[10px] text-[var(--fg-dim)]">
                  {cmd.category}
                </span>
                {cmd.title}
              </span>
              {cmd.keybinding && (
                <kbd className="rounded border border-[var(--border)] px-1.5 text-[10px] text-[var(--fg-dim)]">
                  {cmd.keybinding}
                </kbd>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
