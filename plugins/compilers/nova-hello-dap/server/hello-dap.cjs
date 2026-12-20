#!/usr/bin/env node
/**
 * Hello 语言 DAP 演示适配器（零依赖，Node 标准库实现）
 * 语义：行级步进 + 断点 + let 绑定的朴素捕获——演示调试管线，不做完整解释执行。
 * 支持的 DAP 请求：initialize/launch/setBreakpoints/configurationDone/
 *                 continue/next/stepIn/stackTrace/variables/evaluate/disconnect
 */
'use strict';

const fs = require('fs');

let buffer = Buffer.alloc(0);
let seq = 0;

function send(msg) {
  msg.seq = ++seq;
  msg.type = msg.type || (msg.event ? 'event' : 'response');
  const body = Buffer.from(JSON.stringify(msg), 'utf8');
  process.stdout.write(`Content-Length: ${body.length}\r\n\r\n`);
  process.stdout.write(body);
}
const respond = (requestSeq, command, body, success = true) =>
  send({ type: 'response', request_seq: requestSeq, success, command, body });
const event = (name, body) => send({ type: 'event', event: name, body });

/* ---------- 会话状态 ---------- */
const S = {
  program: '',
  lines: [],
  exec: [], // 可执行行号（0 基）
  cursor: -1, // exec 下标
  breakpoints: new Set(), // 1 基
  bindings: {}, // let 捕获
  fnName: 'main',
};

function isExecutable(text) {
  const t = text.trim();
  return t.length > 0 && !t.startsWith('//') && !t.startsWith('#');
}

function loadProgram(program) {
  S.program = program;
  S.lines = fs.readFileSync(program, 'utf8').split('\n');
  S.exec = S.lines.map((t, i) => (isExecutable(t) ? i : -1)).filter((i) => i >= 0);
  S.cursor = -1;
  S.bindings = {};
  S.fnName = 'main';
}

function updateContext() {
  if (S.cursor < 0 || S.cursor >= S.exec.length) return;
  const lineNo = S.exec[S.cursor];
  // 最近的 fn 定义
  for (let i = lineNo; i >= 0; i--) {
    const m = /\bfn\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(S.lines[i] ?? '');
    if (m) { S.fnName = m[1]; break; }
  }
  // 朴素捕获 let 绑定（字面量/已知拼接）
  const lm = /^\s*let\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*$/.exec(S.lines[lineNo] ?? '');
  if (lm) {
    const [, name, rhs] = lm;
    const strLit = /^"(.*)"$/.exec(rhs);
    if (strLit) S.bindings[name] = strLit[1];
    else if (/^-?\d+(\.\d+)?$/.test(rhs)) S.bindings[name] = rhs;
    else {
      // 尝试 "a" + b 形式的朴素求值
      const parts = rhs.split('+').map((p) => p.trim());
      let out = '';
      let ok = true;
      for (const p of parts) {
        const lit = /^"(.*)"$/.exec(p);
        if (lit) out += lit[1];
        else if (p in S.bindings) out += S.bindings[p];
        else { ok = false; break; }
      }
      S.bindings[name] = ok ? out : `<未求值: ${rhs}>`;
    }
  }
}

function stopped(reason) {
  updateContext();
  const line = S.cursor >= 0 && S.cursor < S.exec.length ? S.exec[S.cursor] + 1 : 1;
  event('stopped', { reason, threadId: 1, allThreadsStopped: true, description: `${reason} @ 第 ${line} 行` });
}

function terminate(output) {
  if (output) event('output', { category: 'stdout', output });
  event('terminated', {});
}

function nextExecutableFrom(idx) {
  // idx: 当前 exec 下标；返回下一个断点（或 -1 表示跑完）
  for (let i = idx + 1; i < S.exec.length; i++) {
    if (S.breakpoints.has(S.exec[i] + 1)) return i;
  }
  return -1;
}

