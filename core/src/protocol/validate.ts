/**
 * 插件清单 v1 校验器（零依赖，核心不引入重型校验库）
 * 返回全部错误而非首个，便于插件作者一次修完。
 */
import type { NovaManifest, NovaPermission } from './types.js';
import { NOVA_PROTOCOL_VERSION } from './types.js';

const VALID_PERMISSIONS: readonly NovaPermission[] = [
  'fs:read', 'fs:write', 'network', 'process', 'terminal',
  'lsp', 'dap', 'git', 'ai', 'ui',
];

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const PLUGIN_ID_RE = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/i;

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateManifest(raw: unknown): ValidationResult {
  const errors: string[] = [];
  if (typeof raw !== 'object' || raw === null) {
    return { valid: false, errors: ['清单必须是 JSON 对象'] };
  }
  const m = raw as Record<string, unknown>;

  if (m.protocol !== NOVA_PROTOCOL_VERSION) {
    errors.push(`protocol 必须为 ${NOVA_PROTOCOL_VERSION}（当前: ${String(m.protocol)}）`);
  }
  if (typeof m.id !== 'string' || !PLUGIN_ID_RE.test(m.id)) {
    errors.push('id 缺失或格式非法（建议反向域名，如 nova.languages.cpp）');
  }
  if (typeof m.name !== 'string' || m.name.length === 0) {
    errors.push('name 缺失');
  }
  if (typeof m.version !== 'string' || !SEMVER_RE.test(m.version)) {
    errors.push('version 必须是合法 semver（如 1.0.0）');
  }
  if (typeof m.engines !== 'object' || m.engines === null || typeof (m.engines as { nova?: unknown }).nova !== 'string') {
    errors.push('engines.nova 缺失（如 ">=0.1.0"）');
  }
  if (m.main !== undefined && typeof m.main !== 'string') {
    errors.push('main 必须是字符串路径');
  }
  if (m.permissions !== undefined) {
    if (!Array.isArray(m.permissions)) {
      errors.push('permissions 必须是数组');
    } else {
      for (const p of m.permissions) {
        if (!VALID_PERMISSIONS.includes(p as NovaPermission)) {
          errors.push(`未知权限: ${String(p)}（合法值: ${VALID_PERMISSIONS.join(', ')}）`);
        }
      }
    }
  }
  if (m.activationEvents !== undefined && !Array.isArray(m.activationEvents)) {
    errors.push('activationEvents 必须是数组');
  }
  if (m.contributes !== undefined) {
    if (typeof m.contributes !== 'object' || m.contributes === null) {
      errors.push('contributes 必须是对象');
    } else {
      const c = m.contributes as Record<string, unknown>;
      for (const key of ['commands', 'keybindings', 'languages', 'themes', 'settings', 'views', 'debuggers']) {
        if (c[key] !== undefined && !Array.isArray(c[key])) {
          errors.push(`contributes.${key} 必须是数组`);
        }
      }
      if (Array.isArray(c.debuggers)) {
        for (const d of c.debuggers) {
          const g = d as { type?: unknown; label?: unknown; command?: unknown; extensions?: unknown };
          if (typeof g.type !== 'string' || !g.type) errors.push('contributes.debuggers[].type 缺失');
          if (typeof g.label !== 'string') errors.push('contributes.debuggers[].label 缺失');
          if (typeof g.command !== 'string') errors.push('contributes.debuggers[].command 缺失');
          if (!Array.isArray(g.extensions) || !g.extensions.every((e) => typeof e === 'string' && e.startsWith('.'))) {
            errors.push(`调试器 ${String(g.type)} 的 extensions 必须是以 . 开头的非空数组`);
          }
        }
      }
      if (Array.isArray(c.commands)) {
        for (const cmd of c.commands) {
          const id = (cmd as { id?: unknown }).id;
          if (typeof id !== 'string' || id.length === 0) {
            errors.push('contributes.commands[].id 缺失');
          }
        }
      }
      if (Array.isArray(c.languages)) {
        for (const lang of c.languages) {
          const l = lang as { id?: unknown; extensions?: unknown };
          if (typeof l.id !== 'string') errors.push('contributes.languages[].id 缺失');
          if (!Array.isArray(l.extensions) || l.extensions.length === 0) {
            errors.push(`语言 ${String(l.id)} 缺少 extensions`);
          }
        }
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

/** 供宿主在加载前做类型收窄 */
export function assertManifest(raw: unknown): NovaManifest {
  const r = validateManifest(raw);
  if (!r.valid) {
    throw new Error(`插件清单校验失败:\n  - ${r.errors.join('\n  - ')}`);
  }
  return raw as NovaManifest;
}
