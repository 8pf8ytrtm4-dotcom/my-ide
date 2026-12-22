/**
 * 设置中心（T15）：GUI 分类编辑 + 快捷键录制 + 原始 JSON 视图。
 * 所有改动即时持久化（settings.json），GUI 与 JSON 共用 store 单一数据源。
 */
import { useEffect, useRef, useState } from 'react';
import { useSettings, resetSettings, applySettingsJson, DEFAULT_SETTINGS } from '../settings/store';
import { prettyCombo, comboOf } from '../keymap';
import { THEMES } from '../theme';

interface CommandRef {
  id: string;
  title: string;
  keybinding?: string;
}

interface Props {
  commands: CommandRef[];
}

const ROW = 'flex items-center gap-2 py-1.5';
const LABEL = 'w-28 shrink-0 text-[11.5px] text-cb-textMuted';
const INPUT = 'h-7 px-2 rounded-md border border-cb-border bg-cb-bg text-[11.5px] text-cb-text font-mono focus:outline-none focus:border-cb-border2';
const BTN = 'h-7 px-2.5 rounded-md text-[11px] bg-cb-border/60 hover:bg-cb-border transition-colors text-cb-textMuted hover:text-cb-text';

type Tab = 'gui' | 'json' | 'keys';

export function SettingsPanel({ commands }: Props) {
  const [s, update] = useSettings();
  const [tab, setTab] = useState<Tab>('gui');
  const [json, setJson] = useState('');
  const [jsonErr, setJsonErr] = useState('');
  const [recording, setRecording] = useState<string | null>(null); // 正在录制的 commandId
  const [msg, setMsg] = useState('');
  const recRef = useRef<string | null>(null);

  // 切到 JSON 视图时同步当前设置
  useEffect(() => {
    if (tab === 'json') {
      setJson(JSON.stringify(s, null, 2));
      setJsonErr('');
    }
  }, [tab, s]);

  // 快捷键录制：捕获下一个按键组合
  useEffect(() => {
    if (!recording) return;
    recRef.current = recording;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecording(null);
        return;
      }
      if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
      const combo = comboOf(e);
      void update({
        keybindings: { ...s.keybindings, [recRef.current!]: combo },
      }).then(() => setRecording(null));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, s.keybindings, update]);

  const flash = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 2000);
  };

  const effective = (c: CommandRef) => s.keybindings[c.id] ?? c.keybinding ?? '';

  return (
    <div className="p-3 space-y-3 overflow-y-auto h-full">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-cb-text tracking-wider uppercase">设置</h3>
        {msg && <span className="text-[10.5px] text-emerald-400">{msg}</span>}
      </div>

      {/* 视图切换 */}
      <div className="flex gap-1">
        {(['gui', 'keys', 'json'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-2.5 h-6 rounded-md text-[11px] transition-colors ${
              tab === t ? 'bg-cb-text text-cb-bg' : 'bg-cb-border/50 text-cb-textMuted hover:text-cb-text'
            }`}
          >
            {t === 'gui' ? '常规' : t === 'keys' ? '快捷键' : 'JSON'}
          </button>
        ))}
      </div>

      {tab === 'gui' && (
        <div className="space-y-1">
          <div className={ROW}>
            <span className={LABEL}>主题</span>
            <div className="flex gap-1.5">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => void update({ theme: t.id })}
                  className={`h-7 px-2.5 rounded-md text-[11px] border transition-colors ${
                    s.theme === t.id
                      ? 'border-cb-blue bg-cb-blue/15 text-cb-text'
                      : 'border-cb-border text-cb-textMuted hover:text-cb-text'
                  }`}
                >{t.label}</button>
              ))}
            </div>
          </div>
          <div className={ROW}>
            <span className={LABEL}>编辑器字号</span>
            <input
              type="number" min={9} max={32} step={0.5}
              value={s.fontSize}
              onChange={(e) => void update({ fontSize: Number(e.target.value) || DEFAULT_SETTINGS.fontSize })}
              className={INPUT + ' w-20'}
              data-testid="set-fontsize"
            />
            <span className="text-[10.5px] text-cb-textMuted">px</span>
          </div>
          <div className={ROW}>
            <span className={LABEL}>字体</span>
            <input
              value={s.fontFamily}
              onChange={(e) => void update({ fontFamily: e.target.value })}
              className={INPUT + ' flex-1 min-w-0'}
            />
          </div>
          <div className={ROW}>
            <span className={LABEL}>Tab 宽度</span>
            {[2, 4, 8].map((n) => (
              <button
                key={n}
                onClick={() => void update({ tabSize: n })}
                className={`h-7 w-9 rounded-md text-[11px] border transition-colors ${
                  s.tabSize === n ? 'border-cb-blue bg-cb-blue/15 text-cb-text' : 'border-cb-border text-cb-textMuted'
                }`}
              >{n}</button>
            ))}
          </div>
          <div className={ROW}>
            <span className={LABEL}>默认 Shell</span>
            <select
              value={s.defaultShell}
              onChange={(e) => void update({ defaultShell: e.target.value as 'CMD' | 'PowerShell' | 'Bash' })}
              className={INPUT}
              data-testid="set-shell"
            >
              <option value="CMD">CMD</option>
              <option value="PowerShell">PowerShell</option>
              <option value="Bash">Bash</option>
            </select>
          </div>
          <div className={ROW}>
            <span className={LABEL}>AI 行内补全</span>
            <button
              onClick={() => void update({ aiInline: !s.aiInline })}
              className={`h-7 px-3 rounded-md text-[11px] border transition-colors ${
                s.aiInline ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-400' : 'border-cb-border text-cb-textMuted'
              }`}
              data-testid="set-inline"
            >{s.aiInline ? '开' : '关'}</button>
          </div>
          <div className="pt-2">
            <button
              onClick={() => void resetSettings().then(() => flash('已重置为默认'))}
              className={BTN}
            >恢复默认设置</button>
          </div>
        </div>
      )}

      {tab === 'keys' && (
        <div className="space-y-0.5">
          <p className="text-[10.5px] text-cb-textMuted">
            点击"录制"后按下新组合键（Esc 取消）；多段序列（chord）暂不支持。
          </p>
          {commands.map((c) => {
            const combo = effective(c);
            return (
              <div key={c.id} className="flex items-center gap-2 py-1">
                <span className="flex-1 text-[11.5px] text-cb-text truncate" title={c.title}>{c.title}</span>
                <span className="font-mono text-[10.5px] text-cb-textMuted w-24 text-right">
                  {combo ? prettyCombo(combo) : '—'}
                </span>
                <button
                  onClick={() => setRecording(c.id)}
                  className={`${BTN} ${recording === c.id ? 'text-cb-blue' : ''}`}
                  data-testid={`rec-${c.id}`}
                >{recording === c.id ? '按下…' : '录制'}</button>
                {s.keybindings[c.id] !== undefined && (
                  <button
                    onClick={() => {
                      const kb = { ...s.keybindings };
                      delete kb[c.id];
                      void update({ keybindings: kb });
                    }}
                    className={BTN}
                  >还原</button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'json' && (
        <div className="space-y-2">
          <p className="text-[10.5px] text-cb-textMuted">直接编辑原始 JSON（与 GUI 同一数据源，应用即持久化）。</p>
          <textarea
            value={json}
            onChange={(e) => setJson(e.target.value)}
            spellCheck={false}
            className="w-full h-72 rounded-md border border-cb-border bg-cb-bg p-2 font-mono text-[11.5px] text-cb-text focus:outline-none focus:border-cb-border2 resize-none"
            data-testid="settings-json"
          />
          {jsonErr && <p className="text-[11px] text-red-400">{jsonErr}</p>}
          <div className="flex gap-1.5">
            <button
              onClick={() => {
                void applySettingsJson(json)
                  .then(() => flash('已应用'))
                  .catch((e) => setJsonErr(String((e as Error).message ?? e)));
              }}
              className={BTN}
              data-testid="json-apply"
            >应用</button>
            <button onClick={() => setJson(JSON.stringify(s, null, 2))} className={BTN}>还原</button>
          </div>
        </div>
      )}
    </div>
  );
}
