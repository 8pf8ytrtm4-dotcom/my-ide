import type { DebugState } from '../debug/useDebugger';

interface Props {
  state: DebugState;
  onContinue: () => void;
  onNext: () => void;
  onStepIn: () => void;
  onStop: () => void;
  onClose: () => void;
  onStackClick: (line: number) => void;
}

const STATUS_TEXT: Record<string, string> = {
  idle: '空闲',
  launching: '启动中…',
  running: '运行中',
  stopped: '已暂停',
};

/** 调试面板：工具条 + 输出 / 调用栈 / 变量 三栏 */
export default function DebugPanel({ state, onContinue, onNext, onStepIn, onStop, onClose, onStackClick }: Props) {
  const active = state.status !== 'idle';
  const btn =
    'transition-nova rounded-md border border-[var(--border)] px-2 py-0.5 text-[12px] hover:border-[var(--accent)] hover:text-[var(--fg)] disabled:opacity-40';

  return (
    <div className="glass flex h-44 shrink-0 flex-col border-t">
      {/* 工具条 */}
      <div className="flex h-8 shrink-0 items-center gap-2 border-b border-[var(--border)] px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-dim)]">调试</span>
        <button className={btn} disabled={!active} onClick={onContinue} title="继续 F5">▶ 继续</button>
        <button className={btn} disabled={state.status !== 'stopped'} onClick={onNext} title="单步跳过 F10">⏭ 单步</button>
        <button className={btn} disabled={state.status !== 'stopped'} onClick={onStepIn} title="单步进入 F11">⬇ 进入</button>
        <button className={btn} disabled={!active} onClick={onStop} title="停止 Shift+F5">⏹ 停止</button>
        <span className="ml-2 text-[11px] text-[var(--fg-dim)]">
          {STATUS_TEXT[state.status]}
          {state.reason ? ` · ${state.reason}` : ''}
          {state.program ? ` · ${state.program.split(/[\\/]/).pop()}` : ''}
        </span>
        <button onClick={onClose} className="transition-nova ml-auto rounded-md px-2 py-0.5 text-[var(--fg-dim)] hover:bg-[var(--hover)]" title="隐藏面板">
          ✕
        </button>
      </div>

      {/* 三栏 */}
      <div className="grid min-h-0 flex-1 grid-cols-3 divide-x divide-[var(--border)] text-[12px]">
        <div className="overflow-y-auto px-3 py-1.5">
          <div className="mb-1 text-[11px] text-[var(--fg-dim)]">输出</div>
          {state.output.length === 0 && <div className="text-[var(--fg-dim)]">（无）</div>}
          {state.output.map((l, i) => (
            <div key={i} className="whitespace-pre-wrap break-all text-[var(--fg)]">{l}</div>
          ))}
        </div>
        <div className="overflow-y-auto px-3 py-1.5">
          <div className="mb-1 text-[11px] text-[var(--fg-dim)]">调用栈</div>
          {state.stack.length === 0 && <div className="text-[var(--fg-dim)]">（无）</div>}
          {state.stack.map((f) => (
            <button
              key={f.id}
              onClick={() => onStackClick(f.line)}
              className="transition-nova block w-full rounded-md px-1 py-0.5 text-left hover:bg-[var(--hover)]"
            >
              {f.name} <span className="text-[var(--fg-dim)]">:{f.line}</span>
            </button>
          ))}
        </div>
        <div className="overflow-y-auto px-3 py-1.5">
          <div className="mb-1 text-[11px] text-[var(--fg-dim)]">变量</div>
          {state.variables.length === 0 && <div className="text-[var(--fg-dim)]">（无）</div>}
          {state.variables.map((v) => (
            <div key={v.name} className="flex gap-2">
              <span className="text-[var(--accent)]">{v.name}</span>
              <span className="truncate text-[var(--fg)]">{v.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
