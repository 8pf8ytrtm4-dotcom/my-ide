/**
 * 宿主 ↔ 插件 worker 的消息协议（权限在宿主侧强制校验）
 */
import type { NovaPermission } from '../protocol/types.js';

/** worker → host：受权限约束的 API 调用 */
export interface ApiRequest {
  kind: 'api';
  id: number;
  api: 'readFile' | 'writeFile' | 'registerCommand' | 'log';
  args: unknown[];
}

export interface ApiResponse {
  kind: 'api-res';
  id: number;
  ok: boolean;
  value?: unknown;
  error?: string;
}

/** host → worker */
export interface ActivateMsg {
  kind: 'activate';
  manifest: unknown;
  pluginRoot: string;
  workspaceRoot: string | null;
}

export interface CommandMsg {
  kind: 'command';
  id: number;
  command: string;
  args: unknown[];
}

export interface DeactivateMsg {
  kind: 'deactivate';
}

/** worker → host */
export interface LifecycleMsg {
  kind: 'activated' | 'deactivated' | 'ready' | 'fatal';
  error?: string;
}

export interface CommandResultMsg {
  kind: 'command-res';
  id: number;
  ok: boolean;
  value?: unknown;
  error?: string;
}

export interface LogMsg {
  kind: 'log';
  level: 'info' | 'warn' | 'error';
  message: string;
}

export type HostToWorker = ActivateMsg | CommandMsg | DeactivateMsg | ApiResponse;
export type WorkerToHost = ApiRequest | LifecycleMsg | CommandResultMsg | LogMsg;

/** 权限被拒错误（宿主抛给插件） */
export class PermissionDenied extends Error {
  constructor(
    public readonly permission: NovaPermission,
    public readonly api: string,
  ) {
    super(`PermissionDenied: ${api} 需要权限 "${permission}"（清单未声明）`);
    this.name = 'PermissionDenied';
  }
}
