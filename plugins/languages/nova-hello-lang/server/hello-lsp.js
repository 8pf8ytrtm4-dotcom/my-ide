#!/usr/bin/env node
/**
 * Hello 语言演示 LSP 服务器（零依赖，Node 标准库实现 JSON-RPC 分帧）
 * 能力：诊断（TODO）、补全（关键字+函数）、悬停、跳转定义
 * 通过 nova.plugin.json 的 contributes.languages[].lsp 启动。
 */
'use strict';

let buffer = Buffer.alloc(0);
const docs = new Map(); // uri -> text

function send(msg) {
  const body = Buffer.from(JSON.stringify(msg), 'utf8');
  process.stdout.write(`Content-Length: ${body.length}\r\n\r\n`);
  process.stdout.write(body);
}

function reply(id, result) {
  send({ jsonrpc: '2.0', id, result });
}
function notify(method, params) {
  send({ jsonrpc: '2.0', method, params });
}

const KEYWORDS = ['fn', 'let', 'if', 'else', 'while', 'return', 'import', 'true', 'false'];

function functionsIn(text) {
  const out = [];
  const re = /\bfn\s+([A-Za-z_][A-Za-z0-9_]*)/g;
  let m;
  while ((m = re.exec(text))) out.push({ name: m[1], line: text.slice(0, m.index).split('\n').length - 1 });
  return out;
}

function wordAt(text, line, character) {
  const lines = text.split('\n');
  const l = lines[line] ?? '';
  let s = character;
  let e = character;
  const isWord = (c) => /[A-Za-z0-9_]/.test(c);
  while (s > 0 && isWord(l[s - 1])) s--;
  while (e < l.length && isWord(l[e])) e++;
  return { word: l.slice(s, e), lineText: l };
}

function validate(uri) {
  const text = docs.get(uri) ?? '';
  const diagnostics = [];
  const lines = text.split('\n');
  lines.forEach((lineText, i) => {
    if (/TODO/.test(lineText)) {
      diagnostics.push({
        range: { start: { line: i, character: 0 }, end: { line: i, character: lineText.length } },
        severity: 2,
        source: 'hello-lsp',
        message: 'TODO: 尚未完成的工作',
      });
    }
    if (/\?\?\?/.test(lineText)) {
      diagnostics.push({
        range: { start: { line: i, character: 0 }, end: { line: i, character: lineText.length } },
        severity: 1,
        source: 'hello-lsp',
        message: '未知语法标记 "???"',
      });
    }
  });
  notify('textDocument/publishDiagnostics', { uri, diagnostics });
}

function handle(method, id, params) {
  switch (method) {
    case 'initialize':
      reply(id, {
        capabilities: {
          textDocumentSync: 1, // Full
          completionProvider: { triggerCharacters: ['_'] },
          hoverProvider: true,
          definitionProvider: true,
        },
        serverInfo: { name: 'hello-lsp', version: '0.1.0' },
      });
      break;
    case 'initialized':
    case 'workspace/didChangeConfiguration':
      break;
    case 'textDocument/didOpen':
      docs.set(params.textDocument.uri, params.textDocument.text);
      validate(params.textDocument.uri);
      break;
    case 'textDocument/didChange':
      docs.set(params.textDocument.uri, params.contentChanges[0]?.text ?? '');
      validate(params.textDocument.uri);
      break;
    case 'textDocument/didClose':
      docs.delete(params.textDocument.uri);
      notify('textDocument/publishDiagnostics', { uri: params.textDocument.uri, diagnostics: [] });
      break;
    case 'textDocument/completion': {
      const text = docs.get(params.textDocument.uri) ?? '';
      const items = [
        ...KEYWORDS.map((k, i) => ({ label: k, kind: 14, detail: 'Hello 关键字' })),
        ...functionsIn(text).map((f) => ({ label: f.name, kind: 2, detail: `fn ${f.name}（本文件定义）` })),
      ];
      reply(id, { isIncomplete: false, items });
      break;
    }
    case 'textDocument/hover': {
      const text = docs.get(params.textDocument.uri) ?? '';
      const { word, lineText } = wordAt(text, params.position.line, params.position.character);
      if (!word) {
        reply(id, null);
        break;
      }
      if (KEYWORDS.includes(word)) {
        reply(id, { contents: { kind: 'markdown', value: `**关键字** \`${word}\`\n\nHello 语言保留字` } });
      } else if (new RegExp(`\\bfn\\s+${word}\\b`).test(text)) {
        reply(id, { contents: { kind: 'markdown', value: `**fn ${word}** — 本文件中定义的函数\n\n\`\`\`hello\n${lineText.trim()}\n\`\`\`` } });
      } else {
        reply(id, null);
      }
      break;
    }
    case 'textDocument/definition': {
      const text = docs.get(params.textDocument.uri) ?? '';
      const { word } = wordAt(text, params.position.line, params.position.character);
      const hit = functionsIn(text).find((f) => f.name === word);
      reply(id, hit ? { uri: params.textDocument.uri, range: { start: { line: hit.line, character: 0 }, end: { line: hit.line, character: 1 } } } : null);
      break;
    }
    case 'shutdown':
      reply(id, null);
      break;
    case 'exit':
      process.exit(0);
      break;
    default:
      if (id !== undefined) reply(id, null);
  }
}

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf('\r\n\r\n');
    if (headerEnd < 0) return;
    const header = buffer.subarray(0, headerEnd).toString('utf8');
    const m = /content-length:\s*(\d+)/i.exec(header);
    if (!m) {
      buffer = buffer.subarray(headerEnd + 4);
      continue;
    }
    const len = Number(m[1]);
    const bodyStart = headerEnd + 4;
    if (buffer.length < bodyStart + len) return;
    const body = buffer.subarray(bodyStart, bodyStart + len).toString('utf8');
    buffer = buffer.subarray(bodyStart + len);
    try {
      const msg = JSON.parse(body);
      handle(msg.method, msg.id, msg.params);
    } catch (e) {
      console.error('[hello-lsp] 解析失败', e);
    }
  }
});

process.stdin.on('end', () => process.exit(0));
