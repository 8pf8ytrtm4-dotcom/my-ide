/**
 * 极简 semver range 满足检查（只支持插件 engines 常用形态，避免引依赖）
 * 支持: * | 1.2.3 | >=1.2.3 | >1.2.3 | <=1.2.3 | <1.2.3 | ^1.2.3 | ~1.2.3
 */
type Op = '>=' | '>' | '<=' | '<' | '=' | '^' | '~' | '*';

function parse(v: string): [number, number, number] {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v.trim());
  if (!m) throw new Error(`非法版本: ${v}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

const cmp = (a: [number, number, number], b: [number, number, number]) =>
  a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

export function satisfies(version: string, range: string): boolean {
  const r = range.trim();
  if (r === '*' || r === '') return true;

  const m = /^(>=|>|<=|<|=|\^|~)?\s*(\d+\.\d+\.\d+.*)$/.exec(r);
  if (!m) return false;
  const op = (m[1] ?? '=') as Op;
  const v = parse(version);
  const t = parse(m[2]);

  switch (op) {
    case '*':
      return true;
    case '=':
      return cmp(v, t) === 0;
    case '>=':
      return cmp(v, t) >= 0;
    case '>':
      return cmp(v, t) > 0;
    case '<=':
      return cmp(v, t) <= 0;
    case '<':
      return cmp(v, t) < 0;
    case '^': // 兼容版本：主版本相同且 >= 目标
      return v[0] === t[0] && cmp(v, t) >= 0;
    case '~': // 约等于：主.次相同且 >= 目标
      return v[0] === t[0] && v[1] === t[1] && cmp(v, t) >= 0;
    default:
      return false;
  }
}
