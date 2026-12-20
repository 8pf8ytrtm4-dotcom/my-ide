/**
 * GitHub REST 客户端（T12）：PAT 验证 + 仓库元信息。
 * 网络：api.github.com 国内可达（DECISIONS D7）；github.com 主站被墙时走 gh-proxy。
 */
import { isTauri } from '../fs';

export interface GhUser {
  login: string;
  avatar_url: string;
  name?: string;
}

export interface GhRepo {
  full_name: string;
  html_url: string;
  default_branch: string;
  private: boolean;
}

const API = 'https://api.github.com';

async function ghFetch<T>(path: string, pat: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${pat}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`GitHub API ${res.status}: ${body.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

/** 验证 PAT 并取当前用户 */
export function verifyToken(pat: string): Promise<GhUser> {
  return ghFetch<GhUser>('/user', pat.trim());
}

/** 取仓库信息（用于 PR/Release 深链） */
export function getRepo(ownerRepo: string, pat: string): Promise<GhRepo> {
  return ghFetch<GhRepo>(`/repos/${ownerRepo}`, pat.trim());
}

/** 从 git remote URL 解析 owner/repo（兼容 https 与 ssh 写法，去掉 gh-proxy 前缀） */
export function parseRepoFromUrl(url: string): string | null {
  let u = url.trim();
  const proxyIdx = u.indexOf('github.com/');
  if (proxyIdx >= 0) u = u.slice(proxyIdx + 'github.com/'.length);
  else {
    const m = /github\.com[:/](.+?)(?:\.git)?$/.exec(u);
    if (m) return m[1];
  }
  u = u.replace(/\.git$/, '').replace(/\/+$/, '');
  return /^[\w.-]+\/[\w.-]+$/.test(u) ? u : null;
}

/** 配置持久化（%APPDATA%/NovaIDE/github.json） */
export interface GhConfig {
  pat: string;
}

export async function loadGhConfig(): Promise<GhConfig> {
  try {
    if (isTauri) {
      const { invoke } = await import('@tauri-apps/api/core');
      const dir = await invoke<string | null>('nova_config_dir');
      if (dir) {
        const { fs } = await import('../fs');
        const text = await fs.readFile(`${dir}/github.json`);
        if (text) return JSON.parse(text) as GhConfig;
      }
    }
  } catch {
    /* 无配置 */
  }
  return { pat: '' };
}

export async function saveGhConfig(cfg: GhConfig): Promise<void> {
  if (isTauri) {
    const { invoke } = await import('@tauri-apps/api/core');
    const dir = await invoke<string | null>('nova_config_dir');
    if (dir) {
      const { fs } = await import('../fs');
      await fs.writeFile(`${dir}/github.json`, JSON.stringify(cfg, null, 2));
      return;
    }
  }
  localStorage.setItem('nova.github.pat', cfg.pat);
}
