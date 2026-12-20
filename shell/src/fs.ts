/**
 * 文件系统访问：Tauri 自定义命令；纯浏览器调试时用内存 mock 工作区降级。
 */
export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface DirEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

/* ---------- 浏览器 mock（demo 工作区） ---------- */
const mockFiles = new Map<string, string>([
  [
    '/demo/README.md',
    '# Nova IDE Demo\n\n这是浏览器调试用的 mock 工作区。\n\n- 真实文件读写请在桌面应用中打开工作区\n',
  ],
  [
    '/demo/main.c',
    '#include <stdio.h>\n\nint main(void) {\n    printf("Hello, Nova!\\n");\n    return 0;\n}\n',
  ],
  ['/demo/app.py', 'def greet(name: str) -> str:\n    return f"Hello, {name}!"\n\n\nprint(greet("Nova"))\n'],
  [
    '/demo/hello.hello',
    '// Hello 语言示例（TextMate 高亮）\nfn greet(name) {\n  let msg = "Hello, " + name\n  print(msg)\n}\n\n# 关键字: fn let if else while return import true false\ngreet("Nova")\n',
  ],
  ['/demo/notes.xyz', '这个扩展名没有任何语言包 —— 应触发“安装语言包”提示。\n'],
]);

/** 浏览器调试：内嵌 Hello 语法（与 plugins/languages/nova-hello-lang 同步维护） */
const MOCK_GRAMMAR = `{
  "name": "Hello",
  "scopeName": "source.hello",
  "fileTypes": ["hello"],
  "patterns": [
    { "include": "#comment" },
    { "include": "#string" },
    { "include": "#number" },
    { "include": "#keyword" },
    { "include": "#function" }
  ],
  "repository": {
    "comment": {
      "patterns": [
        { "name": "comment.line.double-slash.hello", "match": "//.*$" },
        { "name": "comment.line.number-sign.hello", "match": "#.*$" }
      ]
    },
    "string": {
      "name": "string.quoted.double.hello",
      "begin": "\\"",
      "end": "\\"",
      "patterns": [{ "name": "constant.character.escape.hello", "match": "\\\\\\\\." }]
    },
    "number": { "name": "constant.numeric.hello", "match": "\\\\b\\\\d+(\\\\.\\\\d+)?\\\\b" },
    "keyword": { "name": "keyword.control.hello", "match": "\\\\b(fn|let|if|else|while|return|import|true|false)\\\\b" },
    "function": {
      "match": "\\\\b([a-zA-Z_][a-zA-Z0-9_]*)(?=\\\\()",
      "name": "entity.name.function.hello",
      "captures": { "1": { "name": "entity.name.function.hello" } }
    }
  }
}`;

async function mockInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  switch (cmd) {
    case 'pick_folder':
      return '/demo' as T;
    case 'read_dir': {
      const dir = String(args?.path ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
      const seen = new Set<string>();
      const out: DirEntry[] = [];
      for (const [p, content] of mockFiles) {
        if (!p.startsWith(dir + '/')) continue;
        const rest = p.slice(dir.length + 1);
        const seg = rest.split('/')[0];
        const full = `${dir}/${seg}`;
        if (seen.has(full)) continue;
        seen.add(full);
        const isDir = rest.includes('/');
        out.push({ name: seg, path: full, is_dir: isDir, size: isDir ? 0 : content.length });
      }
      out.sort((a, b) => Number(b.is_dir) - Number(a.is_dir) || a.name.localeCompare(b.name));
      return out as T;
    }
    case 'read_file': {
      const p = String(args?.path ?? '');
      if (p.endsWith('hello.tmLanguage.json')) return MOCK_GRAMMAR as T;
      if (p.endsWith('nova.plugin.json')) {
        return JSON.stringify({
          protocol: 1,
          id: 'nova.lang.hello',
          name: 'Hello 语言包（示例）',
          version: '0.1.0',
          engines: { nova: '>=0.1.0' },
          contributes: {
            languages: [
              { id: 'hello', extensions: ['.hello'], textmate: 'syntaxes/hello.tmLanguage.json' },
            ],
          },
          permissions: ['fs:read', 'ui'],
        }) as T;
      }
      if (!mockFiles.has(p)) throw new Error(`mock: 文件不存在 ${p}`);
      return mockFiles.get(p) as T;
    }
    case 'write_file':
      mockFiles.set(String(args?.path ?? ''), String(args?.content ?? ''));
      return undefined as T;
    default:
      throw new Error(`mock: 未知命令 ${cmd}`);
  }
}

export const fs = {
  pickFolder: () => invoke<string | null>('pick_folder'),
  readDir: (path: string) => invoke<DirEntry[]>('read_dir', { path }),
  readFile: (path: string) => invoke<string>('read_file', { path }),
  writeFile: (path: string, content: string) => invoke<void>('write_file', { path, content }),
};

function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  return isTauri ? tauriInvoke<T>(cmd, args) : mockInvoke<T>(cmd, args);
}
