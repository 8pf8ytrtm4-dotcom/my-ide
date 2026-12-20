/**
 * 子进程字节桥：Rust proc_start/write/stop + 事件流（LSP/DAP 共用）
 * 数据以 base64 传输，避免 UTF-8 分块截断。
 */
import { isTauri } from '../fs';

type DataListener = (stream: 'stdout' | 'stderr', bytes: Uint8Array) => void;

const listeners = new Map<number, Set<DataListener>>();
let globalReady: Promise<void> | null = null;

function ensureGlobalListener(): Promise<void> {
  if (!globalReady) {
    globalReady = (async () => {
      const { listen } = await import('@tauri-apps/api/event');
      await listen<{ id: number; stream: 'stdout' | 'stderr'; data: string }>('proc-data', (e) => {
        const set = listeners.get(e.payload.id);
        if (!set) return;
        const bin = atob(e.payload.data);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        for (const fn of set) fn(e.payload.stream, bytes);
      });
    })();
  }
  return globalReady;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export const proc = {
  available: isTauri,

  async start(cmd: string, args: string[], cwd?: string): Promise<number> {
    if (!isTauri) throw new Error('浏览器预览模式不支持启动进程（请在桌面应用中使用 LSP/调试）');
    await ensureGlobalListener();
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<number>('proc_start', { cmd, args, cwd: cwd ?? null });
  },

  onData(id: number, fn: DataListener): () => void {
    let set = listeners.get(id);
    if (!set) {
      set = new Set();
      listeners.set(id, set);
    }
    set.add(fn);
    return () => {
      set!.delete(fn);
      if (set!.size === 0) listeners.delete(id);
    };
  },

  async write(id: number, bytes: Uint8Array): Promise<void> {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('proc_write', { id, data: toBase64(bytes) });
  },

  async stop(id: number): Promise<void> {
    listeners.delete(id);
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('proc_stop', { id });
  },
};
