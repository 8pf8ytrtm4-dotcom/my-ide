/**
 * 文档转换引擎（T11）：Markdown ↔ HTML（marked / turndown），输出独立文件不覆盖原文。
 */
import { marked } from 'marked';
import TurndownService from 'turndown';

export type DocTarget = 'html' | 'md';

const HTML_SHELL = (title: string, body: string) => `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { font-family: -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif; max-width: 860px;
         margin: 2rem auto; padding: 0 1.25rem; line-height: 1.7; color: #1f2328; }
  pre, code { background: #f6f8fa; border-radius: 6px; font-family: Consolas, monospace; }
  pre { padding: 12px; overflow-x: auto; }
  code { padding: 2px 5px; }
  pre code { padding: 0; }
  a { color: #0969da; }
  blockquote { border-left: 4px solid #d0d7de; margin: 0; padding: 2px 16px; color: #57606a; }
  table { border-collapse: collapse; } td, th { border: 1px solid #d0d7de; padding: 6px 12px; }
  h1, h2 { border-bottom: 1px solid #d0d7de; padding-bottom: .3em; }
</style>
</head>
<body>
${body}
</body>
</html>
`;

/** 源路径 → 目标路径与内容（.md→.html / .html→.md，其它后缀按目标补全） */
export function convertDoc(srcPath: string, content: string, target: DocTarget): { outPath: string; outContent: string } {
  const base = srcPath.replace(/\.[^.\\/]+$/, '');
  const dirSep = Math.max(srcPath.lastIndexOf('/'), srcPath.lastIndexOf('\\'));
  const fileName = srcPath.slice(dirSep + 1).replace(/\.[^.]+$/, '');
  if (target === 'html') {
    const body = marked.parse(content, { async: false }) as string;
    return { outPath: `${base}.html`, outContent: HTML_SHELL(fileName, body) };
  }
  const md = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' }).turndown(content);
  return { outPath: `${base}.md`, outContent: md };
}
