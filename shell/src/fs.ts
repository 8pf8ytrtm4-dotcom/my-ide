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
]);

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
