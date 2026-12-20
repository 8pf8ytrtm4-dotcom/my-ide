/**
 * Monaco 初始化：worker 配置 + 三套主题（跟随 Nova CSS 变量）
 */
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
// package exports 把 "./*" 映射到 "esm/vs/*"，子路径不含 esm/vs 前缀
import TsWorker from 'monaco-editor/language/typescript/ts.worker?worker';

(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
  getWorker: (_label: string, moduleId: string) => {
    // JS/TS 语言特性（诊断/补全）需要 ts worker，其余走通用 editor worker
    if (/^(typescript|javascript)/.test(moduleId)) return new TsWorker();
    return new EditorWorker();
  },
};

/** Monaco 颜色只接受 #RRGGBB（禁 alpha/rgba），故用硬编码色板对齐三主题 */
export function registerNovaThemes(): void {
  const define = (
    id: string,
    c: {
      bg: string; fg: string; line: string; cursor: string; sel: string; border: string; num: string;
      rules: monaco.editor.ITokenThemeRule[];
    },
  ) =>
    monaco.editor.defineTheme(id, {
      base: 'vs',
      inherit: true,
      rules: c.rules,
      colors: {
        'editor.background': c.bg,
        'editor.foreground': c.fg,
        'editor.lineHighlightBackground': c.line,
        'editorLineNumber.foreground': c.num,
        'editorCursor.foreground': c.cursor,
        'editor.selectionBackground': c.sel,
        'editorWidget.background': c.bg,
        'editorWidget.border': c.border,
        'editorGroup.border': c.border,
      },
    });

  const darkRules: monaco.editor.ITokenThemeRule[] = [
    { token: 'comment', foreground: '6A9955', fontStyle: 'italic' },
    { token: 'string', foreground: 'CE9178' },
    { token: 'keyword', foreground: 'C586C0' },
    { token: 'constant.numeric', foreground: 'B5CEA8' },
    { token: 'constant.language', foreground: '569CD6' },
    { token: 'entity.name.function', foreground: 'DCDCAA' },
    { token: 'entity.name.type', foreground: '4EC9B0' },
    { token: 'variable', foreground: '9CDCFE' },
    { token: 'invalid', foreground: 'F44747' },
  ];
  const lightRules: monaco.editor.ITokenThemeRule[] = [
    { token: 'comment', foreground: '008000', fontStyle: 'italic' },
    { token: 'string', foreground: 'A31515' },
    { token: 'keyword', foreground: '0000FF' },
    { token: 'constant.numeric', foreground: '098658' },
    { token: 'constant.language', foreground: '0000FF' },
    { token: 'entity.name.function', foreground: '795E26' },
    { token: 'entity.name.type', foreground: '267F99' },
    { token: 'variable', foreground: '001080' },
    { token: 'invalid', foreground: 'E51400' },
  ];
  const hcRules: monaco.editor.ITokenThemeRule[] = [
    { token: 'comment', foreground: 'AAAAAA' },
    { token: 'string', foreground: '00FF7F' },
    { token: 'keyword', foreground: 'FFFF00', fontStyle: 'bold' },
    { token: 'constant.numeric', foreground: '00FFFF' },
    { token: 'entity.name.function', foreground: '00FFFF', fontStyle: 'bold' },
    { token: 'entity.name.type', foreground: 'FFFF00' },
    { token: 'variable', foreground: 'FFFFFF' },
    { token: 'invalid', foreground: 'FF4D4F' },
  ];

  define('nova-dark', {
    bg: '#141925', fg: '#e8ecf4', line: '#1b2130', cursor: '#4f8cff',
    sel: '#2b4a86', border: '#2b3140', num: '#6b7386', rules: darkRules,
  });
  define('nova-light', {
    bg: '#ffffff', fg: '#171c27', line: '#eef1f7', cursor: '#2f6fed',
    sel: '#a8c4f5', border: '#d5dae3', num: '#8a93a5', rules: lightRules,
  });
  define('nova-hc', {
    bg: '#000000', fg: '#ffffff', line: '#222222', cursor: '#ffff00',
    sel: '#3b3b00', border: '#ffffff', num: '#ffffff', rules: hcRules,
  });
}

export function themeFor(themeId: string): string {
  return themeId === 'light' ? 'nova-light' : themeId === 'hc' ? 'nova-hc' : 'nova-dark';
}

/** 后缀 → Monaco 语言 id（T5 语言包插件会接管完整映射） */
const EXT_LANG: Record<string, string> = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', tsx: 'typescript', json: 'json', css: 'css', scss: 'scss',
  html: 'html', htm: 'html', xml: 'xml', svg: 'xml', md: 'markdown',
  py: 'python', rb: 'ruby', go: 'go', rs: 'rust', java: 'java', c: 'c',
  h: 'c', cpp: 'cpp', hpp: 'cpp', cc: 'cpp', cs: 'csharp', php: 'php',
  sh: 'shell', bash: 'shell', ps1: 'powershell', bat: 'bat', cmd: 'bat',
  sql: 'sql', yml: 'yaml', yaml: 'yaml', toml: 'ini', ini: 'ini',
  lua: 'lua', pl: 'perl', r: 'r', kt: 'kotlin', swift: 'swift',
  dart: 'dart', ex: 'elixir', hs: 'haskell', clj: 'clojure', vue: 'html',
};

export function languageFor(fileName: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(fileName);
  return m ? (EXT_LANG[m[1].toLowerCase()] ?? 'plaintext') : 'plaintext';
}

export { monaco };

