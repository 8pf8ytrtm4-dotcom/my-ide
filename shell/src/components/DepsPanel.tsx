import { useCallback, useEffect, useState } from 'react';
import { scanDependencies, ecoLabel, type DepManifest } from '../deps/scan';
import type { useWorkspace } from '../useWorkspace';

type Workspace = ReturnType<typeof useWorkspace>;

interface Props {
  ws: Workspace;
  /** 在内置终端执行拉取命令（App 负责打开终端面板并投递） */
  onRunCmd: (cmd: string) => void;
}

/** 依赖识别与自动拉取（T10）：扫描清单 → 展示 → 一键在终端拉取 */
export default function DepsPanel({ ws, onRunCmd }: Props) {
  const [manifests, setManifests] = useState<DepManifest[]>([]);
  const [scanning, setScanning] = useState(false);
  const [ran, setRan] = useState<string | null>(null);

  const rescan = useCallback(async () => {
    if (!ws.root) {
      setManifests([]);
      return;
    }
    setScanning(true);
    try {
      const list = await scanDependencies(ws.root);
      setManifests(list);
    } catch (e) {
      console.warn('[nova] 依赖扫描失败', e);
      setManifests([]);
    } finally {
      setScanning(false);
    }
  }, [ws.root]);

  useEffect(() => {
    void rescan();
  }, [rescan]);

  const total = manifests.reduce((n, m) => n + m.deps.length, 0);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2">
        <span className="text-[11px] text-[var(--fg-dim)]">
          {scanning ? '扫描中…' : ws.root ? `${manifests.length} 个清单 · ${total} 个依赖` : '未打开工作区'}
        </span>
        <button
          onClick={() => void rescan()}
          disabled={scanning || !ws.root}
          className="transition-nova ml-auto rounded-md border border-[var(--border)] px-2 py-0.5 text-[11px] hover:border-[var(--accent)] disabled:opacity-40"
        >
          ↻ 重新扫描
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {ws.root && manifests.length === 0 && !scanning && (
          <div className="text-[11px] leading-5 text-[var(--fg-dim)]">
            未在工作区根目录检测到依赖清单。支持：package.json / requirements.txt / Cargo.toml / go.mod /
            composer.json / Gemfile / pom.xml。
          </div>
        )}
        <div className="space-y-2">
          {manifests.map((m) => (
            <div key={m.path} className="rounded-lg border border-[var(--border)] px-2.5 py-2">
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-[var(--hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                  {ecoLabel(m.eco)}
                </span>
                <span className="truncate text-[12px] text-[var(--fg)]">{m.file}</span>
                <span className="ml-auto text-[10px] text-[var(--fg-dim)]">{m.deps.length} 项</span>
              </div>
              {m.deps.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {m.deps.slice(0, 30).map((d) => (
                    <span
                      key={d.name}
                      className="max-w-full truncate rounded border border-[var(--border)] px-1 py-0.5 text-[10px] text-[var(--fg-dim)]"
                      title={`${d.name} ${d.spec}`}
                    >
                      {d.name}
                      <span className="text-[var(--fg-dim)] opacity-60">@{d.spec}</span>
                    </span>
                  ))}
                  {m.deps.length > 30 && (
                    <span className="text-[10px] text-[var(--fg-dim)]">+{m.deps.length - 30}…</span>
                  )}
                </div>
              )}
              <div className="mt-1.5 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded bg-[var(--hover)] px-1.5 py-0.5 text-[10px] text-[var(--fg)]">
                  {m.installCmd}
                </code>
                <button
                  onClick={() => {
                    setRan(m.path);
                    onRunCmd(m.installCmd);
                  }}
                  className="transition-nova shrink-0 rounded-md border border-[var(--border)] px-2 py-0.5 text-[11px] hover:border-[var(--accent)]"
                  title="在内置终端执行拉取命令"
                >
                  ▶ 拉取
                </button>
              </div>
              {ran === m.path && <div className="mt-1 text-[10px] text-[var(--fg-dim)]">已在终端执行（见底部终端面板输出）</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
