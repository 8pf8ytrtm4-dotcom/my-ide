/** Hello 语言包示例：验证 fs:read + ui 权限与命令注册 */
export async function activate(ctx) {
  const manifestText = await ctx.readFile('nova.plugin.json');
  ctx.log(`已激活，读取自身清单 ${manifestText.length} 字节（fs:read 放行）`);
  ctx.registerCommand('nova.hello.say', (name) => `Hello, ${name ?? 'World'}! —— 来自 ${ctx.manifest.id}`);
}

export async function deactivate() {
  // 清理工作（示例无资源需释放）
}
