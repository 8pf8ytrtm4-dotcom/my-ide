import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PRESETS,
  loadConfig,
  saveConfig,
  chatStream,
  DEFAULT_CONFIG,
  type AiConfig,
  type ChatMessage,
  type ProviderId,
} from '../ai/gateway';
import { indexWorkspace, isIndexed, retrieve, buildContext, type RagChunk } from '../ai/rag';
import type { useWorkspace } from '../useWorkspace';

type Workspace = ReturnType<typeof useWorkspace>;

const LS_MSGS = 'nova.ai.messages';

/** 侧栏 AI 助手视图：配置 + 流式对话 + 工作区 RAG 引用 */
export default function AiPanel({ ws }: { ws: Workspace }) {
  const [cfg, setCfg] = useState<AiConfig>(DEFAULT_CONFIG);
  const [showCfg, setShowCfg] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(LS_MSGS) ?? '[]') as ChatMessage[];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [useRag, setUseRag] = useState(true);
  const [citations, setCitations] = useState<RagChunk[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [indexedCount, setIndexedCount] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void loadConfig().then(setCfg);
  }, []);

  useEffect(() => {
    localStorage.setItem(LS_MSGS, JSON.stringify(messages.slice(-40)));
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  const applyPreset = (id: ProviderId) => {
    const p = PRESETS.find((x) => x.id === id)!;
    setCfg((c) => ({ ...c, provider: id, baseURL: p.baseURL || c.baseURL, model: p.model || c.model }));
  };

  const persist = useCallback(async (next: AiConfig) => {
    setCfg(next);
    await saveConfig(next);
  }, []);

  const reindex = useCallback(async () => {
    if (!ws.root) return;
    const n = await indexWorkspace(ws.root);
    setIndexedCount(n);
  }, [ws.root]);

  const send = useCallback(async () => {
    const q = input.trim();
    if (!q || streaming) return;
    setInput('');
    setErr(null);
    let ctxMsgs: ChatMessage[] = [...messages, { role: 'user', content: q }];
    if (useRag && ws.root) {
      try {
        if (!isIndexed(ws.root)) {
          const n = await indexWorkspace(ws.root);
          setIndexedCount(n);
        }
        const chunks = retrieve(q);
        setCitations(chunks);
        const ctx = buildContext(chunks);
        if (ctx) ctxMsgs = [{ role: 'system', content: ctx }, ...ctxMsgs];
      } catch (e) {
        console.warn('[nova] RAG 检索失败', e);
      }
    }
    const history = ctxMsgs;
    setMessages([...history, { role: 'assistant', content: '' }]);
    setStreaming(true);
    try {
      const system: ChatMessage = {
        role: 'system',
        content: '你是 Nova IDE 内置 AI 助手。回答简洁；代码放进代码块；引用了 RAG 上下文时给出 文件:行号。',
      };
      for await (const piece of chatStream(cfg, [system, ...history])) {
        setMessages((prev) => {
          const next = [...prev];
          const last = next[next.length - 1];
          next[next.length - 1] = { ...last, content: last.content + piece };
          return next;
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setErr(msg);
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        next[next.length - 1] = { ...last, content: (last.content || '（无回复）') + `\n⚠ ${msg}` };
        return next;
      });
    } finally {
      setStreaming(false);
    }
  }, [input, streaming, messages, useRag, ws.root, cfg]);

  const preset = PRESETS.find((p) => p.id === cfg.provider);
  const inputBox =
    'w-full rounded-md border border-[var(--border)] bg-transparent px-2 py-1 text-[12px] text-[var(--fg)] outline-none focus:border-[var(--accent)]';

  return (
    <div className="flex h-full flex-col">
      {/* 配置条 */}
      <div className="shrink-0 space-y-2 border-b border-[var(--border)] px-3 py-2">
        <div className="flex items-center gap-1.5">
          <select
            value={cfg.provider}
            onChange={(e) => applyPreset(e.target.value as ProviderId)}
            className={`${inputBox} min-w-0 flex-1`}
            title="AI Provider"
          >
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#0d1117]">
                {p.label}
              </option>
            ))}
          </select>
          <button
            onClick={() => setShowCfg((v) => !v)}
            className="transition-nova rounded-md border border-[var(--border)] px-1.5 py-1 text-[11px] hover:border-[var(--accent)]"
            title="配置"
          >
            ⚙
          </button>
        </div>
        {showCfg && (
          <div className="space-y-1.5">
            <input
              className={inputBox}
              placeholder={preset?.baseURL || 'Base URL（OpenAI 兼容）'}
              value={cfg.baseURL}
              onChange={(e) => setCfg({ ...cfg, baseURL: e.target.value })}
            />
            <input
              className={inputBox}
              type="password"
              placeholder="API Key（仅存本机）"
              value={cfg.apiKey}
              onChange={(e) => setCfg({ ...cfg, apiKey: e.target.value })}
            />
            <div className="flex gap-1.5">
              <input
                className={`${inputBox} min-w-0 flex-1`}
                placeholder="模型"
                value={cfg.model}
                onChange={(e) => setCfg({ ...cfg, model: e.target.value })}
              />
              <button
                onClick={() => void persist(cfg)}
                className="transition-nova rounded-md border border-[var(--border)] px-2 py-1 text-[11px] hover:border-[var(--accent)]"
              >
                保存
              </button>
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--fg-dim)]">
              <input
                type="checkbox"
                checked={cfg.inlineEnabled}
                onChange={(e) => void persist({ ...cfg, inlineEnabled: e.target.checked })}
              />
              编辑器行内补全（输入停顿后出 ghost text）
            </label>
          </div>
        )}
        <div className="flex items-center gap-2 text-[11px] text-[var(--fg-dim)]">
          <label className="flex cursor-pointer items-center gap-1">
            <input type="checkbox" checked={useRag} onChange={(e) => setUseRag(e.target.checked)} />
            引用工作区（RAG）
          </label>
          <button onClick={() => void reindex()} className="transition-nova rounded px-1 hover:bg-[var(--hover)]" title="重建索引">
            {indexedCount > 0 ? `索引 ${indexedCount} 文件` : '建索引'}
          </button>
          <button
            onClick={() => {
              setMessages([]);
              setCitations([]);
            }}
            className="transition-nova ml-auto rounded px-1 hover:bg-[var(--hover)]"
          >
            清空
          </button>
        </div>
      </div>

      {/* 消息流 */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2">
        {messages.length === 0 && (
          <div className="text-[11px] leading-5 text-[var(--fg-dim)]">
            问点什么——当前为{preset?.label}。勾选「引用工作区」后，会先在工作区做关键词检索并把相关片段注入上下文。
          </div>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={`whitespace-pre-wrap break-words rounded-lg px-2.5 py-1.5 text-[12px] leading-5 ${
              m.role === 'user'
                ? 'ml-6 bg-[var(--accent-soft)] text-[var(--fg)]'
                : 'mr-2 border border-[var(--border)] bg-[var(--hover)] text-[var(--fg)]'
            }`}
          >
            {m.content || (streaming && i === messages.length - 1 ? '…' : '')}
          </div>
        ))}
        {citations.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {citations.map((c, i) => (
              <button
                key={i}
                onClick={() => void ws.openFile(c.path)}
                className="transition-nova max-w-full truncate rounded-full border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--accent)] hover:border-[var(--accent)]"
                title={`${c.path}:${c.line}（评分 ${c.score}）`}
              >
                {c.path.split(/[\\/]/).pop()}:{c.line}
              </button>
            ))}
          </div>
        )}
        {err && <div className="text-[11px] text-[#f85149]">{err}</div>}
      </div>

      {/* 输入 */}
      <div className="shrink-0 border-t border-[var(--border)] p-2">
        <textarea
          className={`${inputBox} resize-none`}
          rows={3}
          placeholder="输入问题…（Enter 发送，Shift+Enter 换行）"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button
          onClick={() => void send()}
          disabled={streaming || !input.trim()}
          className="transition-nova mt-1.5 w-full rounded-md border border-[var(--border)] py-1 text-[12px] hover:border-[var(--accent)] disabled:opacity-40"
        >
          {streaming ? '生成中…' : '发送'}
        </button>
      </div>
    </div>
  );
}
