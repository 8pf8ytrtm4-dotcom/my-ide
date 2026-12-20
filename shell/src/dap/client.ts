/**
 * DAP 客户端（Debug Adapter Protocol over stdio，与 LSP 同构的 JSON-RPC 分帧）
 * 能力：initialize/launch/断点/继续/单步/调用栈/变量/求值
 */
import { proc } from '../ipc/proc';
import { FramedConnection } from '../ipc/framed';

export interface DapStackFrame {
  id: number;
  name: string;
  line: number;
  column: number;
}

export interface DapVariable {
  name: string;
  value: string;
  variablesReference: number;
}

export type DapEventType = 'stopped' | 'continued' | 'output' | 'exited' | 'terminated' | 'initialized';

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

export class DapClient {
  private conn!: FramedConnection;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private eventHandlers = new Map<string, Array<(body: Record<string, unknown>) => void>>();
  private disposed = false;

  private constructor(private readonly procId: number) {
    this.conn = new FramedConnection(
      (bytes) => proc.write(procId, bytes),
      (msg) => this.dispatch(msg),
    );
    proc.onData(procId, (stream, bytes) => {
      if (stream === 'stdout') this.conn.feed(bytes);
      else if (bytes.length) console.debug('[dap stderr]', new TextDecoder().decode(bytes).trimEnd());
    });
  }

  static async start(command: string, args: string[], cwd?: string): Promise<DapClient> {
    const id = await proc.start(command, args, cwd);
    return new DapClient(id);
  }

  private dispatch(msg: Record<string, unknown>): void {
    const type = msg.type as string;
    if (type === 'response') {
      const p = this.pending.get(msg.request_seq as number);
      if (!p) return;
      this.pending.delete(msg.request_seq as number);
      if (msg.success === false) p.reject(new Error(String((msg.body as { error?: { message?: string } })?.error?.message ?? msg.message ?? 'DAP 错误')));
      else p.resolve(msg.body);
    } else if (type === 'event') {
      const handlers = this.eventHandlers.get(msg.event as string);
      handlers?.forEach((h) => h((msg.body ?? {}) as Record<string, unknown>));
    }
    // request（adapter→client）：MVP 不支持，忽略
  }

  request<T = unknown>(command: string, params?: Record<string, unknown>): Promise<T> {
    const seq = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      // 超时兜底：适配器崩溃时不能让 UI 永远停在“启动中”
      const timer = setTimeout(() => {
        if (this.pending.delete(seq)) reject(new Error(`DAP ${command} 超时（15s 无响应）`));
      }, 15_000);
      this.pending.set(seq, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v as T);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      void this.conn.send({ seq, type: 'request', command, arguments: params }).catch((e) => {
        clearTimeout(timer);
        this.pending.delete(seq);
        reject(e instanceof Error ? e : new Error(String(e)));
      });
    });
  }

  onEvent(event: DapEventType, fn: (body: Record<string, unknown>) => void): void {
    const arr = this.eventHandlers.get(event) ?? [];
    arr.push(fn);
    this.eventHandlers.set(event, arr);
  }

  /* ---------- 便捷方法 ---------- */

  initialize(): Promise<Record<string, unknown>> {
    return this.request('initialize', {
      clientID: 'nova-ide',
      clientName: 'Nova IDE',
      adapterID: 'nova',
      linesStartAt1: true,
      columnsStartAt1: true,
      supportsVariableType: true,
    });
  }

  launch(program: string, cwd?: string): Promise<unknown> {
    return this.request('launch', { program, cwd, noDebug: false });
  }

  configurationDone(): Promise<unknown> {
    return this.request('configurationDone');
  }

  setBreakpoints(file: string, lines: number[]): Promise<{ breakpoints: Array<{ verified: boolean; line: number }> }> {
    return this.request('setBreakpoints', {
      source: { path: file },
      breakpoints: lines.map((line) => ({ line })),
      sourceModified: false,
    });
  }

  cont(threadId = 1): Promise<unknown> {
    return this.request('continue', { threadId });
  }

  next(threadId = 1): Promise<unknown> {
    return this.request('next', { threadId });
  }

  stepIn(threadId = 1): Promise<unknown> {
    return this.request('stepIn', { threadId });
  }

  stackTrace(threadId = 1): Promise<{ stackFrames: DapStackFrame[] }> {
    return this.request('stackTrace', { threadId, startFrame: 0, levels: 20 });
  }

  variables(reference: number): Promise<{ variables: DapVariable[] }> {
    return this.request('variables', { variablesReference: reference });
  }

  evaluate(expression: string, frameId?: number): Promise<{ result: string }> {
    return this.request('evaluate', { expression, frameId, context: 'repl' });
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    try {
      await this.request('disconnect', { restart: false });
    } catch {
      /* adapter 可能已退出 */
    }
    await proc.stop(this.procId);
  }
}
