/**
 * 调试状态机：启动 DAP 适配器（按文件后缀匹配语言包贡献的 debuggers）、
 * 断点同步、步进/继续、调用栈与变量刷新。
 */
import { useCallback, useRef, useState } from 'react';
import * as monaco from 'monaco-editor';
import { DapClient, type DapStackFrame, type DapVariable } from '../dap/client';
import { langRegistry } from '../langs/registry';
import { isTauri } from '../fs';

export type DebugStatus = 'idle' | 'launching' | 'running' | 'stopped';

export interface DebugState {
  status: DebugStatus;
  reason?: string;
  program?: string;
  stack: DapStackFrame[];
  variables: DapVariable[];
  output: string[];
}

const INITIAL: DebugState = { status: 'idle', stack: [], variables: [], output: [] };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useDebugger() {
  const [state, setState] = useState<DebugState>(INITIAL);
  const [breakpoints, setBreakpoints] = useState<Record<string, Set<number>>>({});
  const clientRef = useRef<DapClient | null>(null);

  const log = useCallback((line: string) => {
    setState((s) => ({ ...s, output: [...s.output.slice(-199), line] }));
  }, []);

  const refreshStack = useCallback(async (client: DapClient) => {
    const { stackFrames } = await client.stackTrace();
    const frame = stackFrames[0];
    let variables: DapVariable[] = [];
    if (frame) {
      try {
        const r = await client.variables(0); // 演示适配器：帧变量挂在 reference 0
        variables = r.variables;
      } catch {
        /* 适配器不支持 */
      }
    }
    setState((s) => ({ ...s, stack: stackFrames, variables, reason: s.reason }));
  }, []);

  /** 启动当前文件的调试会话 */
  const launch = useCallback(
    async (program: string, workspaceRoot: string | null) => {
      if (!isTauri) {
        log('[调试] 浏览器预览不支持启动 DAP 适配器');
        return;
      }
      const hit = langRegistry.detectDebugger(program);
      if (!hit) {
        log(`[调试] 无适配器：${program.split(/[\\/]/).pop()} 未安装对应调试插件`);
        return;
      }
      setState({ ...INITIAL, status: 'launching', program, output: [`[调试] 启动 ${hit.label}`] });
      try {
        const args = (hit.args ?? []).map((a) => a.replace(/\$\{pluginRoot\}/g, hit.pluginRoot));
        const client = await DapClient.start(hit.command, args, workspaceRoot ?? hit.pluginRoot);
        clientRef.current = client;

        client.onEvent('stopped', (body) => {
          setState((s) => ({ ...s, status: 'stopped', reason: String(body.reason ?? 'stopped') }));
          void refreshStack(client);
        });
        client.onEvent('continued', () => setState((s) => ({ ...s, status: 'running', reason: undefined })));
        client.onEvent('output', (body) => log(`[adapter] ${String(body.output ?? '').trimEnd()}`));
        client.onEvent('terminated', () => {
          log('[调试] 会话结束');
          setState((s) => ({ ...s, status: 'idle', stack: [], variables: [] }));
          void client.dispose().then(() => {
            if (clientRef.current === client) clientRef.current = null;
          });
        });

        await client.initialize();
        const initialized = new Promise<void>((res) => client.onEvent('initialized', () => res()));
        await client.launch(program, workspaceRoot ?? undefined);
        await Promise.race([initialized, sleep(800)]);

        const bps = breakpoints[program] ? [...breakpoints[program]] : [];
        if (bps.length) await client.setBreakpoints(program, bps);
        await client.configurationDone();
        setState((s) => ({ ...s, status: 'running' }));
      } catch (e) {
        log(`[调试] 启动失败: ${e instanceof Error ? e.message : e}`);
        setState((s) => ({ ...s, status: 'idle' }));
      }
    },
    [breakpoints, log, refreshStack],
  );

  const send = useCallback(async (fn: (c: DapClient) => Promise<unknown>, label: string) => {
    const client = clientRef.current;
    if (!client) {
      log('[调试] 无活动会话（F5 启动）');
      return;
    }
    try {
      await fn(client);
    } catch (e) {
      log(`[调试] ${label} 失败: ${e instanceof Error ? e.message : e}`);
    }
  }, [log]);

  const cont = useCallback(() => send((c) => c.cont(), '继续'), [send]);
  const next = useCallback(() => send((c) => c.next(), '单步跳过'), [send]);
  const stepIn = useCallback(() => send((c) => c.stepIn(), '单步进入'), [send]);

  const stop = useCallback(async () => {
    const client = clientRef.current;
    if (!client) return;
    clientRef.current = null;
    try {
      await client.dispose();
    } catch {
      /* ignore */
    }
    log('[调试] 已停止');
    setState((s) => ({ ...s, status: 'idle', stack: [], variables: [] }));
  }, [log]);

  /** 行号断点切换（0 基）；会话中实时同步给适配器 */
  const toggleBreakpoint = useCallback(
    async (path: string, line0: number) => {
      let added = false;
      setBreakpoints((all) => {
        const cur = new Set(all[path] ?? []);
        if (cur.has(line0)) cur.delete(line0);
        else {
          cur.add(line0);
          added = true;
        }
        return { ...all, [path]: cur };
      });
      const client = clientRef.current;
      if (client) {
        const nextSet = new Set(breakpoints[path] ?? []);
        if (added) nextSet.add(line0);
        else nextSet.delete(line0);
        try {
          await client.setBreakpoints(path, [...nextSet].map((l) => l + 1));
        } catch {
          /* 会话可能刚结束 */
        }
      }
      return added;
    },
    [breakpoints],
  );

  const clearBreakpoints = useCallback((path: string) => {
    setBreakpoints((all) => ({ ...all, [path]: new Set() }));
  }, []);

  return { state, breakpoints, launch, cont, next, stepIn, stop, toggleBreakpoint, clearBreakpoints, log };
}

/** 供 Monaco 装饰用：当前文件的断点行（1 基） */
export function breakpointDecorations(lines: Set<number> | undefined): monaco.editor.IModelDeltaDecoration[] {
  if (!lines?.size) return [];
  return [...lines].map((l) => ({
    range: new monaco.Range(l + 1, 1, l + 1, 1),
    options: {
      isWholeLine: false,
      glyphMarginClassName: 'bp-glyph',
      glyphMarginHoverMessage: { value: '**断点**（点击移除）' },
    },
  }));
}
