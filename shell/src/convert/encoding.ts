/**
 * 编码检测与转换（T11）：启发式检测（BOM → UTF-8 严格 → UTF-16 空字节 → GBK/Big5 乱码率）
 * 转换方向：任意编码 → UTF-8（IDE 标准）。反向（转 GBK 编码输出）需 iconv 类库，记 TODO。
 */
import { isTauri } from '../fs';

export type FileEncoding = 'UTF-8' | 'UTF-8 BOM' | 'UTF-16LE' | 'UTF-16BE' | 'GBK' | 'Big5' | '未知';

/** 读取文件原始字节（桌面端经 Rust read_file_b64） */
export async function readBytes(path: string): Promise<Uint8Array> {
  if (!isTauri) throw new Error('浏览器预览模式不支持字节读取');
  const { invoke } = await import('@tauri-apps/api/core');
  const b64 = await invoke<string>('read_file_b64', { path });
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function countReplacement(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 0xfffd) n++;
  return n;
}

/** 启发式编码检测（MVP：BOM / 严格 UTF-8 / 空字节分布 / 乱码率比较） */
export function detectEncoding(bytes: Uint8Array): FileEncoding {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'UTF-8 BOM';
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return 'UTF-16LE';
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return 'UTF-16BE';

  // 严格 UTF-8 解码（失败即非 UTF-8）
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return 'UTF-8';
  } catch {
    /* 继续启发式 */
  }

  // UTF-16 无 BOM：前 512 字节中零字节占比 >20%（ASCII 型文本的特征）
  const sample = bytes.subarray(0, 512);
  let zeros = 0;
  for (const b of sample) if (b === 0) zeros++;
  if (sample.length > 0 && zeros / sample.length > 0.2) {
    // 奇数位多为 0 → LE；偶数位多为 0 → BE
    let evenZero = 0;
    for (let i = 0; i < sample.length; i += 2) if (sample[i] === 0) evenZero++;
    return evenZero > sample.length / 4 ? 'UTF-16BE' : 'UTF-16LE';
  }

  // 中文环境默认候选：GBK vs Big5，按替换字符（乱码）率取胜者
  const gbk = new TextDecoder('gbk').decode(bytes);
  const big5 = new TextDecoder('big5').decode(bytes);
  const gbkBad = countReplacement(gbk);
  const big5Bad = countReplacement(big5);
  if (gbkBad === 0 && big5Bad === 0) return 'GBK'; // 两者都干净时按大陆默认
  if (gbkBad <= big5Bad) return 'GBK';
  return 'Big5';
}

const DECODER_LABEL: Record<string, string> = {
  'UTF-8': 'utf-8',
  'UTF-8 BOM': 'utf-8', // TextDecoder 默认剥离 BOM
  'UTF-16LE': 'utf-16le',
  'UTF-16BE': 'utf-16be',
  GBK: 'gbk',
  Big5: 'big5',
  未知: 'utf-8',
};

/** 按检测结果解码为字符串 */
export function decodeBytes(bytes: Uint8Array, enc: FileEncoding): string {
  return new TextDecoder(DECODER_LABEL[enc] ?? 'utf-8').decode(bytes);
}

/**
 * 把文件转码为 UTF-8（无 BOM）并写回原路径。
 * 返回 { from, changed }——已是 UTF-8 则不写盘。
 */
export async function convertFileToUtf8(path: string): Promise<{ from: FileEncoding; changed: boolean }> {
  const bytes = await readBytes(path);
  const from = detectEncoding(bytes);
  if (from === 'UTF-8') return { from, changed: false };
  const text = decodeBytes(bytes, from);
  const { fs } = await import('../fs');
  await fs.writeFile(path, text);
  return { from, changed: true };
}
