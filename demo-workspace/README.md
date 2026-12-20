# Nova IDE 文档转换演示

这是一个 **Markdown** 演示文件，用于验证 T11 的文档转换引擎。

## 功能列表

- Markdown → HTML（`marked` 渲染 + 内联样式外壳）
- HTML → Markdown（`turndown` 转换）
- 编码检测与转换（UTF-8 / GBK / Big5 / UTF-16）

## 代码示例

```ts
const { outPath, outContent } = convertDoc(path, content, 'html');
await fs.writeFile(outPath, outContent);
```

## 引用

访问 [Nova IDE](https://example.com) 了解更多。

> 引用块：转换时会变成 `<blockquote>`。
