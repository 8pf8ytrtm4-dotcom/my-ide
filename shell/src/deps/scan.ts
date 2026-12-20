/**
 * 依赖清单扫描（T10）：识别工作区根目录的生态清单文件并解析依赖。
 * MVP：npm / pip / cargo / go / composer / gemfile / maven(count)。
 */
import { fs } from '../fs';

export type Eco = 'npm' | 'pip' | 'cargo' | 'go' | 'composer' | 'ruby' | 'java';

export interface DepEntry {
  name: string;
  spec: string;
}

export interface DepManifest {
  /** 清单文件名 */
  file: string;
  path: string;
  eco: Eco;
  deps: DepEntry[];
  /** 在终端执行的拉取命令 */
  installCmd: string;
}

const ECO_LABEL: Record<Eco, string> = {
  npm: 'npm',
  pip: 'pip',
  cargo: 'Cargo',
  go: 'Go',
  composer: 'Composer',
  ruby: 'Bundler',
  java: 'Maven',
};

export function ecoLabel(eco: Eco): string {
  return ECO_LABEL[eco];
}

/** 解析 package.json 的 dependencies + devDependencies */
function parsePackageJson(text: string): DepEntry[] {
  try {
    const j = JSON.parse(text) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    return Object.entries({ ...j.dependencies, ...j.devDependencies }).map(([name, spec]) => ({ name, spec }));
  } catch {
    return [];
  }
}

/** requirements.txt：忽略注释/空行/-r 等选项行 */
function parseRequirements(text: string): DepEntry[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('-'))
    .map((l) => {
      const m = /^([A-Za-z0-9_.\-\[\]]+)\s*(.*)$/.exec(l);
      return m ? { name: m[1], spec: m[2] || '*' } : null;
    })
    .filter((x): x is DepEntry => x !== null);
}

/** Cargo.toml [dependencies]/[dev-dependencies] 段的 key（值取行内剩余） */
function parseCargoToml(text: string): DepEntry[] {
  const deps: DepEntry[] = [];
  let inSection = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const sec = /^\[([^\]]+)\]$/.exec(line);
    if (sec) {
      inSection = sec[1] === 'dependencies' || sec[1] === 'dev-dependencies';
      continue;
    }
    if (!inSection || !line || line.startsWith('#')) continue;
    const m = /^([A-Za-z0-9_.\-]+)\s*=\s*(.+)$/.exec(line);
    if (m) deps.push({ name: m[1], spec: m[2].replace(/^["']|["']$/g, '').slice(0, 40) });
  }
  return deps;
}

/** go.mod 的 require 块（单行与块两种写法） */
function parseGoMod(text: string): DepEntry[] {
  const deps: DepEntry[] = [];
  let inBlock = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('require (')) {
      inBlock = true;
      continue;
    }
    if (inBlock && line === ')') {
      inBlock = false;
      continue;
    }
    const single = /^require\s+(\S+)\s+(.+)$/.exec(line);
    if (single) {
      deps.push({ name: single[1], spec: single[2] });
      continue;
    }
    if (inBlock && line && !line.startsWith('//')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 2) deps.push({ name: parts[0], spec: parts[1] });
    }
  }
  return deps;
}

/** composer.json 的 require（排除 php/platform） */
function parseComposer(text: string): DepEntry[] {
  try {
    const j = JSON.parse(text) as { require?: Record<string, string> };
    return Object.entries(j.require ?? {})
      .filter(([n]) => n !== 'php' && !n.includes('/'))
      .map(([name, spec]) => ({ name, spec }));
  } catch {
    return [];
  }
}

/** Gemfile 的 gem 行 */
function parseGemfile(text: string): DepEntry[] {
  return text
    .split(/\r?\n/)
    .map((l) => /^\s*gem\s+["']([^"']+)["']\s*(?:,\s*["']([^"']+)["'])?/.exec(l))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ name: m[1], spec: m[2] ?? '*' }));
}

/** pom.xml 的 dependency 块（groupId:artifactId@version 简化展示） */
function parsePom(text: string): DepEntry[] {
  const deps: DepEntry[] = [];
  const re = /<dependency>([\s\S]*?)<\/dependency>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const block = m[1];
    const g = /<groupId>([^<]+)<\/groupId>/.exec(block)?.[1] ?? '';
    const a = /<artifactId>([^<]+)<\/artifactId>/.exec(block)?.[1] ?? '';
    const v = /<version>([^<]+)<\/version>/.exec(block)?.[1] ?? '*';
    if (a) deps.push({ name: g ? `${g}:${a}` : a, spec: v });
  }
  return deps;
}

interface Candidate {
  file: string;
  eco: Eco;
  installCmd: string;
  parse: (text: string) => DepEntry[];
}

const CANDIDATES: Candidate[] = [
  { file: 'package.json', eco: 'npm', installCmd: 'npm install', parse: parsePackageJson },
  { file: 'requirements.txt', eco: 'pip', installCmd: 'pip install -r requirements.txt', parse: parseRequirements },
  { file: 'Cargo.toml', eco: 'cargo', installCmd: 'cargo fetch', parse: parseCargoToml },
  { file: 'go.mod', eco: 'go', installCmd: 'go mod download', parse: parseGoMod },
  { file: 'composer.json', eco: 'composer', installCmd: 'composer install', parse: parseComposer },
  { file: 'Gemfile', eco: 'ruby', installCmd: 'bundle install', parse: parseGemfile },
  { file: 'pom.xml', eco: 'java', installCmd: 'mvn -q dependency:resolve', parse: parsePom },
];

/** 扫描工作区根目录的依赖清单（仅根一层，MVP） */
export async function scanDependencies(root: string): Promise<DepManifest[]> {
  const out: DepManifest[] = [];
  for (const c of CANDIDATES) {
    const path = `${root}/${c.file}`;
    try {
      const text = await fs.readFile(path);
      out.push({ file: c.file, path, eco: c.eco, deps: c.parse(text), installCmd: c.installCmd });
    } catch {
      /* 不存在则跳过 */
    }
  }
  return out;
}
