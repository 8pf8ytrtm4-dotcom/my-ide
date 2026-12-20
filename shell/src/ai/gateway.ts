/**
 * AI 网关（T8）：统一 OpenAI 兼容协议（OpenAI/DeepSeek/Ollama/自定义）+ 演示模式。
 * 配置持久化：桌面端 %APPDATA%/NovaIDE/ai.json，浏览器降级 localStorage。
 */
import { isTauri } from '../fs';

export type ProviderId = 'mock' | 'openai' | 'deepseek' | 'ollama' | 'custom';

export interface AiConfig {
  provider: ProviderId;
  baseURL: string;
  apiKey: string;
  model: string;
  temperature: number;
  /** 行内补全开关 */
  inlineEnabled: boolean;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ProviderPreset {
  id: ProviderId;
  label: string;
  baseURL: string;
  model: string;
  needKey: boolean;
}

export const PRESETS: ProviderPreset[] = [
  { id: 'mock', label: '演示（离线，无需密钥）', baseURL: '', model: 'nova-demo', needKey: false },
  { id: 'openai', label: 'OpenAI', baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needKey: true },
  { id: 'deepseek', label: 'DeepSeek', baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat', needKey: true },
  { id: 'ollama', label: 'Ollama（本地）', baseURL: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b', needKey: false },
  { id: 'custom', label: '自定义（OpenAI 兼容）', baseURL: '', model: '', needKey: false },
];

export const DEFAULT_CONFIG: AiConfig = {
  provider: 'mock',
  baseURL: '',
  apiKey: '',
  model: 'nova-demo',
  temperature: 0.7,
  inlineEnabled: true,
};

const LS_KEY = 'nova.ai.config';

/** 当前生效配置（load/save 后自动更新，行内补全等模块直接读取） */
let current: AiConfig = { ...DEFAULT_CONFIG };
export function getConfig(): AiConfig {
  return current;
}
export function setConfig(cfg: AiConfig): void {
  current = cfg;
}

function configPath(): Promise<string | null> {
  if (!isTauri) return Promise.resolve(null);
  return import('@tauri-apps/api/core').then((m) =>
    m.invoke<string | null>('nova_config_dir').then((dir) => (dir ? `${dir}/ai.json` : null)),
  );
}

/** 读取 AI 配置（桌面 JSON 文件 → 浏览器 localStorage → 默认值） */
export async function loadConfig(): Promise<AiConfig> {
  try {
    const p = await configPath();
    if (p) {
      const { fs } = await import('../fs');
      const text = await fs.readFile(p);
      if (text) {
        current = { ...DEFAULT_CONFIG, ...(JSON.parse(text) as Partial<AiConfig>) };
        return current;
      }
    }
  } catch {
    /* 无配置文件：走默认 */
  }
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      current = { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<AiConfig>) };
      return current;
    }
  } catch {
    /* 忽略损坏的本地配置 */
  }
  current = { ...DEFAULT_CONFIG };
  return current;
}

/** 保存 AI 配置 */
export async function saveConfig(cfg: AiConfig): Promise<void> {
  current = cfg;
  try {
    const p = await configPath();
    if (p) {
      const { fs } = await import('../fs');
      await fs.writeFile(p, JSON.stringify(cfg, null, 2));
      return;
    }
  } catch {
    /* 桌面写失败则回落 localStorage */
  }
  localStorage.setItem(LS_KEY, JSON.stringify(cfg));
}

function resolveEndpoint(cfg: AiConfig): string {
  const base = (cfg.baseURL || PRESETS.find((p) => p.id === cfg.provider)?.baseURL || '').replace(/\/+$/, '');
  return `${base}/chat/completions`;
}

/** 演示模式：离线流式回复（回声 + 固定文风，供 E2E/无密钥体验） */
async function* mockStream(messages: ChatMessage[]): AsyncGenerator<string> {
  const last = messages.filter((m) => m.role === 'user').pop()?.content ?? '';
  const ctx = messages.filter((m) => m.role === 'system').length;
  const reply =
    `【演示模式·离线回复】共收到 ${messages.length} 条消息（含 ${ctx} 条系统上下文）。\n` +
    `你问：${last.slice(0, 120)}\n\n` +
    `接入真实模型：侧栏「AI 助手」顶部选择 OpenAI / DeepSeek / Ollama 并填入密钥即可（配置存于本机，不上传）。`;
  for (const ch of reply.match(/[\s\S]{1,6}/g) ?? []) {
    await new Promise((r) => setTimeout(r, 12));
    yield ch;
  }
}

/**
 * 流式对话：按 SSE 增量返回文本。
 * [需核实] 真实 provider（OpenAI/DeepSeek/Ollama）代码路径就绪，需真实密钥/本地服务验证；
 * Ollama 默认 CORS 不放行非 localhost 来源，需 OLLAMA_ORIGINS。
 */
export async function* chatStream(cfg: AiConfig, messages: ChatMessage[]): AsyncGenerator<string> {
  if (cfg.provider === 'mock') {
    yield* mockStream(messages);
    return;
  }
  const res = await fetch(resolveEndpoint(cfg), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
    },
    body: JSON.stringify({
      model: cfg.model,
      messages,
      temperature: cfg.temperature,
      stream: true,
    }),
  });
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => '');
    throw new Error(`AI 请求失败 HTTP ${res.status}: ${detail.slice(0, 300)}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const payload = t.slice(5).trim();
      if (payload === '[DONE]') return;
      try {
        const delta = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string } }> };
        const piece = delta.choices?.[0]?.delta?.content;
        if (piece) yield piece;
      } catch {
        /* 心跳/无关行，忽略 */
      }
    }
  }
}

/** 非流式单次补全（行内补全用），返回空串表示不可用 */
export async function completeOnce(cfg: AiConfig, messages: ChatMessage[], maxTokens = 120): Promise<string> {
  if (cfg.provider === 'mock') {
    // 演示模式：给一段示意性补全
    await new Promise((r) => setTimeout(r, 150));
    return ' /* TODO: AI 补全（演示模式示意） */';
  }
  const base = (cfg.baseURL || PRESETS.find((p) => p.id === cfg.provider)?.baseURL || '').replace(/\/+$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
    },
    body: JSON.stringify({ model: cfg.model, messages, temperature: 0.2, max_tokens: maxTokens, stream: false }),
  });
  if (!res.ok) return '';
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content ?? '';
}
