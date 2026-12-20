/**
 * 终端 PTY 桥：Rust term_start/write/resize/kill + term-data/term-eof 事件。
 * 数据以 base64 传输，避免 UTF-8 分块截断。
 */
import { isTauri } from '../fs';

type DataListener = (bytes: Uint8Array) => void;
type EofListener = () => void;

const dataListeners = new Map<number, Set<DataListener>>();
const eofListeners = new Map<number, Set<EofListener>>();
let globalReady: Promise<void> | null = null;

function decodeB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function ensureGlobalListener(): Promise<void> {
  if (!globalReady) {
    globalReady = (async () => {
      const { listen } = await import('@tauri-apps/api/event');
      await listen<{ id: number; data: string }>('term-data', (e) => {
        const set = dataListeners.get(e.payload.id);
        if (!set) return;
        const bytes = decodeB64(e.payload.data);
        for (const fn of set) fn(bytes);
      });
      await listen<{ id: number }>('term-eof', (e) => {
        const set = eofListeners.get(e.payload.id);
        if (!set) return;
        for (const fn of set) fn();
      });
    })();
  }
  return globalReady;
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export const term = {
  available: isTauri,

  /** 启动终端会话，返回会话 id */
  async start(shell?: string, cwd?: string): Promise<number> {
    if (!isTauri) throw new Error('浏览器预览模式不支持终端（请在桌面应用中使用）');
    await ensureGlobalListener();
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<number>('term_start', { shell: shell ?? null, cwd: cwd ?? null });
  },

  /** 订阅会话输出，返回取消函数 */
  onData(id: number, fn: DataListener): () => void {
    let set = dataListeners.get(id);
    if (!set) {
      set = new Set();
      dataListeners.set(id, set);
    }
    set.add(fn);
    return () => {
      set!.delete(fn);
      if (set!.size === 0) dataListeners.delete(id);
    };
  },

  /** 订阅进程退出（EOF），返回取消函数 */
  onEof(id: number, fn: EofListener): () => void {
    let set = eofListeners.get(id);
    if (!set) {
      set = new Set();
      eofListeners.set(id, set);
    }
    set.add(fn);
    return () => {
      set!.delete(fn);
      if (set!.size === 0) eofListeners.delete(id);
    };
  },

  /** 写入用户输入（文本） */
  async write(id: number, text: string): Promise<void> {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('term_write', { id, data: toBase64(text) });
  },

  /** 终端尺寸变化 */
  async resize(id: number, cols: number, rows: number): Promise<void> {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('term_resize', { id, cols, rows });
  },

  /** 关闭会话 */
  async kill(id: number): Promise<void> {
    dataListeners.delete(id);
    eofListeners.delete(id);
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('term_kill', { id });
  },
};
