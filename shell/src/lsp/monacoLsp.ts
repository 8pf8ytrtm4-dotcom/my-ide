/**
 * LSP ↔ Monaco 接线：补全 / 悬停 / 跳转定义 / 诊断
 * 每个语言一个客户端；模型打开/变更同步到服务器。
 */
import * as monaco from 'monaco-editor';
import { LspClient } from './client';
import type { LangHit } from '../langs/registry';

interface Wired {
  client: LspClient;
  opened: Set<string>; // 已 didOpen 的 uri
}

const wired = new Map<string, Wired>(); // langId → wired

export function lspClientFor(langId: string): LspClient | undefined {
  return wired.get(langId)?.client;
}

/** 启动语言服务器并注册 monaco providers（幂等） */
export async function ensureLsp(hit: LangHit, langId: string, workspaceRoot: string | null): Promise<void> {
  if (wired.has(langId) || !hit.lsp) return;
  const command = hit.lsp.command;
  const args = (hit.lsp.args ?? []).map((a) => a.replace(/\$\{pluginRoot\}/g, hit.pluginRoot));
  const client = await LspClient.start(command, args, workspaceRoot ?? hit.pluginRoot, workspaceRoot ?? hit.pluginRoot);
  const w: Wired = { client, opened: new Set() };
  wired.set(langId, w);

  // 诊断推送
  client.onNotification('textDocument/publishDiagnostics', (params) => {
    const p = params as { uri: string; diagnostics: LspDiag[] };
    const model = monaco.editor.getModels().find((m) => m.uri.toString() === p.uri);
    if (!model) return;
    monaco.editor.setModelMarkers(
      model,
      'lsp',
      p.diagnostics.map((d) => ({
        startLineNumber: d.range.start.line + 1,
        startColumn: d.range.start.character + 1,
        endLineNumber: d.range.end.line + 1,
        endColumn: d.range.end.character + 1,
        message: d.message,
        severity: d.severity === 1 ? monaco.MarkerSeverity.Error
          : d.severity === 2 ? monaco.MarkerSeverity.Warning
          : d.severity === 3 ? monaco.MarkerSeverity.Info
          : monaco.MarkerSeverity.Hint,
        source: 'LSP',
      })),
    );
  });

  /* ---------- 补全 ---------- */
  monaco.languages.registerCompletionItemProvider(langId, {
    triggerCharacters: ['_', '.'],
    provideCompletionItems: async (model, position) => {
      const res = (await client.completion(
        model.uri.toString(),
        position.lineNumber - 1,
        position.column - 1,
      )) as LspCompletionResult | LspCompletionItem[] | null;
      const items = Array.isArray(res) ? res : (res?.items ?? []);
      const word = model.getWordUntilPosition(position);
      const range: monaco.IRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      return {
        incomplete: false,
        suggestions: items.map((it) => ({
          label: it.label,
          kind: lspKindToMonaco(it.kind),
          insertText: it.insertText ?? it.label,
          detail: it.detail,
          documentation: it.documentation
            ? { value: typeof it.documentation === 'string' ? it.documentation : it.documentation.value ?? '' }
            : undefined,
          range,
        })),
      };
    },
  });

  /* ---------- 悬停 ---------- */
  monaco.languages.registerHoverProvider(langId, {
    provideHover: async (model, position) => {
      const res = (await client.hover(
        model.uri.toString(),
        position.lineNumber - 1,
        position.column - 1,
      )) as { contents?: unknown } | null;
      if (!res?.contents) return null;
      const contents = Array.isArray(res.contents) ? res.contents : [res.contents];
      const texts = contents
        .map((c) => (typeof c === 'string' ? c : (c as { value?: string })?.value ?? ''))
        .filter(Boolean);
      if (!texts.length) return null;
      return { contents: texts.map((value) => ({ value })) };
    },
  });

  /* ---------- 跳转定义 ---------- */
  monaco.languages.registerDefinitionProvider(langId, {
    provideDefinition: async (model, position) => {
      const res = await client.definition(
        model.uri.toString(),
        position.lineNumber - 1,
        position.column - 1,
      );
      const locs = Array.isArray(res) ? res : res ? [res] : [];
      return locs.map((l: { uri: string; range: LspRange }) => ({
        uri: monaco.Uri.parse(l.uri),
        range: {
          startLineNumber: l.range.start.line + 1,
          startColumn: l.range.start.character + 1,
          endLineNumber: l.range.end.line + 1,
          endColumn: l.range.end.character + 1,
        },
      }));
    },
  });

  // 已存在的同语言模型补 didOpen
  for (const m of monaco.editor.getModels()) {
    if (m.getLanguageId() === langId) await attachModel(m, w);
  }
}

/** 模型打开/变更同步（MonacoHost 挂载模型后调用） */
export async function attachModelIfLsp(model: monaco.editor.ITextModel): Promise<void> {
  const w = wired.get(model.getLanguageId());
  if (!w) return;
  await attachModel(model, w);
}

async function attachModel(model: monaco.editor.ITextModel, w: Wired): Promise<void> {
  const uri = model.uri.toString();
  if (!w.opened.has(uri)) {
    w.opened.add(uri);
    await w.client.didOpen(uri, model.getLanguageId(), model.getValue());
    model.onDidChangeContent(() => {
      void w.client.didChange(uri, model.getValue(), model.getVersionId());
    });
  }
}

/* ---------- 类型 ---------- */

interface LspRange {
  start: { line: number; character: number };
  end: { line: number; character: number };
}
interface LspDiag {
  range: LspRange;
  severity?: number;
  message: string;
}
interface LspCompletionItem {
  label: string;
  kind?: number;
  detail?: string;
  insertText?: string;
  documentation?: string | { value?: string };
}
interface LspCompletionResult {
  items: LspCompletionItem[];
}

function lspKindToMonaco(kind?: number): monaco.languages.CompletionItemKind {
  const K = monaco.languages.CompletionItemKind;
  switch (kind) {
    case 1: return K.Method;      // Method
    case 2: return K.Function;    // Function
    case 3: return K.Constructor;
    case 4: return K.Field;
    case 5: return K.Variable;
    case 6: return K.Class;
    case 7: return K.Interface;
    case 8: return K.Module;
    case 9: return K.Property;
    case 10: return K.Unit;
    case 11: return K.Value;
    case 12: return K.Enum;
    case 13: return K.Keyword;
    case 14: return K.Snippet;
    case 15: return K.Color;
    case 16: return K.File;
    case 17: return K.Reference;
    case 18: return K.Folder;
    case 21: return K.Struct;
    case 22: return K.Event;
    case 23: return K.Operator;
    case 24: return K.TypeParameter;
    default: return K.Text;
  }
}

export { LspClient };
