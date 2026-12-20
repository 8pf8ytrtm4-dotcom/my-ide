/**
 * LSP 客户端（JSON-RPC over stdio，Content-Length 分帧）
 * 能力：initialize / 文档同步 / completion / hover / definition / diagnostics 推送
 */
import { proc } from '../ipc/proc';
import { FramedConnection } from '../ipc/framed';

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

export interface LspLocation {
  uri: string;
  range: { start: { line: number; character: number }; end: { line: number; character: number } };
}

export class LspClient {
  private conn!: FramedConnection;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private notifHandlers = new Map<string, (params: unknown) => void>();
  private decoder = new TextDecoder();
  private disposed = false;

  private constructor(private readonly procId: number) {
    this.conn = new FramedConnection(
      (bytes) => proc.write(procId, bytes),
      (msg) => this.dispatch(msg),
    );
    proc.onData(procId, (stream, bytes) => {
      if (stream === 'stdout') this.conn.feed(bytes);
      // stderr 仅记录（语言服务器日志）
      else if (bytes.length) console.debug('[lsp stderr]', this.decoder.decode(bytes).trimEnd());
    });
  }

  /** 启动语言服务器并完成 initialize 握手 */
  static async start(command: string, args: string[], rootPath: string, cwd?: string): Promise<LspClient> {
    const id = await proc.start(command, args, cwd);
    const client = new LspClient(id);
    await client.request('initialize', {
      processId: globalThis.process?.pid ?? null,
      clientInfo: { name: 'Nova IDE', version: '0.1.0' },
      rootUri: pathToUri(rootPath),
      rootPath,
      capabilities: {
        textDocument: {
          synchronization: { didSave: true },
          publishDiagnostics: { relatedInformation: true },
          completion: { completionItem: { snippetSupport: false, documentationFormat: ['markdown', 'plaintext'] } },
          hover: { contentFormat: ['markdown', 'plaintext'] },
          definition: {},
        },
      },
    });
    await client.notify('initialized', {});
    return client;
  }

  /* ---------- 消息分发（分帧由 FramedConnection 负责） ---------- */

  private dispatch(msg: {
    id?: number | string;
    method?: string;
    params?: unknown;
    result?: unknown;
    error?: { message?: string };
  }): void {
    if (msg.id !== undefined && msg.method !== undefined) {
      // 请求（服务器→客户端）：LSP MVP 仅回 method not found
      void this.send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
      return;
    }
    if (msg.id !== undefined) {
      const p = this.pending.get(msg.id as number);
      if (!p) return;
      this.pending.delete(msg.id as number);
      if (msg.error) p.reject(new Error(msg.error.message ?? 'LSP 错误'));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method) {
      const h = this.notifHandlers.get(msg.method);
      h?.(msg.params);
    }
  }

  private send(payload: unknown): Promise<void> {
    return this.conn.send(payload);
  }

  /* ---------- 公共 API ---------- */

  request<T = unknown>(method: string, params?: unknown): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      void this.send({ jsonrpc: '2.0', id, method, params }).catch((e) => {
        this.pending.delete(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      });
    });
  }

  notify(method: string, params?: unknown): Promise<void> {
    return this.send({ jsonrpc: '2.0', method, params });
  }

  onNotification(method: string, fn: (params: unknown) => void): void {
    this.notifHandlers.set(method, fn);
  }

  /* ---------- 文档同步 ---------- */

  didOpen(uri: string, languageId: string, text: string, version = 1): Promise<void> {
    return this.notify('textDocument/didOpen', {
      textDocument: { uri, languageId, version, text },
    });
  }

  didChange(uri: string, text: string, version: number): Promise<void> {
    return this.notify('textDocument/didChange', {
      textDocument: { uri, version },
      contentChanges: [{ text }],
    });
  }

  didClose(uri: string): Promise<void> {
    return this.notify('textDocument/didClose', { textDocument: { uri } });
  }

  completion(uri: string, line: number, character: number): Promise<unknown> {
    return this.request('textDocument/completion', {
      textDocument: { uri },
      position: { line, character },
    });
  }

  hover(uri: string, line: number, character: number): Promise<unknown> {
    return this.request('textDocument/hover', {
      textDocument: { uri },
      position: { line, character },
    });
  }

  definition(uri: string, line: number, character: number): Promise<unknown> {
    return this.request('textDocument/definition', {
      textDocument: { uri },
      position: { line, character },
    });
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    try {
      await this.request('shutdown', undefined);
      await this.notify('exit');
    } catch {
      /* 服务器可能已退出 */
    }
    await proc.stop(this.procId);
  }
}

/** Windows 路径 → file:// URI */
export function pathToUri(p: string): string {
  const norm = p.replace(/\\/g, '/');
  const withSlash = norm.startsWith('/') ? norm : `/${norm}`;
  return `file://${encodeURI(withSlash).replace(/#/g, '%23').replace(/\?/g, '%3F')}`;
}
