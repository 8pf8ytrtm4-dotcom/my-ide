/**
 * 更新中心（T13）：本体检查更新（GitHub Releases）+ 编译器/库/插件/模型 更新与回退入口。
 * - 本体：真实 API 检查，历史 Release 列表 = 回退下载入口
 * - 编译器：预设更新命令 → 终端执行（回退 = 工具链面板多版本切换）
 * - 库：npm ci 按 lockfile 精确回装（真实回退语义）
 * - 插件：内置语言包说明 + 外部插件目录占位；模型：AI provider 状态
 */
import { useCallback, useEffect, useState } from 'react';
import { listReleases, isNewer, CURRENT_VERSION, TOOL_UPDATE_CMDS, type Release } from '../updates/check';
import { isTauri } from '../fs';

interface ToolInfo {
  name: string;
  version: string | null;
  source: 'path' | 'custom' | 'msys2' | 'missing';
}

interface Props {
  onRunCmd: (cmd: string) => void;
}

const BTN = 'flex-1 h-7 rounded-md text-[11px] bg-cb-border/60 hover:bg-cb-border transition-colors text-cb-textMuted hover:text-cb-text';
const ROW = 'flex items-center gap-2 py-1';

export function UpdatePanel({ onRunCmd }: Props) {
  const [releases, setReleases] = useState<Release[] | null>(null);
  const [err, setErr] = useState('');
  const [tools, setTools] = useState<ToolInfo[]>([]);

  useEffect(() => {
    if (!isTauri) return;
    let alive = true;
    void import('@tauri-apps/api/core')
      .then((m) => m.invoke<ToolInfo[]>('tool_detect', { custom: [] }))
      .then((t) => alive && setTools(t))
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const check = useCallback(() => {
    setErr(''); setReleases(null);
    listReleases()
      .then(setReleases)
      .catch((e) => setErr(String((e as Error).message ?? e)));
  }, []);

  useEffect(check, [check]);

  const latest = releases?.[0];
  const hasUpdate = latest ? isNewer(latest.tag_name, CURRENT_VERSION) : false;
  const updatableTools = tools.filter((t) => t.source !== 'missing' && TOOL_UPDATE_CMDS[t.name]);

  return (
    <div className="p-3 space-y-4 overflow-y-auto h-full">
      <h3 className="text-xs font-semibold text-cb-text tracking-wider uppercase">更新中心</h3>

      {/* 本体 */}
      <section className="space-y-1.5">
        <div className="flex items-center justify-between">
          <h4 className="text-[11px] text-cb-textMuted font-semibold">IDE 本体 <span className="text-cb-text">v{CURRENT_VERSION}</span></h4>
          <button onClick={check} className="text-[11px] text-cb-blue hover:underline" data-testid="check-update">检查更新</button>
        </div>
        {err && <p className="text-[11px] text-red-400">{err}</p>}
        {releases === null && !err && <p className="text-[10.5px] text-cb-textMuted">检查中…</p>}
        {releases !== null && releases.length === 0 && (
          <p className="text-[10.5px] text-cb-textMuted leading-relaxed">
            暂无发布版本（T17 首次发布后此处将显示可下载更新）。
            自动替换安装需 tauri-plugin-updater + 签名密钥，记 TODO。
          </p>
        )}
        {latest && (
          <div className="p-2 rounded-md bg-cb-bg border border-cb-border space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[12px] text-cb-text font-mono">{latest.tag_name}</span>
              {hasUpdate && <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400">有更新</span>}
              {!hasUpdate && <span className="text-[10px] px-1.5 py-0.5 rounded bg-cb-border text-cb-textMuted">已是最新</span>}
            </div>
            <p className="text-[10.5px] text-cb-textMuted">{new Date(latest.published_at).toLocaleString()}</p>
            <a href={latest.html_url} target="_blank" rel="noreferrer" className="text-[11px] text-cb-blue hover:underline">查看 / 下载</a>
          </div>
        )}
        {releases && releases.length > 1 && (
          <div className="space-y-0.5">
            <p className="text-[10.5px] text-cb-textMuted">历史版本（回退：下载旧版安装）：</p>
            {releases.slice(1, 6).map((r) => (
              <div key={r.tag_name} className={ROW}>
                <span className="text-[11px] font-mono text-cb-textMuted flex-1">{r.tag_name}</span>
                <a href={r.html_url} target="_blank" rel="noreferrer" className="text-[10.5px] text-cb-blue hover:underline">下载</a>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 编译器 */}
      <section className="space-y-1">
        <h4 className="text-[11px] text-cb-textMuted font-semibold">编译器 / 运行时</h4>
        {updatableTools.length === 0 && <p className="text-[10.5px] text-cb-textMuted">未发现可自动更新的工具链。</p>}
        {updatableTools.map((t) => (
          <div key={t.name} className={ROW}>
            <span className="text-[11.5px] text-cb-text flex-1">{t.name}</span>
            <span className="text-[10.5px] text-cb-textMuted font-mono">{t.version ?? '—'}</span>
            <button
              onClick={() => onRunCmd(TOOL_UPDATE_CMDS[t.name].cmd)}
              className="flex-none px-2 h-6 rounded-md text-[10.5px] bg-cb-border/60 hover:bg-cb-border text-cb-textMuted"
            >更新</button>
          </div>
        ))}
        <p className="text-[10.5px] text-cb-textMuted">回退：工具链面板多版本切换（T9）。</p>
      </section>

      {/* 库 */}
      <section className="space-y-1.5">
        <h4 className="text-[11px] text-cb-textMuted font-semibold">依赖库</h4>
        <div className="flex gap-1.5">
          <button onClick={() => onRunCmd('npm outdated || true')} className={BTN}>检查过期</button>
          <button onClick={() => onRunCmd('npm ci')} className={BTN} data-testid="npm-ci">按 lockfile 回装</button>
        </div>
        <p className="text-[10.5px] text-cb-textMuted">
          <code className="font-mono">npm ci</code> 按 package-lock.json 精确回装——锁文件即库的回退点。
        </p>
      </section>

      {/* 插件 */}
      <section className="space-y-1">
        <h4 className="text-[11px] text-cb-textMuted font-semibold">插件</h4>
        <p className="text-[10.5px] text-cb-textMuted leading-relaxed">
          语言包内置随本体发布（随本体版本回退）；外部插件装于 %APPDATA%/NovaIDE/plugins。
          插件级备份/回退（安装时快照 → 一键恢复）随插件市场安装流程实现，记 TODO。
        </p>
      </section>

      {/* 模型 */}
      <section className="space-y-1">
        <h4 className="text-[11px] text-cb-textMuted font-semibold">AI 模型</h4>
        <p className="text-[10.5px] text-cb-textMuted leading-relaxed">
          演示模式（mock provider）无模型文件需拉取；接入真实 provider 后此处列模型清单与版本回退（模型文件快照）。
        </p>
      </section>
    </div>
  );
}
