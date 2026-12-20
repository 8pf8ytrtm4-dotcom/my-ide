/** 编辑区占位：T3 接入 Monaco + Tab/分屏 + 文件树后替换 */
export default function EditorPlaceholder() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 text-[var(--fg-dim)]">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--glass-strong)] text-3xl font-bold text-[var(--accent)] shadow-lg">
        N
      </div>
      <div className="text-center">
        <div className="mb-1 text-[15px] font-semibold text-[var(--fg)]">欢迎使用 Nova IDE</div>
        <div className="text-[12px] leading-6">
          按 <kbd className="rounded border border-[var(--border)] px-1.5">Ctrl K</kbd> 打开命令面板 ·
          按 <kbd className="rounded border border-[var(--border)] px-1.5">Ctrl B</kbd> 切换侧栏
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
        {[
          ['T3', '编辑器 / 文件树'],
          ['T4', '插件宿主'],
          ['T7', '内置终端'],
          ['T8', 'AI 网关'],
        ].map(([tag, label]) => (
          <span
            key={tag}
            className="rounded-lg border border-[var(--border)] bg-[var(--glass)] px-3 py-1.5"
          >
            <b className="text-[var(--accent)]">{tag}</b> · {label}
          </span>
        ))}
      </div>
    </div>
  );
}
