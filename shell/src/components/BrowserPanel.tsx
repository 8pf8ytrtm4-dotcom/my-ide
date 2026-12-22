import { useRef, useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';

/** 常用题库/在线评测快捷入口 */
const PRESETS: { name: string; url: string }[] = [
  { name: '洛谷', url: 'https://www.luogu.com.cn' },
  { name: 'Codeforces', url: 'https://codeforces.com' },
  { name: '力扣', url: 'https://leetcode.cn' },
  { name: 'AtCoder', url: 'https://atcoder.jp' },
  { name: 'AcWing', url: 'https://www.acwing.com' },
];

interface Props {
  onClose: () => void;
}

/**
 * 内置半屏浏览器（T18.6）
 * - iframe 嵌入编辑器右半（真半屏），登录态随 WebView2 存储持久化
 * - 拒绝被嵌入（X-Frame-Options）的站点 → 引导外部浏览器打开兜底
 */
export default function BrowserPanel({ onClose }: Props) {
  const [input, setInput] = useState('');
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const failTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const go = (raw: string) => {
    let u = raw.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = u.includes('.') ? `https://${u}` : `https://www.google.com/search?q=${encodeURIComponent(u)}`;
    setUrl(u);
    setInput(u);
    setFailed(false);
    // 若 6 秒内 iframe 未产生 load（跨域拒载时 load 不触发或立即失败），标记为可能被拒
    if (failTimer.current) clearTimeout(failTimer.current);
    failTimer.current = setTimeout(() => setFailed((f) => f), 6000);
  };

  const openExternal = () => {
    // 系统浏览器打开（Tauri open_url；浏览器模式降级 window.open）
    void invoke('open_url', { url: url || 'https://www.google.com' }).catch(() => {
      window.open(url || 'https://www.google.com', '_blank');
    });
  };

  useEffect(() => () => { if (failTimer.current) clearTimeout(failTimer.current); }, []);

  return (
    <div className="flex min-w-0 flex-1 flex-col border-l border-[var(--border)] bg-[var(--glass-strong)]">
      {/* 地址栏 */}
      <div className="flex shrink-0 items-center gap-1.5 border-b border-[var(--border)] px-2 py-1.5">
        <button
          onClick={() => frameRef.current?.contentWindow?.location.reload()}
          title="刷新"
          className="transition-nova rounded-md px-1.5 py-1 text-[12px] text-[var(--fg-dim)] hover:bg-[var(--hover)] hover:text-[var(--fg)]"
        >
          ⟳
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && go(input)}
          placeholder="输入网址（回车访问），如 luogu.com.cn"
          className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--glass)] px-3 py-1 text-[12px] text-[var(--fg)] outline-none focus:border-[var(--accent)]"
        />
        <button
          onClick={openExternal}
          title="在外部浏览器打开（站点拒绝嵌入时用）"
          className="transition-nova rounded-md px-2 py-1 text-[12px] text-[var(--fg-dim)] hover:bg-[var(--hover)] hover:text-[var(--fg)]"
        >
          ↗ 外部
        </button>
        <button
          onClick={onClose}
          title="关闭浏览器"
          className="transition-nova rounded-md px-2 py-1 text-[12px] text-[var(--fg-dim)] hover:bg-[var(--danger)] hover:text-white"
        >
          ✕
        </button>
      </div>
      {/* 题库快捷入口 */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[var(--border)] px-2 py-1">
        <span className="text-[10.5px] text-[var(--fg-dim)]">题库:</span>
        {PRESETS.map((p) => (
          <button
            key={p.name}
            onClick={() => go(p.url)}
            className="transition-nova rounded-full border border-[var(--border)] px-2 py-0.5 text-[10.5px] text-[var(--fg-dim)] hover:-translate-y-0.5 hover:border-[var(--accent)] hover:text-[var(--fg)]"
          >
            {p.name}
          </button>
        ))}
      </div>
      {/* 内容区 */}
      <div className="relative min-h-0 flex-1">
        {url ? (
          <>
            <iframe
              ref={frameRef}
              src={url}
              title="内置浏览器"
              className="h-full w-full border-0 bg-white"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
              onLoad={() => setFailed(false)}
            />
            {failed && (
              <div className="glass absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 rounded-t-lg border-t border-[var(--border)] px-3 py-2 text-[11px] text-[var(--fg-dim)]">
                <span>页面可能拒绝被嵌入（X-Frame-Options）——可在外部浏览器打开</span>
                <button onClick={openExternal} className="rounded-md border border-[var(--accent)] px-2 py-0.5 text-[var(--fg)]">
                  外部打开
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-[12px] text-[var(--fg-dim)]">
            <div className="text-3xl">🌐</div>
            <span>内置浏览器（半屏）—— 登录态将持久保存</span>
            <span className="text-[11px]">输入网址或点击上方题库快捷入口</span>
          </div>
        )}
      </div>
    </div>
  );
}
