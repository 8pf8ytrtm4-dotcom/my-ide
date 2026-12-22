import { useCallback, useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { term } from '../ipc/term';
import { useSettings } from '../settings/store';

interface SessionInfo {
  id: number;
  label: string;
  shell: string;
}

interface Instance {
  term: Terminal;
  fit: FitAddon;
  unsubData: () => void;
  unsubEof: () => void;
}

interface Props {
  cwd?: string;
  onClose: () => void;
  /** 外部投递的命令（依赖面板“拉取”→ 打开终端执行），消费后置空 */
  pendingCmd?: string | null;
  onPendingConsumed?: () => void;
}

const SHELLS = [
  { value: 'cmd', label: 'CMD' },
  { value: 'powershell', label: 'PowerShell' },
  { value: 'pwsh', label: 'PowerShell 7' },
  { value: 'bash', label: 'Bash' },
];

const TERM_THEME = {
  background: '#0d1117',
  foreground: '#c9d1d9',
  cursor: '#c9d1d9',
  cursorAccent: '#0d1117',
  selectionBackground: '#264f78',
};

/** 内置终端面板：多会话 Tab + 左右分屏（T7） */
export default function TerminalPanel({ cwd, onClose, pendingCmd, onPendingConsumed }: Props) {
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  /** 可见分屏槽位（1 个 = 单终端，2 个 = 左右分屏），值为会话 id */
  const [slots, setSlots] = useState<(number | null)[]>([null]);
  const [focusSlot, setFocusSlot] = useState(0);
  const [shell, setShell] = useState('cmd');
  const [error, setError] = useState<string | null>(null);
  const [settings] = useSettings();

  // 设置中心的默认 Shell（T15）→ 用户在面板手动切换不写回，仅初始化/设置变更时应用
  useEffect(() => {
    const map: Record<string, string> = { CMD: 'cmd', PowerShell: 'powershell', Bash: 'bash' };
    setShell(map[settings.defaultShell] ?? 'cmd');
  }, [settings.defaultShell]);

  const insts = useRef(new Map<number, Instance>());
  const slotEls = useRef<(HTMLDivElement | null)[]>([null, null]);
  const counter = useRef(0);
  const cwdRef = useRef(cwd);
  cwdRef.current = cwd;

  /** fit 指定槽位并同步 PTY 尺寸 */
  const fitSlot = useCallback((si: number) => {
    const sid = slots[si];
    if (sid == null) return;
    const inst = insts.current.get(sid);
    if (!inst) return;
    try {
      inst.fit.fit();
      const { cols, rows } = inst.term;
      void term.resize(sid, cols, rows).catch(() => {});
    } catch {
      /* 容器尚未布局完成 */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots]);

  /** 创建新终端会话（默认自动建一个） */
  const createSession = useCallback(async (shellName: string): Promise<number> => {
    const id = await term.start(shellName, cwdRef.current);
    const t = new Terminal({
      fontSize: 13,
      fontFamily: 'Consolas, "Cascadia Mono", "Courier New", monospace',
      cursorBlink: true,
      scrollback: 5000,
      theme: TERM_THEME,
    });
    const fit = new FitAddon();
    t.loadAddon(fit);
    t.onData((d) => void term.write(id, d).catch(() => {}));
    const unsubData = term.onData(id, (bytes) => t.write(bytes));
    const unsubEof = term.onEof(id, () => t.write('\r\n\x1b[90m[进程已退出]\x1b[0m\r\n'));
    insts.current.set(id, { term: t, fit, unsubData, unsubEof });
    counter.current += 1;
    const label = `${SHELLS.find((s) => s.value === shellName)?.label ?? shellName} ${counter.current}`;
    setSessions((prev) => [...prev, { id, label, shell: shellName }]);
    return id;
  }, []);

  /** 打开面板自动创建第一个会话（处理 StrictMode 双挂载/面板关闭竞态） */
  useEffect(() => {
    let disposed = false;
    void (async () => {
      try {
        const id = await createSession('cmd');
        if (disposed) {
          // 挂载已被撤销（StrictMode 双跑或面板已关）：立即回收
          const inst = insts.current.get(id);
          if (inst) {
            inst.unsubData();
            inst.unsubEof();
            inst.term.dispose();
          }
          insts.current.delete(id);
          setSessions((prev) => prev.filter((s) => s.id !== id));
          void term.kill(id).catch(() => {});
        } else {
          setSlots([id]);
        }
      } catch (e) {
        if (!disposed) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      disposed = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 外部命令投递（依赖拉取）：等自动会话就绪后单次写入，避免与建会话竞态 */
  const consumedCmdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pendingCmd) {
      consumedCmdRef.current = null;
      return;
    }
    if (consumedCmdRef.current === pendingCmd) return;
    const sid = slots[0] ?? slots[1] ?? sessions[0]?.id ?? null;
    if (sid == null) return; // 等自动创建的会话就位
    consumedCmdRef.current = pendingCmd;
    void (async () => {
      try {
        // ConPTY 回车是 \r（\n 只是换行不触发执行）
        await term.write(sid, `${pendingCmd}\r`);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        onPendingConsumed?.();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCmd, slots, sessions]);

  /** 会话挂载/换槽：把 xterm DOM 挪到对应槽位并 fit */
  useEffect(() => {
    slots.forEach((sid, si) => {
      const el = slotEls.current[si];
      if (!el || sid == null) return;
      const inst = insts.current.get(sid);
      if (!inst) return;
      if (!inst.term.element) inst.term.open(el);
      else if (inst.term.element.parentElement !== el) el.appendChild(inst.term.element);
      fitSlot(si);
    });
    const focused = slots[focusSlot];
    if (focused != null) insts.current.get(focused)?.term.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, sessions]);

  /** 窗口/面板尺寸变化 → 重 fit */
  useEffect(() => {
    const body = slotEls.current[0]?.parentElement;
    if (!body) return;
    const ro = new ResizeObserver(() => {
      slots.forEach((_, si) => fitSlot(si));
    });
    ro.observe(body);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots]);

  /** 面板卸载：关掉所有会话（含后端 PTY 进程） */
  useEffect(() => {
    const map = insts.current;
    return () => {
      for (const [id, inst] of map) {
        inst.unsubData();
        inst.unsubEof();
        inst.term.dispose();
        void term.kill(id).catch(() => {});
      }
      map.clear();
    };
  }, []);

  /** Tab 点击 → 分配给焦点槽（若在另一槽则互换） */
  const assignToSlot = useCallback((id: number) => {
    setSlots((prev) => {
      const next = [...prev];
      const otherIdx = next.indexOf(id);
      const cur = next[focusSlot];
      next[focusSlot] = id;
      if (otherIdx >= 0 && otherIdx !== focusSlot) next[otherIdx] = cur;
      return next;
    });
  }, [focusSlot]);

  const addSession = useCallback(async () => {
    try {
      const id = await createSession(shell);
      setSlots((prev) => {
        const next = [...prev];
        next[focusSlot] = id;
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [shell, focusSlot, createSession]);

  const toggleSplit = useCallback(async () => {
    if (slots.length === 1) {
      try {
        const id = await createSession(shell);
        setSlots((prev) => [prev[0], id]);
        setFocusSlot(1);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    } else {
      const gone = slots[1];
      setSlots([slots[0]]);
      setFocusSlot(0);
      if (gone != null) {
        const inst = insts.current.get(gone);
        if (inst) {
          inst.unsubData();
          inst.unsubEof();
          inst.term.dispose();
        }
        insts.current.delete(gone);
        setSessions((prev) => prev.filter((s) => s.id !== gone));
        void term.kill(gone).catch(() => {});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, shell, createSession]);

  const closeSession = useCallback(
    (id: number) => {
      const inst = insts.current.get(id);
      if (inst) {
        inst.unsubData();
        inst.unsubEof();
        inst.term.dispose();
      }
      insts.current.delete(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      void term.kill(id).catch(() => {});
      setSlots((prev) => {
        const idx = prev.indexOf(id);
        if (idx < 0) return prev;
        if (prev.length === 1) return [null];
        // 关掉左槽时把右槽挪过来
        return idx === 0 ? [prev[1]] : [prev[0]];
      });
      setFocusSlot(0);
    },
    [],
  );

  const btn =
    'transition-nova rounded-md border border-[var(--border)] px-2 py-0.5 text-[12px] hover:border-[var(--accent)] hover:text-[var(--fg)]';

  return (
    <div className="glass flex h-56 shrink-0 flex-col border-t">
      {/* 工具条 */}
      <div className="flex h-8 shrink-0 items-center gap-2 border-b border-[var(--border)] px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-dim)]">终端</span>
        {/* 会话 Tab */}
        <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
          {sessions.map((s) => (
            <button
              key={s.id}
              onClick={() => assignToSlot(s.id)}
              className={`transition-nova flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] ${
                slots.includes(s.id)
                  ? 'border border-[var(--accent)] text-[var(--fg)]'
                  : 'border border-transparent text-[var(--fg-dim)] hover:bg-[var(--hover)]'
              }`}
              title={`会话 #${s.id}`}
            >
              {s.label}
              <span
                role="button"
                aria-label="关闭会话"
                onClick={(e) => {
                  e.stopPropagation();
                  closeSession(s.id);
                }}
                className="rounded px-0.5 hover:bg-[var(--hover)]"
              >
                ✕
              </span>
            </button>
          ))}
        </div>
        <select
          value={shell}
          onChange={(e) => setShell(e.target.value)}
          className="rounded-md border border-[var(--border)] bg-transparent px-1 py-0.5 text-[11px] text-[var(--fg-dim)]"
          title="选择要新建的 Shell"
        >
          {SHELLS.map((s) => (
            <option key={s.value} value={s.value} className="bg-[#0d1117] text-[var(--fg)]">
              {s.label}
            </option>
          ))}
        </select>
        <button className={btn} onClick={() => void addSession()} title="新建终端">
          ＋
        </button>
        <button className={btn} onClick={() => void toggleSplit()} title={slots.length === 1 ? '左右分屏' : '关闭分屏'}>
          ◫ 分屏
        </button>
        <span className="ml-1 truncate text-[11px] text-[var(--fg-dim)]">
          {error ? <span className="text-[#f85149]">{error}</span> : `${sessions.length} 个会话`}
        </span>
        <button
          onClick={onClose}
          className="transition-nova ml-auto rounded-md px-2 py-0.5 text-[var(--fg-dim)] hover:bg-[var(--hover)]"
          title="隐藏面板"
        >
          ✕
        </button>
      </div>

      {/* 分屏体 */}
      <div className="flex min-h-0 flex-1">
        <SlotBox
          active={focusSlot === 0}
          onFocus={() => setFocusSlot(0)}
          setRef={(el) => (slotEls.current[0] = el)}
        />
        {slots.length > 1 && <div className="w-px shrink-0 bg-[var(--border)]" />}
        {slots.length > 1 && (
          <SlotBox
            active={focusSlot === 1}
            onFocus={() => setFocusSlot(1)}
            setRef={(el) => (slotEls.current[1] = el)}
          />
        )}
      </div>
    </div>
  );
}

function SlotBox({
  active,
  onFocus,
  setRef,
}: {
  active: boolean;
  onFocus: () => void;
  setRef: (el: HTMLDivElement | null) => void;
}) {
  return (
    <div
      ref={setRef}
      onMouseDown={onFocus}
      className={`min-w-0 flex-1 overflow-hidden bg-[#0d1117] p-1 ${active ? 'ring-1 ring-inset ring-[var(--accent)]' : ''}`}
    />
  );
}
