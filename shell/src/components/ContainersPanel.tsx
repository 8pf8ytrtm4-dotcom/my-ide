/**
 * 容器 / 虚拟机 / 远程开发（T14）
 * - 运行时检测：docker / podman / wsl / ssh（Rust runtime_detect）
 * - 容器列表：docker ps/images（Rust docker_ps，未装时如实降级为安装引导）
 * - WSL：状态 + 一键 wsl --install（终端执行）
 * - 远程 SSH：连接配置持久化（%APPDATA%/NovaIDE/ssh.json）→ 终端 ssh 直连
 * 远程 IDE 全量（VS Code Remote 类架构：远程语言服务/文件系统挂载）记 TODO。
 */
import { useCallback, useEffect, useState } from 'react';
import { isTauri } from '../fs';

interface RuntimeInfo {
  docker: boolean;
  podman: boolean;
  wsl: boolean;
  ssh: boolean;
}

export interface SshProfile {
  id: string;
  name: string;
  host: string;
  user: string;
  port: string;
}

interface Props {
  onRunCmd: (cmd: string) => void;
}

const BTN = 'h-7 px-2.5 rounded-md text-[11px] bg-cb-border/60 hover:bg-cb-border transition-colors text-cb-textMuted hover:text-cb-text';
const INPUT = 'h-7 px-2 rounded-md border border-cb-border bg-cb-bg text-[11.5px] text-cb-text font-mono placeholder:text-cb-textMuted/50 focus:outline-none focus:border-cb-border2';