/* ---------- 请求处理 ---------- */
function handle(requestSeq, command, args) {
  switch (command) {
    case 'initialize':
      respond(requestSeq, command, {
        supportsConfigurationDoneRequest: true,
        supportsTerminateRequest: true,
        supportsStepBack: false,
        supportsRestartRequest: false,
        adapterID: 'nova-hello-demo',
      });
      break;
    case 'launch':
      try {
        loadProgram(args.program);
        respond(requestSeq, command, {});
      } catch (e) {
        respond(requestSeq, command, { error: { format: String(e) } }, false);
      }
      break;
    case 'setBreakpoints': {
      const lines = (args.breakpoints ?? []).map((b) => b.line);
      S.breakpoints = new Set(lines);
      respond(requestSeq, command, {
        breakpoints: lines.map((line) => ({ verified: S.exec.includes(line - 1), line })),
      });
      break;
    }
    case 'configurationDone':
      respond(requestSeq, command, {});
      // 停在第一个断点或入口
      if (S.exec.length === 0) terminate('（无可执行行）');
      else {
        const bpIdx = S.exec.findIndex((l) => S.breakpoints.has(l + 1));
        S.cursor = bpIdx >= 0 ? bpIdx : 0;
        stopped(bpIdx >= 0 ? 'breakpoint' : 'entry');
      }
      break;
    case 'continue': {
      respond(requestSeq, command, { allThreadsContinued: true });
      const next = nextExecutableFrom(S.cursor);
      if (next < 0) terminate('（运行到程序末尾）');
      else { S.cursor = next; stopped('breakpoint'); }
      break;
    }
    case 'next':
    case 'stepIn': {
      respond(requestSeq, command, {});
      if (S.cursor + 1 >= S.exec.length) terminate('（单步到程序末尾）');
      else { S.cursor = S.cursor + 1; stopped('step'); }
      break;
    }
    case 'stackTrace':
      respond(requestSeq, command, {
        stackFrames: [
          {
            id: 1,
            name: S.fnName,
            line: S.cursor >= 0 && S.cursor < S.exec.length ? S.exec[S.cursor] + 1 : 1,
            column: 1,
            source: { name: S.program.split(/[\\/]/).pop(), path: S.program },
          },
        ],
        totalFrames: 1,
      });
      break;
    case 'variables':
      respond(requestSeq, command, {
        variables: Object.entries(S.bindings).map(([name, value]) => ({
          name, value: typeof value === 'string' ? `"${value}"` : String(value), variablesReference: 0,
        })),
      });
      break;
    case 'evaluate':
      respond(requestSeq, command, {
        result: String(S.bindings[args.expression] ?? `<无此绑定: ${args.expression}>`),
        variablesReference: 0,
      });
      break;
    case 'threads':
      respond(requestSeq, command, { threads: [{ id: 1, name: 'main' }] });
      break;
    case 'disconnect':
    case 'terminate':
      respond(requestSeq, command, {});
      event('terminated', {});
      setTimeout(() => process.exit(0), 50);
      break;
    default:
      respond(requestSeq, command, {}, true); // 未知请求回空成功（保持兼容）
  }
}

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf('\r\n\r\n');
    if (headerEnd < 0) return;
    const header = buffer.subarray(0, headerEnd).toString('utf8');
    const m = /content-length:\s*(\d+)/i.exec(header);
    if (!m) { buffer = buffer.subarray(headerEnd + 4); continue; }
    const len = Number(m[1]);
    const bodyStart = headerEnd + 4;
    if (buffer.length < bodyStart + len) return;
    const body = buffer.subarray(bodyStart, bodyStart + len).toString('utf8');
    buffer = buffer.subarray(bodyStart + len);
    try {
      const msg = JSON.parse(body);
      if (msg.type === 'request') handle(msg.seq, msg.command, msg.arguments ?? {});
    } catch (e) {
      console.error('[hello-dap] 解析失败', e);
    }
  }
});
process.stdin.on('end', () => process.exit(0));
