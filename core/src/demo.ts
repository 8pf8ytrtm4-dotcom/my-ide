/**
 * T1 演示：协议 v1 校验 + 插件注册 + 后缀语言识别
 * 运行：npm run demo
 */
import { CoreEngine, validateManifest } from './index.js';

// 合法的语言包插件清单（模拟，真实插件在 plugins/languages 下按协议实现）
const langPack = {
  protocol: 1,
  id: 'nova.languages.demo-cpp',
  name: 'C/C++ 语言包',
  version: '0.1.0',
  publisher: 'nova',
  main: 'index.js',
  engines: { nova: '>=0.1.0' },
  activationEvents: ['onLanguage:cpp', 'onLanguage:c'],
  contributes: {
    languages: [
      { id: 'cpp', extensions: ['.cpp', '.hpp', '.cc'], aliases: ['C++'] },
      { id: 'c', extensions: ['.c', '.h'], aliases: ['C'] },
    ],
    commands: [{ id: 'nova.lang.cpp.installLsp', title: '安装 C/C++ LSP', category: '语言' }],
  },
  permissions: ['fs:read', 'network', 'lsp'],
};

// 非法清单：演示校验器报错
const bad = { protocol: 2, id: '', name: 'x', version: 'v1', engines: {} };

console.log('== Nova 插件协议 v1 演示 ==');
console.log('非法清单校验:', JSON.stringify(validateManifest(bad), null, 2));

const engine = new CoreEngine();
const rec = engine.register(langPack, 'plugins/languages/demo-cpp');
console.log(`已注册插件: ${rec.manifest.id}@${rec.manifest.version} state=${rec.state}`);
console.log('后缀识别 main.cpp  ->', engine.detectLanguage('main.cpp'));
console.log('后缀识别 util.c    ->', engine.detectLanguage('util.c'));
console.log('后缀识别 app.py    ->', engine.detectLanguage('app.py') ?? '(未安装语言包，提示用户安装)');
console.log('T1 演示通过 ✔');