function Badge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1 text-[10.5px] px-1.5 py-0.5 rounded ${ok ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${ok ? 'bg-emerald-400' : 'bg-red-400'}`} />
      {label}
    </span>
  );
}

async function loadProfiles(): Promise<SshProfile[]> {
  try {
    if (isTauri) {
      const { invoke } = await import('@tauri-apps/api/core');
      const dir = await invoke<string | null>('nova_config_dir');
      if (dir) {
        const { fs } = await import('../fs');
        const text = await fs.readFile(`${dir}/ssh.json`);
        if (text) return JSON.parse(text) as SshProfile[];
      }
    }
  } catch { /* 无配置 */ }
  return [];
}

async function saveProfiles(list: SshProfile[]): Promise<void> {
  if (!isTauri) return;
  const { invoke } = await import('@tauri-apps/api/core');
  const dir = await invoke<string | null>('nova_config_dir');
  if (!dir) return;
  const { fs } = await import('../fs');
  await fs.writeFile(`${dir}/ssh.json`, JSON.stringify(list, null, 2));
}

async function openUrl(url: string): Promise<void> {
  if (isTauri) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('open_url', { url });
  } else {
    window.open(url, '_blank');
  }
}

export function ContainersPanel({ onRunCmd }: Props) {
  const [rt, setRt] = useState<RuntimeInfo | null>(null);
  const [profiles, setProfiles] = useState<SshProfile[]>([]);
  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [user, setUser] = useState('');
  const [port, setPort] = useState('22');

  const refresh = useCallback(() => {
    if (!isTauri) return;
    void import('@tauri-apps/api/core')
      .then((m) => m.invoke<RuntimeInfo>('runtime_detect'))
      .then(setRt)
      .catch(() => setRt(null));
  }, []);

  useEffect(refresh, [refresh]);
  useEffect(() => { void loadProfiles().then(setProfiles); }, []);

  const addProfile = useCallback(async () => {
    if (!host) return;
    const p: SshProfile = {
      id: String(Date.now()),
      name: name || host,
      host, user, port: port || '22',
    };
    const next = [...profiles, p];
    setProfiles(next);
    await saveProfiles(next);
    setName(''); setHost(''); setUser(''); setPort('22');
  }, [profiles, name, host, user, port]);

  const removeProfile = useCallback(async (id: string) => {
    const next = profiles.filter((p) => p.id !== id);
    setProfiles(next);
    await saveProfiles(next);
  }, [profiles]);

  const connect = useCallback((p: SshProfile) => {
    const target = p.user ? `${p.user}@${p.host}` : p.host;
    const portArg = p.port && p.port !== '22' ? ` -p ${p.port}` : '';
    onRunCmd(`ssh${portArg} ${target}`);
  }, [onRunCmd]);

  if (!isTauri) {
    return <div className="p-4 text-[12px] text-cb-textMuted">浏览器预览模式不支持容器/远程探测。</div>;
  }

  return (
    <div className="p-3 space-y-4 overflow-y-auto h-full">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-cb-text tracking-wider uppercase">容器与远程</h3>
        <button onClick={refresh} className="text-[11px] text-cb-blue hover:underline">刷新</button>
      </div>

      {/* 运行时状态 */}
      <section className="flex flex-wrap gap-1.5">
        {rt ? (
          <>
            <Badge ok={rt.docker} label="Docker" />
            <Badge ok={rt.podman} label="Podman" />
            <Badge ok={rt.wsl} label="WSL" />
            <Badge ok={rt.ssh} label="SSH" />
          </>
        ) : (
          <span className="text-[10.5px] text-cb-textMuted">检测中…</span>
        )}
      </section>

      {/* 容器 */}
      <section className="space-y-1.5">
        <h4 className="text-[11px] text-cb-textMuted font-semibold">容器（Docker / Podman）</h4>
        {rt && (rt.docker || rt.podman) ? (
          <div className="flex gap-1.5">
            <button onClick={() => onRunCmd('docker ps -a')} className={BTN}>容器列表</button>
            <button onClick={() => onRunCmd('docker images')} className={BTN}>镜像列表</button>
            <button onClick={() => onRunCmd('docker run -it --rm alpine:latest sh')} className={BTN}>试运行 alpine</button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className="text-[10.5px] text-cb-textMuted leading-relaxed">
              未检测到容器运行时。容器化开发环境（统一工具链/隔离构建）需先安装：
            </p>
            <div className="flex gap-1.5">
              <button
                onClick={() => onRunCmd('winget install -e --id Docker.DockerDesktop')}
                className={BTN}
                data-testid="install-docker"
              >winget 安装 Docker Desktop</button>
              <button onClick={() => void openUrl('https://www.docker.com/products/docker-desktop/')} className={BTN}>官网</button>
            </div>
            <p className="text-[10.5px] text-cb-textMuted">或 Podman（无守护进程）：winget install -e --id RedHat.Podman</p>
          </div>
        )}
      </section>

      {/* 虚拟机 / WSL */}
      <section className="space-y-1.5">
        <h4 className="text-[11px] text-cb-textMuted font-semibold">虚拟机 / WSL2</h4>
        {rt?.wsl ? (
          <div className="flex gap-1.5">
            <button onClick={() => onRunCmd('wsl -l -v')} className={BTN}>发行版列表</button>
            <button onClick={() => onRunCmd('wsl')} className={BTN}>进入默认发行版</button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className="text-[10.5px] text-cb-textMuted leading-relaxed">
              WSL2 未启用——它是 Linux 工具链（gcc/make/docker）与远程开发的轻量虚拟化底座。
            </p>
            <button
              onClick={() => onRunCmd('wsl --install')}
              className={BTN}
              data-testid="install-wsl"
            >一键安装 WSL2（需管理员权限重启）</button>
          </div>
        )}
      </section>

      {/* 远程 SSH */}
      <section className="space-y-1.5">
        <h4 className="text-[11px] text-cb-textMuted font-semibold">远程开发（SSH）</h4>
        <p className="text-[10.5px] text-cb-textMuted">
          连接在内置终端建立；远程编辑/语言服务挂载记 TODO（VS Code Remote 架构）。
        </p>
        {profiles.map((p) => (
          <div key={p.id} className="flex items-center gap-1.5 py-0.5">
            <span className="text-[11.5px] text-cb-text flex-1 truncate">{p.name}</span>
            <span className="text-[10.5px] text-cb-textMuted font-mono">{p.user ? p.user + '@' : ''}{p.host}:{p.port}</span>
            <button onClick={() => connect(p)} className={BTN} data-testid={`ssh-connect-${p.name}`}>连接</button>
            <button onClick={() => void removeProfile(p.id)} className={BTN}>删</button>
          </div>
        ))}
        <div className="grid grid-cols-2 gap-1.5">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="名称（可选）" className={INPUT + ' col-span-2'} />
          <input value={host} onChange={(e) => setHost(e.target.value)} placeholder="主机" className={INPUT} data-testid="ssh-host" />
          <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="用户" className={INPUT} />
          <input value={port} onChange={(e) => setPort(e.target.value)} placeholder="端口" className={INPUT} />
          <button onClick={() => void addProfile()} disabled={!host} className={BTN + ' disabled:opacity-40'} data-testid="ssh-add">保存连接</button>
        </div>
      </section>
    </div>
  );
}
