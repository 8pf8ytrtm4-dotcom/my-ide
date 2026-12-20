/**
 * TextMate 高亮管线：vscode-oniguruma(wasm) + vscode-textmate → monaco TokensProvider
 * 语法文件来自语言包插件（按需下载，不内置任何语言）。
 */
import * as monaco from 'monaco-editor';
import {
  Registry,
  parseRawGrammar,
  type IGrammar,
  type IRawGrammar,
  type StateStack,
} from 'vscode-textmate';
import { loadWASM, createOnigScanner, createOnigString } from 'vscode-oniguruma';
import onigWasmUrl from 'vscode-oniguruma/release/onig.wasm?url';

let wasmReady: Promise<void> | null = null;
function ensureWasm(): Promise<void> {
  if (!wasmReady) {
    wasmReady = (async () => {
      const resp = await fetch(onigWasmUrl);
      await loadWASM(await resp.arrayBuffer());
    })();
  }
  return wasmReady;
}

/** scopeName → 已解析语法（Registry 回调按 scopeName 取） */
const rawCache = new Map<string, IRawGrammar>();
let registry: Registry | null = null;

function ensureRegistry(): Registry {
  if (!registry) {
    registry = new Registry({
      onigLib: Promise.resolve({ createOnigScanner, createOnigString }),
      loadGrammar: async (scopeName) => rawCache.get(scopeName) ?? null,
    });
  }
  return registry;
}

/** 模型侧要求 state 为真值且带 clone()/equals()（monaco 会在适配层调用） */
interface TmState {
  stack: StateStack | null;
  clone(): TmState;
  equals(other: TmState): boolean;
}

function makeState(stack: StateStack | null): TmState {
  return {
    stack,
    clone: () => makeState(stack),
    equals: (other) => {
      if (!other) return false;
      if (stack === other.stack) return true;
      const a = stack as unknown as { equals?: (o: unknown) => boolean } | null;
      return a?.equals ? a.equals(other.stack) : false;
    },
  };
}

function makeProvider(grammar: IGrammar): monaco.languages.TokensProvider {
  return {
    getInitialState: () => makeState(null) as unknown as monaco.languages.IState,
    tokenize: (line: string, state: monaco.languages.IState) => {
      const st = state as unknown as TmState;
      const res = grammar.tokenizeLine(line, st.stack);
      return {
        // monaco 主题 trie 只按 '.' 走路径（不认空格链）→ 传最内层 scope，
        // 如 "keyword.control.hello" 命中主题规则 "keyword"
        tokens: res.tokens.map((t) => ({
          startIndex: t.startIndex,
          scopes: t.scopes[t.scopes.length - 1] ?? t.scopes[0],
        })),
        endState: makeState(res.ruleStack) as unknown as monaco.languages.IState,
      };
    },
  };
}

const wired = new Set<string>();

/**
 * 为某语言接线 TextMate：加载语法文本 → 解析 → 注册 monaco 语言与 tokenizer。
 * @param langId monaco 语言 id（与语言包 contributes.languages[].id 一致）
 * @param loadText 惰性读取 tmLanguage 文件（语言包插件根目录下）
 */
export async function ensureTextMate(
  langId: string,
  loadText: () => Promise<string>,
): Promise<void> {
  if (wired.has(langId)) return;
  wired.add(langId);
  try {
    await ensureWasm();
    const text = await loadText();
    const raw = parseRawGrammar(text, 'grammar.json');
    if (!raw.scopeName) throw new Error('语法缺少 scopeName');
    rawCache.set(raw.scopeName, raw);

    const grammar = await ensureRegistry().loadGrammar(raw.scopeName);
    if (!grammar) throw new Error(`语法加载失败: ${raw.scopeName}`);

    if (!monaco.languages.getLanguages().some((l) => l.id === langId)) {
      monaco.languages.register({ id: langId });
    }
    monaco.languages.setTokensProvider(langId, makeProvider(grammar));
  } catch (e) {
    wired.delete(langId); // 失败可重试
    throw e;
  }
}
