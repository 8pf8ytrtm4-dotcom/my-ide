/**
 * JSON-RPC 分帧连接（Content-Length），LSP/DAP 共用
 */
export class FramedConnection {
  private buffer = new Uint8Array(0);
  private decoder = new TextDecoder();

  constructor(
    private readonly writeBytes: (bytes: Uint8Array) => Promise<void>,
    private readonly onMessage: (msg: Record<string, unknown>) => void,
  ) {}

  feed(bytes: Uint8Array): void {
    const merged = new Uint8Array(this.buffer.length + bytes.length);
    merged.set(this.buffer);
    merged.set(bytes, this.buffer.length);
    this.buffer = merged;

    for (;;) {
      const headerEnd = indexOfCrlfCrlf(this.buffer);
      if (headerEnd < 0) return;
      const header = this.decoder.decode(this.buffer.subarray(0, headerEnd));
      const m = /content-length:\s*(\d+)/i.exec(header);
      if (!m) {
        this.buffer = this.buffer.subarray(headerEnd + 4);
        continue;
      }
      const len = Number(m[1]);
      const bodyStart = headerEnd + 4;
      if (this.buffer.length < bodyStart + len) return;
      const body = this.decoder.decode(this.buffer.subarray(bodyStart, bodyStart + len));
      this.buffer = this.buffer.subarray(bodyStart + len);
      try {
        this.onMessage(JSON.parse(body) as Record<string, unknown>);
      } catch {
        /* 忽略坏帧 */
      }
    }
  }

  async send(msg: unknown): Promise<void> {
    const json = JSON.stringify(msg);
    const bytes = new TextEncoder().encode(json);
    const head = new TextEncoder().encode(`Content-Length: ${bytes.length}\r\n\r\n`);
    const full = new Uint8Array(head.length + bytes.length);
    full.set(head);
    full.set(bytes, head.length);
    await this.writeBytes(full);
  }
}

function indexOfCrlfCrlf(buf: Uint8Array): number {
  for (let i = 0; i + 3 < buf.length; i++) {
    if (buf[i] === 13 && buf[i + 1] === 10 && buf[i + 2] === 13 && buf[i + 3] === 10) return i;
  }
  return -1;
}
