/**
 * T4 演示：插件宿主 发现→加载→激活→命令调用→权限沙箱→停用
 * 运行：npm run demo:host -w @nova/core
 */
import { PluginHost } from './plugin-host/host.js';
import { fileURLToPath } from 'node:url';

// npm run -w 会把 cwd 切到 core/，仓库根须按模块位置解析
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

const host = new PluginHost({
  hostVersion: '0.1.0',
  pluginDirs: ['languages', 'compilers', 'ai', 'converters'].map((d) =>
    `${repoRoot}plugins/${d}`.replace(/\\/g, '/'),
  ),
  workspaceRoot: repoRoot.replace(/\\/g, '/').replace(/\/$/, ''),
  onLog: (id, level, msg) => console.log(`  [${level}] ${id}: ${msg}`),
  onStateChange: (id, state, err) =>
    console.log(`  [state] ${id} -> ${state}${err ? ` (${err.split('\n')[0]})` : ''}`),
});

console.log('== T4 插件宿主演示 ==');
console.log('1) 发现插件:');
const found = host.discover();
for (const m of found) console.log(`   - ${m.id}@${m.version} perms=[${m.permissions?.join(', ') ?? '无'}]`);

console.log('2) 激活 nova.lang.hello（声明 fs:read + ui）:');
await host.activate('nova.lang.hello');

console.log('3) 调用其命令 nova.hello.say:');
const greeting = await host.callCommand('nova.lang.hello', 'nova.hello.say', ['Nova']);
console.log('   ->', greeting);

console.log('4) 激活 nova.ai.guard（零权限，readFile 应被沙箱拦截）:');
await host.activate('nova.ai.guard');
const entry = host.get('nova.ai.guard');
console.log(`   状态=${entry?.state}（拦截信息见上方 [log]）`);

console.log('5) 停用 nova.lang.hello:');
await host.deactivate('nova.lang.hello');
console.log(`   状态=${host.get('nova.lang.hello')?.state}`);

await host.dispose();
console.log('T4 演示通过 ✔');
