/** Tauri 窗口控制（浏览器预览下静默降级） */
export const isTauri = () => '__TAURI_INTERNALS__' in window;

export async function invokeWindow(action: 'minimize' | 'maximize' | 'close'): Promise<void> {
  if (!isTauri()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const win = getCurrentWindow();
    if (action === 'minimize') await win.minimize();
    else if (action === 'maximize') await win.toggleMaximize();
    else await win.close();
  } catch {
    /* 非 Tauri 环境静默 */
  }
}
