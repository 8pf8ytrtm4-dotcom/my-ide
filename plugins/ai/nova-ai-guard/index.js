/** 零权限插件：证明未声明的 API 调用被宿主拒绝 */
export async function activate(ctx) {
  try {
    await ctx.readFile('secret.txt');
    ctx.log('!! 越权成功（不应出现）');
  } catch (e) {
    ctx.log(`沙箱拦截: ${e.message}`);
  }
}

export async function deactivate() {}
