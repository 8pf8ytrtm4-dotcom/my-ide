/**
 * 快捷键匹配（T15）：combo 字符串 ↔ KeyboardEvent。
 * 格式：'Ctrl+Alt+Shift+K'（顺序规范化 Ctrl→Alt→Shift→键）。
 * chord（'Ctrl+K Ctrl+T' 多段序列）暂不支持——App 分发时跳过，记 TODO。
 */

/** 事件 → 规范化 combo（如 'Ctrl+Shift+P'）；无修饰键返回单键名 */
export function comboOf(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  let key = e.key;
  if (key === ' ') key = 'Space';
  else if (key.length === 1) key = key.toUpperCase();
  parts.push(key);
  return parts.join('+');
}

/** 事件是否命中 combo（Ctrl 视为含 Meta，macOS 兼容） */
export function matchCombo(e: KeyboardEvent, combo: string): boolean {
  if (!combo || combo.includes(' ')) return false; // chord 不参与单事件匹配
  const want = normalize(combo);
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return (
    want.ctrl === ctrl &&
    want.alt === e.altKey &&
    want.shift === e.shiftKey &&
    want.key === key
  );
}

function normalize(combo: string): { ctrl: boolean; alt: boolean; shift: boolean; key: string } {
  const segs = combo.split('+').map((x) => x.trim());
  const r = { ctrl: false, alt: false, shift: false, key: '' };
  for (const s of segs) {
    const l = s.toLowerCase();
    if (l === 'ctrl' || l === 'cmd' || l === 'meta') r.ctrl = true;
    else if (l === 'alt' || l === 'option') r.alt = true;
    else if (l === 'shift') r.shift = true;
    else r.key = s.length === 1 ? s.toUpperCase() : s;
  }
  return r;
}

/** 录制输入框用：显示友好名 */
export function prettyCombo(combo: string): string {
  return combo
    .split('+')
    .map((s) => ({ Ctrl: 'Ctrl', Alt: 'Alt', Shift: 'Shift' }[s] ?? s))
    .join(' + ');
}
