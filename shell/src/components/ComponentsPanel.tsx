import { useEffect, useState } from 'react';
import { COMPONENTS, type NovaComponent, type CompState } from '../installer';
import type { SidebarView } from './ActivityBar';

interface Props {
  onNavigate: (v: SidebarView) => void;
}

const BADGE: Record<CompState['status'], { text: string; cls: string }> = {
  ok: { text: '已安装', cls: 'text-[var(--ok)] border-[var(--ok)]' },
  unconfigured: { text: '未配置', cls: 'text-[#d29922] border-[#d29922]' },
  missing: { text: '未安装', cls: 'text-[var(--fg-dim)] border-[var(--border)]' },
};

function Row({ comp, onNavigate }: { comp: NovaComponent; onNavigate: (v: SidebarView) => void }) {
  const [state, setState] = useState<CompState | null>(null);
  useEffect(() => {
    let alive = true;
    void comp.probe().then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, [comp]);

  const badge = state ? BADGE[state.status] : null;
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--glass)] px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="text-[12px] font-semibold text-[var(--fg)]">{comp.name}</span>
        {comp.required && (
          <span className="rounded border border-[var(--accent)] px-1 text-[9.5px] text-[var(--accent)]">必装</span>
        )}
        <span className="ml-auto text-[10.5px] text-[var(--fg-dim)]">{comp.sizeLabel}</span>
        {badge && (
          <span className={`rounded-full border px-1.5 py-px text-[9.5px] ${badge.cls}`}>{badge.text}</span>
        )}
      </div>
      <div className="mt-1 text-[11px] leading-4 text-[var(--fg-dim)]">{comp.desc}</div>
      <div className="mt-1.5 flex items-center gap-2">
        <span className="text-[10.5px] text-[var(--fg-dim)]">{state?.detail ?? '探测中…'}</span>
        {comp.actionLabel && comp.actionView && state?.status !== 'ok' && (
          <button
            onClick={() => onNavigate(comp.actionView as SidebarView)}
            className="transition-nova ml-auto rounded-md border border-[var(--border)] px-2 py-0.5 text-[10.5px] text-[var(--fg)] hover:border-[var(--accent)]"
          >
            {comp.actionLabel} →
          </button>
        )}
        {comp.actionLabel && comp.actionView && state?.status === 'ok' && comp.id !== 'core' && (
          <button
            onClick={() => onNavigate(comp.actionView as SidebarView)}
            className="transition-nova ml-auto rounded-md px-2 py-0.5 text-[10.5px] text-[var(--fg-dim)] hover:text-[var(--fg)]"
          >
            {comp.actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * 组件中心（T16）——模块化安装器的应用内管理界面。
 * 默认最小安装：仅核心必装，其余组件按需探测/配置。
 */
export function ComponentsPanel({ onNavigate }: Props) {
  const categories = [...new Set(COMPONENTS.map((c) => c.category))];
  const installed = COMPONENTS.filter((c) => c.required).length; // 核心必装；其余探测后动态统计

  return (
    <div className="space-y-4 px-3 pb-4 text-[12px]">
      <div className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-[11px] leading-5">
        <b className="text-[var(--fg)]">默认最小安装</b>：仅 Nova Core 必装（~10MB），
        语言包 / 工具链 / AI / 集成均按需启用——下方为组件状态与入口。
      </div>

      {categories.map((cat) => (
        <div key={cat} className="space-y-2">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--fg-dim)]">{cat}</div>
          {COMPONENTS.filter((c) => c.category === cat).map((c) => (
            <Row key={c.id} comp={c} onNavigate={onNavigate} />
          ))}
        </div>
      ))}

      <div className="text-[10.5px] leading-4 text-[var(--fg-dim)]">
        已装核心 {installed} 项。Windows 安装包的组件勾选页（NSIS）随 T17 打包提供。
      </div>
    </div>
  );
}
