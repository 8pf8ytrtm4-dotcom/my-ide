/**
 * AI 行内补全（T8）：Monaco InlineCompletionsProvider，输入停顿后给出 ghost text。
 * 演示模式（mock provider）返回示意补全；真实 provider 走网关。
 */
import { monaco } from '../editor/monacoSetup';
import { getConfig, completeOnce, type AiConfig } from './gateway';

let registered = false;
let lastCall = 0;

/** 补全开关（持久化到配置） */
export async function toggleInline(): Promise<boolean> {
  const cfg = getConfig();
  const next: AiConfig = { ...cfg, inlineEnabled: !cfg.inlineEnabled };
  const { saveConfig } = await import('./gateway');
  await saveConfig(next);
  return next.inlineEnabled;
}

export function setupInlineCompletions(): void {
  if (registered) return;
  registered = true;

  monaco.languages.registerInlineCompletionsProvider('*', {
    async provideInlineCompletions(model, position) {
      const cfg = getConfig();
      if (!cfg.inlineEnabled) return null;
      // 节流：800ms 内只打一次网关
      const now = Date.now();
      if (now - lastCall < 800) return null;
      const line = model.getLineContent(position.lineNumber);
      const prefix = line.slice(0, position.column - 1);
      // 行太短/行尾是空格时不触发（避免噪音）
      if (prefix.trim().length < 4 || /\s$/.test(prefix)) return null;

      lastCall = now;
      try {
        const start = Math.max(1, position.lineNumber - 6);
        const context = model.getValueInRange({
          startLineNumber: start,
          startColumn: 1,
          endLineNumber: position.lineNumber,
          endColumn: position.column,
        });
        const text = await completeOnce(
          cfg,
          [
            {
              role: 'system',
              content:
                '你是 IDE 行内补全引擎。只返回要在光标处插入的文本片段，' +
                '不要解释、不要 markdown、不要重复已输入的前缀。',
            },
            { role: 'user', content: context },
          ],
          80,
        );
        if (!text) return null;
        // 只给当前行剩余部分做补全（单行 ghost）
        const insert = text.split('\n')[0];
        if (!insert.trim()) return null;
        return {
          items: [
            {
              insertText: insert,
              range: new monaco.Range(
                position.lineNumber,
                position.column,
                position.lineNumber,
                position.column,
              ),
            },
          ],
        };
      } catch {
        return null;
      }
    },
    disposeInlineCompletions() {},
  });
}
