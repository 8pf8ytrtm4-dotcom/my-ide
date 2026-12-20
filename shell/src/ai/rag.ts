/**
 * 轻量 RAG（T8）：工作区关键词检索（TF 加权），无需 embedding API 即可工作。
 * [需核实] 向量检索（embeddings）留作后续升级，当前为词项重叠打分。
 */
import { fs } from '../fs';

export interface RagChunk {
  path: string;
  line: number;
  text: string;
  score: number;
}

const TEXT_EXT = new Set([
  'ts', 'tsx', 'js', 'jsx', 'json', 'md', 'txt', 'py', 'rs', 'go', 'java', 'c', 'h', 'cpp', 'hpp',
  'cs', 'php', 'rb', 'swift', 'kt', 'sh', 'bat', 'cmd', 'ps1', 'yml', 'yaml', 'toml', 'ini', 'css',
  'html', 'vue', 'sql', 'hello', 'xyz',
]);
const MAX_FILES = 120;
const MAX_FILE_SIZE = 64 * 1024;

interface IndexedFile {
  path: string;
  lines: string[];
}

let cache: { root: string; files: IndexedFile[] } | null = null;

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^\w一-鿿]+/)
    .filter((t) => t.length >= 2);
}

async function walk(root: string, out: IndexedFile[], depth = 0): Promise<void> {
  if (depth > 6 || out.length >= MAX_FILES) return;
  let entries: Awaited<ReturnType<typeof fs.readDir>>;
  try {
    entries = await fs.readDir(root);
  } catch {
    return;
  }
  for (const e of entries) {
    if (out.length >= MAX_FILES) return;
    if (e.is_dir) {
      if (/^(node_modules|target|\.git|dist|build)$/i.test(e.name)) continue;
      await walk(e.path, out, depth + 1);
    } else {
      const ext = e.name.includes('.') ? e.name.split('.').pop()!.toLowerCase() : '';
      if (!TEXT_EXT.has(ext) || e.size > MAX_FILE_SIZE) continue;
      try {
        const text = await fs.readFile(e.path);
        if (text.includes('\uFFFD')) continue; // 二进制
        out.push({ path: e.path, lines: text.split(/\r?\n/) });
      } catch {
        /* 读失败跳过 */
      }
    }
  }
}

/** 建立/刷新工作区索引，返回文件数 */
export async function indexWorkspace(root: string): Promise<number> {
  const files: IndexedFile[] = [];
  await walk(root, files);
  cache = { root, files };
  return files.length;
}

export function isIndexed(root: string): boolean {
  return cache?.root === root;
}

/** 检索与 query 最相关的 k 个片段（带起始行号） */
export function retrieve(query: string, k = 4): RagChunk[] {
  if (!cache) return [];
  const terms = tokenize(query);
  if (terms.length === 0) return [];
  const chunks: RagChunk[] = [];
  for (const f of cache.files) {
    // 以 12 行为一个滑窗
    for (let start = 0; start < f.lines.length; start += 12) {
      const window = f.lines.slice(start, start + 12).join('\n');
      const lower = window.toLowerCase();
      let score = 0;
      for (const t of terms) {
        const hits = lower.split(t).length - 1;
        if (hits > 0) score += hits * (t.length >= 4 ? 2 : 1);
      }
      if (score > 0) {
        chunks.push({
          path: f.path,
          line: start + 1,
          text: window.slice(0, 600),
          score,
        });
      }
    }
  }
  chunks.sort((a, b) => b.score - a.score);
  return chunks.slice(0, k);
}

/** 把检索结果拼成 system 上下文（带 file:line 引用） */
export function buildContext(chunks: RagChunk[]): string {
  if (chunks.length === 0) return '';
  const parts = chunks.map((c) => `文件 ${c.path}:${c.line}\n${c.text}`);
  return `以下是工作区中与问题最相关的代码/文本片段（RAG 检索）：\n\n${parts.join('\n\n---\n\n')}`;
}
