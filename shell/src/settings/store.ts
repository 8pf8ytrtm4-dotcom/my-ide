/**
 * 设置中心（T15）：单一数据源 settings.json（%APPDATA%/NovaIDE/settings.json，
 * 浏览器降级 localStorage），GUI 与 JSON 双视图共用同一读写。
 * keybindings: commandId → combo（覆盖命令表默认 keybinding）。
 */
import { useCallback, useEffect, useState } from 'react';
import { isTauri } from '../fs';
import type { ThemeId } from '../theme';

export interface Settings {
  theme: ThemeId;
  /** Monaco 编辑器字号 */
  fontSize: number;
  fontFamily: string;
  /** Tab 宽度（编辑器模型 + 新建模型） */
  tabSize: number;
  /** 终端默认 Shell */
  defaultShell: 'CMD' | 'PowerShell' | 'Bash';
  /** AI 行内补全开关 */
  aiInline: boolean;
  /** 快捷键覆盖：commandId → 'Ctrl+Shift+X'（空串 = 解绑） */
  keybindings: Record<string, string>;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  fontSize: 13.5,
  fontFamily: "'Cascadia Code', Consolas, 'Courier New', monospace",
  tabSize: 2,
  defaultShell: 'CMD',
  aiInline: true,
  keybindings: {},
};

const LS_KEY = 'nova.settings';
let cache: Settings | null = null;
const listeners = new Set<(s: Settings) => void>();

function sanitize(raw: unknown): Settings {
  const o = (raw ?? {}) as Partial<Settings>;
  return {
    ...DEFAULT_SETTINGS,
    ...o,
    keybindings:
      o.keybindings && typeof o.keybindings === 'object' ? { ...o.keybindings } : {},
  };
}

async function configPath(): Promise<string | null> {
  if (!isTauri) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const dir = await invoke<string | null>('nova_config_dir');
    return dir ? `${dir}/settings.json` : null;
  } catch {
    return null;
  }
}

export async function loadSettings(): Promise<Settings> {
  if (cache) return cache;
  // 桌面 JSON 优先；浏览器/未配置回落 localStorage（含迁移旧 nova.theme 键）
  const p = await configPath();
  if (p) {
    try {
      const { fs } = await import('../fs');
      const text = await fs.readFile(p);
      if (text) {
        cache = sanitize(JSON.parse(text));
        return cache;
      }
    } catch { /* 无配置文件 → 走 localStorage */ }
  }
  const ls = localStorage.getItem(LS_KEY);
  if (ls) {
    try {
      cache = sanitize(JSON.parse(ls));
    } catch {
      cache = { ...DEFAULT_SETTINGS };
    }
  } else {
    // 迁移 T2 主题键
    const theme = localStorage.getItem('nova.theme') as ThemeId | null;
    cache = { ...DEFAULT_SETTINGS, ...(theme ? { theme } : {}) };
  }
  return cache;
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const cur = await loadSettings();
  const next = sanitize({ ...cur, ...patch });
  cache = next;
  localStorage.setItem(LS_KEY, JSON.stringify(next));
  const p = await configPath();
  if (p) {
    try {
      const { fs } = await import('../fs');
      await fs.writeFile(p, JSON.stringify(next, null, 2));
    } catch { /* 桌面写失败不阻塞 */ }
  }
  listeners.forEach((l) => l(next));
  return next;
}

export async function resetSettings(): Promise<Settings> {
  cache = null;
  localStorage.removeItem(LS_KEY);
  const p = await configPath();
  if (p) {
    try {
      const { fs } = await import('../fs');
      await fs.writeFile(p, '');
    } catch { /* ignore */ }
  }
  return loadSettings();
}

/** 直接以原始 JSON 文本应用（JSON 视图）；解析失败抛错给 UI */
export async function applySettingsJson(text: string): Promise<Settings> {
  const parsed: unknown = JSON.parse(text);
  const cur = await loadSettings();
  const merged = sanitize({ ...(cur as unknown as object), ...(parsed as object) });
  cache = merged;
  localStorage.setItem(LS_KEY, JSON.stringify(merged));
  const p = await configPath();
  if (p) {
    const { fs } = await import('../fs');
    await fs.writeFile(p, JSON.stringify(merged, null, 2));
  }
  listeners.forEach((l) => l(merged));
  return merged;
}

/** React hook：订阅设置变化，初始为 defaults（异步 hydrate 后更新） */
export function useSettings(): [Settings, (patch: Partial<Settings>) => Promise<void>] {
  const [s, setS] = useState<Settings>(cache ?? DEFAULT_SETTINGS);
  useEffect(() => {
    let alive = true;
    void loadSettings().then((v) => alive && setS(v));
    const l = (v: Settings) => setS(v);
    listeners.add(l);
    return () => {
      alive = false;
      listeners.delete(l);
    };
  }, []);
  const update = useCallback(async (patch: Partial<Settings>) => {
    const next = await saveSettings(patch);
    setS(next);
  }, []);
  return [s, update];
}
