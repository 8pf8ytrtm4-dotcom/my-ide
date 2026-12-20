import { useCallback, useEffect, useState } from 'react';
import { fs, isTauri } from '../fs';

interface ToolInfo {
  name: string;
  path: string | null;
  version: string | null;
  source: 'path' | 'custom' | 'msys2' | 'missing';
}

interface CustomTool {
  name: string;
  path: string;
}

interface ToolsConfig {
  custom: CustomTool[];
}

const SOURCE_LABEL: Record<ToolInfo['source'], string> = {
  path: 'PATH',
  custom: '自定义',
  msys2: 'MSYS2',
  missing: '未安装',
};

function configPath(): Promise<string | null> {
  if (!isTauri) return Promise.resolve(null);
  return import('@tauri-apps/api/core')
    .then((m) => m.invoke<string | null>('nova_config_dir'))
    .then((dir) => (dir ? `${dir}/tools.json` : null));
}

/** 工具链管理器（T9）：PATH 探测 + 自定义路径 + MSYS2 检测 */
export default function ToolsPanel() {
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [custom, setCustom] = useState<CustomTool[]>([]);
  const [scanning, setScanning] = useState(false);
  const [name, setName] = useState('');
  const [path, setPath] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const detect = useCallback(async (list: CustomTool[]) => {
    if (!isTauri) {
      setErr('浏览器预览模式不支持工具链探测（请在桌面应用中使用）');
      return;
    }
    setScanning(true);
    setErr(null);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const result = await invoke<ToolInfo[]>('tool_detect', { custom: list });
      setTools(result);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
    }
  }, []);

  // 启动：读配置 + 探测
  useEffect(() => {
    void (async () => {
      let list: CustomTool[] = [];
      try {
        const p = await configPath();
        if (p) {
          const text = await fs.readFile(p);
          if (text) list = ((JSON.parse(text) as ToolsConfig).custom) ?? [];
        }
      } catch {
        /* 无配置 */
      }
      setCustom(list);
      await detect(list);
    })();
  }, [detect]);

  const persist = useCallback(async (list: CustomTool[]) => {
    setCustom(list);
    try {
      const p = await configPath();
      if (p) await fs.writeFile(p, JSON.stringify({ custom: list }, null, 2));
    } catch (e) {
      setErr(`保存配置失败：${e instanceof Error ? e.message : e}`);
    }
    await detect(list);
  }, [detect]);

  const addCustom = () => {
    if (!name.trim() || !path.trim()) return;
    void persist([...custom, { name: name.trim(), path: path.trim() }]);
    setName('');
    setPath('');
  };

  const found = tools.filter((t) => t.source !== 'missing');
  const missing = tools.filter((t) => t.source === 'missing');
  const inputBox =
    'w-full rounded-md border border-[var(--border)] bg-transparent px-2 py-1 text-[12px] text-[var(--fg)] outline-none focus:border-[var(--accent)]';

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2">
        <span className="text-[11px] text-[var(--fg-dim)]">
          {scanning ? '探测中…' : `已发现 ${found.length} 项 · 缺失 ${missing.length} 项`}
        </span>
        <button
          onClick={() => void detect(custom)}
          disabled={scanning}
          className="transition-nova ml-auto rounded-md border border-[var(--border)] px-2 py-0.5 text-[11px] hover:border-[var(--accent)] disabled:opacity-40"
        >
          ↻ 重新探测
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {err && <div className="mb-2 text-[11px] text-[#f85149]">{err}</div>}
        {/* 已发现 */}
        <div className="space-y-1">
          {found.map((t, i) => (
            <div key={`${t.name}-${i}`} className="rounded-md border border-[var(--border)] px-2 py-1.5">
              <div className="flex items-center gap-1.5">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    t.source === 'missing' ? 'bg-[#f85149]' : t.source === 'custom' ? 'bg-[#d29922]' : 'bg-[#3fb950]'
                  }`}
                />
                <span className="text-[12px] font-medium text-[var(--fg)]">{t.name}</span>
                <span className="rounded bg-[var(--hover)] px-1 text-[10px] text-[var(--fg-dim)]">
                  {SOURCE_LABEL[t.source]}
                </span>
                <span className="ml-auto truncate text-[11px] text-[var(--fg)]" title={t.version ?? ''}>
                  {t.version ?? '（无版本输出）'}
                </span>
              </div>
              {t.path && (
                <div className="mt-0.5 truncate text-[10px] text-[var(--fg-dim)]" title={t.path}>
                  {t.path}
                </div>
              )}
              {t.source === 'custom' && (
                <button
                  onClick={() => void persist(custom.filter((c) => !(c.name === t.name && c.path === t.path)))}
                  className="transition-nova mt-1 rounded px-1 text-[10px] text-[var(--fg-dim)] hover:bg-[var(--hover)] hover:text-[#f85149]"
                >
                  移除
                </button>
              )}
            </div>
          ))}
        </div>

        {/* 缺失 */}
        {missing.length > 0 && (
          <div className="mt-3">
            <div className="mb-1 text-[10px] uppercase tracking-wider text-[var(--fg-dim)]">未检测到（按需安装）</div>
            <div className="flex flex-wrap gap-1">
              {missing.map((t) => (
                <span key={t.name} className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--fg-dim)]">
                  {t.name}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* 自定义添加 */}
        <div className="mt-4 space-y-1.5 border-t border-[var(--border)] pt-3">
          <div className="text-[10px] uppercase tracking-wider text-[var(--fg-dim)]">添加自定义工具（多版本）</div>
          <input className={inputBox} placeholder="名称（如 python3.12）" value={name} onChange={(e) => setName(e.target.value)} />
          <input
            className={inputBox}
            placeholder="可执行文件完整路径（如 C:\Python312\python.exe）"
            value={path}
            onChange={(e) => setPath(e.target.value)}
          />
          <button
            onClick={addCustom}
            disabled={!name.trim() || !path.trim()}
            className="transition-nova w-full rounded-md border border-[var(--border)] py-1 text-[12px] hover:border-[var(--accent)] disabled:opacity-40"
          >
            添加并探测版本
          </button>
        </div>
      </div>
    </div>
  );
}
