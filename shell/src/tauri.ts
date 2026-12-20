/** Tauri 窗口 API 封装：非 Tauri 环境（纯浏览器调试）降级为空操作 */
export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function winAction(action: 'minimize' | 'toggleMaximize' | 'close'): Promise<void> {
  if (!isTauri) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const w = getCurrentWindow();
    if (action === 'minimize') await w.minimize();
    else if (action === 'toggleMaximize') await w.toggleMaximize();
    else await w.close();
  } catch (e) {
    console.warn('[nova] window action failed:', e);
  }
}

export const windowControls = {
  minimize: () => winAction('minimize'),
  toggleMaximize: () => winAction('toggleMaximize'),
  close: () => winAction('close'),
};
