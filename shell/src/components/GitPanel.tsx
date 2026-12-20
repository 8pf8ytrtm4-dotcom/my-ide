/**
 * GitHub 面板（T12）：PAT 认证、克隆、提交/同步、PR/Release 深链。
 * 所有 git 命令经终端执行（复用 T7），API 走 api.github.com（D7 可达）。
 */
import { useCallback, useEffect, useState } from 'react';
import { isTauri, fs } from '../fs';
import {
  verifyToken, parseRepoFromUrl, loadGhConfig, saveGhConfig, type GhUser,
} from '../git/api';

interface Props {
  root: string | null;
  onRunCmd: (cmd: string) => void;
}

const BTN = 'flex-1 h-7 rounded-md text-[11px] bg-cb-border/60 hover:bg-cb-border transition-colors text-cb-textMuted hover:text-cb-text';
const INPUT = 'flex-1 min-w-0 h-7 px-2 rounded-md border border-cb-border bg-cb-bg text-[11.5px] text-cb-text font-mono placeholder:text-cb-textMuted/50 focus:outline-none focus:border-cb-border2';

export function GitPanel({ root, onRunCmd }: Props) {
  const [pat, setPat] = useState('');
  const [user, setUser] = useState<GhUser | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [cloneUrl, setCloneUrl] = useState('');
  const [msg, setMsg] = useState('');
  const [repo, setRepo] = useState<string | null>(null); // owner/repo

  // 载入已存 PAT 并验证
  useEffect(() => {
    let alive = true;
    void loadGhConfig().then((c) => {
      if (!alive || !c.pat) return;
      setPat(c.pat);
      setBusy(true);
      verifyToken(c.pat)
        .then((u) => alive && setUser(u))
        .catch((e) => alive && setErr(String(e.message ?? e)))
        .finally(() => alive && setBusy(false));
    });
    return () => { alive = false; };
  }, []);

  // 读取 .git/config 解析 origin → owner/repo（PR/Release 深链）
  useEffect(() => {
    let alive = true;
    setRepo(null);
    if (!root) return;
    void (async () => {
      try {
        const cfg = await fs.readFile(`${root}/.git/config`);
        const m = /\[remote "origin"\][\s\S]*?url\s*=\s*(.+)/.exec(cfg);
        if (m && alive) setRepo(parseRepoFromUrl(m[1].trim()));
      } catch { /* 非 git 仓库 */ }
    })();
    return () => { alive = false; };
  }, [root]);

  const doLogin = useCallback(async () => {
    setErr(''); setBusy(true);
    try {
      const u = await verifyToken(pat);
      setUser(u);
      await saveGhConfig({ pat: pat.trim() });
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }, [pat]);

  const openUrl = useCallback(async (url: string) => {
    if (isTauri) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_url', { url });
    } else {
      window.open(url, '_blank');
    }
  }, []);

  const parentDir = root ? root.split(/[\\/]/).slice(0, -1).join('\\') : '.';

  return (
    <div className="p-3 space-y-4 overflow-y-auto h-full">
      <h3 className="text-xs font-semibold text-cb-text tracking-wider uppercase">GitHub</h3>

      {/* 认证 */}
      <section className="space-y-2">
        {user ? (
          <div className="flex items-center gap-2 p-2 rounded-md bg-cb-bg border border-cb-border">
            <span className="w-6 h-6 rounded-full bg-cb-border2 flex items-center justify-center text-[11px] font-bold">
              {user.login[0]?.toUpperCase()}
            </span>
            <span className="text-[12px] text-cb-text flex-1">{user.login}</span>
            <button
              onClick={() => { setUser(null); setPat(''); void saveGhConfig({ pat: '' }); }}
              className="text-[11px] text-cb-textMuted hover:text-cb-text"
            >退出</button>
          </div>
        ) : (
          <div className="space-y-2">
            <input
              type="password"
              value={pat}
              onChange={(e) => setPat(e.target.value)}
              placeholder="Personal Access Token（ghp_…）"
              className={INPUT + ' w-full'}
              data-testid="gh-pat"
            />
            <button
              onClick={() => void doLogin()}
              disabled={busy || !pat}
              className="w-full h-7 rounded-md bg-cb-text text-cb-bg text-[11.5px] font-medium disabled:opacity-40"
              data-testid="gh-login"
            >{busy ? '验证中…' : '验证并登录'}</button>
            <p className="text-[10.5px] text-cb-textMuted leading-relaxed">
              Token 仅存本机 %APPDATA%/NovaIDE/github.json，作用域需 repo。
              <button onClick={() => void openUrl('https://github.com/settings/tokens')} className="text-cb-blue hover:underline ml-1">去生成</button>
            </p>
          </div>
        )}
        {err && <p className="text-[11px] text-red-400">{err}</p>}
      </section>

      {/* 克隆 */}
      <section className="space-y-1.5">
        <h4 className="text-[11px] text-cb-textMuted font-semibold">克隆仓库</h4>
        <div className="flex gap-1.5">
          <input
            value={cloneUrl}
            onChange={(e) => setCloneUrl(e.target.value)}
            placeholder="https://github.com/user/repo.git"
            className={INPUT}
            data-testid="clone-url"
          />
          <button
            onClick={() => cloneUrl && onRunCmd(`git clone ${cloneUrl.trim()} "${parentDir}"`)}
            disabled={!cloneUrl}
            className={BTN + ' flex-none px-3 disabled:opacity-40'}
          >克隆</button>
        </div>
        <p className="text-[10.5px] text-cb-textMuted">目标：{parentDir}</p>
      </section>

      {/* 同步 / 提交（需要工作区是 git 仓库） */}
      <section className="space-y-1.5">
        <h4 className="text-[11px] text-cb-textMuted font-semibold">提交与同步</h4>
        <div className="flex gap-1.5">
          <input
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            placeholder="提交信息…"
            className={INPUT}
            data-testid="commit-msg"
          />
          <button
            onClick={() => msg && onRunCmd(`git add -A && git commit -m "${msg.replace(/"/g, '\\"')}"`)}
            disabled={!msg}
            className={BTN + ' flex-none px-3 disabled:opacity-40'}
            data-testid="commit-btn"
          >提交</button>
        </div>
        <div className="flex gap-1.5">
          <button onClick={() => onRunCmd('git status')} className={BTN}>状态</button>
          <button onClick={() => onRunCmd('git pull')} className={BTN}>拉取</button>
          <button onClick={() => onRunCmd('git push')} className={BTN}>推送</button>
          <button onClick={() => onRunCmd('git fetch && git pull')} className={BTN}>同步</button>
        </div>
        <p className="text-[10.5px] text-cb-textMuted">命令在内置终端执行，输出可见可交互。</p>
      </section>

      {/* PR / Release */}
      <section className="space-y-1.5">
        <h4 className="text-[11px] text-cb-textMuted font-semibold">协作</h4>
        {repo ? (
          <div className="flex gap-1.5">
            <button
              onClick={() => void openUrl(`https://github.com/${repo}/pulls`)}
              className={BTN}
              data-testid="pr-btn"
            >Pull Requests</button>
            <button
              onClick={() => void openUrl(`https://github.com/${repo}/releases`)}
              className={BTN}
              data-testid="release-btn"
            >Releases</button>
            <button
              onClick={() => void openUrl(`https://github.com/${repo}`)}
              className={BTN}
            >仓库页</button>
          </div>
        ) : (
          <p className="text-[10.5px] text-cb-textMuted">
            {root ? '未检测到 origin 远程（非 git 仓库或未配置远程）——克隆或 git init 后可用。' : '先打开工作区。'}
          </p>
        )}
      </section>
    </div>
  );
}
