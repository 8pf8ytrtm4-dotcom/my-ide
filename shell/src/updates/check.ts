/**
 * 自动更新（T13）：本体更新检查走 GitHub Releases API（真实网络）。
 * 回退策略：历史 Release 列表即回退入口（下载旧版）；
 * 库回退 = lockfile（npm ci）；编译器回退 = 工具链多版本切换（T9）。
 * tauri-plugin-updater 自动替换需签名密钥与发布产物，记 TODO（T17 联调）。
 */
export interface Release {
  tag_name: string;
  name: string;
  html_url: string;
  published_at: string;
  prerelease: boolean;
}

const API = 'https://api.github.com/repos/8pf8ytrtm4-dotcom/my-ide/releases?per_page=10';

/** 拉取 Release 列表（空数组 = 尚无发布） */
export async function listReleases(): Promise<Release[]> {
  const res = await fetch(API, { headers: { Accept: 'application/vnd.github+json' } });
  if (res.status === 404) return []; // 仓库无 release
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  return res.json() as Promise<Release[]>;
}

/** 简单版本比较：'0.2.0' > '0.1.0'（返回 true = a 更新） */
export function isNewer(a: string, b: string): boolean {
  const pa = a.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

export const CURRENT_VERSION = '0.1.0';

/** 编译器/运行时的更新命令预设（其余由各自包管理器管理） */
export const TOOL_UPDATE_CMDS: Record<string, { label: string; cmd: string }> = {
  rustc: { label: 'rustup update', cmd: 'rustup update' },
  python: { label: 'pip 升级自身', cmd: 'python -m pip install -U pip' },
  node: { label: '检查 npm', cmd: 'npm --version && npm install -g npm@latest --dry-run' },
  git: { label: 'Git 官网下载', cmd: 'start https://git-scm.com/downloads' },
};
