/**
 * 示例 06: Markdown — Markdown 渲染 + 自定义主题
 *
 * 学习目标:
 *   1. Markdown 组件的基本用法
 *   2. 自定义 MarkdownTheme (每种元素单独配色)
 *   3. 代码高亮支持
 *   4. 表格渲染
 *
 * 运行: npx tsx 06-markdown.ts
 */

import {
	TUI,
	Container,
	Text,
	Markdown,
	type MarkdownTheme,
	type DefaultTextStyle,
	matchesKey,
	ProcessTerminal,
} from "@earendil-works/pi-tui";

// ANSI 样式
const yellow = (s: string) => `\x1b[33m${s}\x1b[39m`;
const whiteBold = (s: string) => `\x1b[1;37m${s}\x1b[0m`;

// =============================================================================
// 自定义 Markdown 主题
// =============================================================================

const markdownTheme: MarkdownTheme = {
	// 标题: 粗体 + 黄色
	heading: (text) => `\x1b[1;33m${text}\x1b[0m`,
	// 链接: 蓝色下划线
	link: (text) => `\x1b[4;34m${text}\x1b[0m`,
	// 链接 URL: 灰色
	linkUrl: (text) => `\x1b[2;37m${text}\x1b[0m`,
	// 行内代码: 绿色背景
	code: (text) => `\x1b[48;5;22m\x1b[97m ${text} \x1b[0m`,
	// 代码块: 深色背景面板
	codeBlock: (text) => `\x1b[38;5;252m${text}\x1b[0m`,
	// 代码块边框
	codeBlockBorder: (text) => `\x1b[48;5;240m${text}\x1b[0m`,
	// 引用: 斜体 + 灰色
	quote: (text) => `\x1b[3;37m${text}\x1b[0m`,
	// 引用边框: 青色
	quoteBorder: (text) => `\x1b[36m${text}\x1b[0m`,
	// 水平分割线
	hr: (text) => `\x1b[90m${text}\x1b[0m`,
	// 列表项符号
	listBullet: (text) => `\x1b[33m${text}\x1b[0m`,
	// 粗体
	bold: (text) => `\x1b[1m${text}\x1b[0m`,
	// 斜体
	italic: (text) => `\x1b[3m${text}\x1b[0m`,
	// 删除线
	strikethrough: (text) => `\x1b[9m${text}\x1b[0m`,
	// 下划线
	underline: (text) => `\x1b[4m${text}\x1b[0m`,
	// 代码块语法高亮 (可选)
	// 这里做最简单的着色: 根据语言做关键词高亮
	highlightCode: (code, lang) => {
		if (lang === "javascript" || lang === "typescript") {
			// 简单的高亮: const/let/function 等关键词变蓝色
			return [
				code
					.replace(/\b(const|let|var|function|class|import|export|from)\b/g, "\x1b[34m$1\x1b[0m")
					.replace(/\b(if|else|for|while|return|async|await)\b/g, "\x1b[35m$1\x1b[0m")
					.replace(/\/\/.*$/gm, "\x1b[2m$&\x1b[0m"),
			];
		}
		return [code];
	},
};

// =============================================================================
// 默认文本样式 (应用到所有非 Markdown 文本)
// =============================================================================

const defaultStyle: DefaultTextStyle = {
	color: (text) => `\x1b[38;5;253m${text}\x1b[0m`,
	bgColor: (text) => text,
};

// =============================================================================
// Markdown 内容
// =============================================================================

const markdownContent = `
# 🎨 Markdown 渲染

Markdown 组件支持渲染标准的 Markdown 语法，并且支持**完整的主题定制**。

## 文本样式

- **粗体文字**
- *斜体文字*
- ~~删除线文字~~
- \`行内代码\`
- [链接](https://github.com)

## 代码块

\`\`\`typescript
// 语法高亮示例
interface User {
  name: string;
  age: number;
}

async function greet(user: User): Promise<string> {
  const message = \`你好, \${user.name}!\`;
  return message;
}
\`\`\`

## 表格

| 组件名 | 用途 | 支持焦点 |
|--------|------|----------|
| Text | 多行文本 | 否 |
| Input | 单行输入 | 是 |
| Editor | 多行编辑 | 是 |
| SelectList | 选择列表 | 是 |

## 引用

> 这是一段引用文字。
> 引用支持多行内容。
> 边框和文字可以分别定制颜色。

## 嵌套列表

1. 第一项
   - 子项 A
   - 子项 B
2. 第二项
3. 第三项
`;

// =============================================================================
// 构建 UI
// =============================================================================

const terminal = new ProcessTerminal();
const tui = new TUI(terminal);

const root = new Container();

root.addChild(new Text(whiteBold("📄 Markdown 渲染示例"), 0, 1));
root.addChild(new Text("下面是一个 Markdown 文档的实时渲染效果:", 0, 0));
root.addChild(new Text(yellow("提示: 修改终端窗口宽度, Markdown 会自动重排"), 0, 1));

// 创建 Markdown 组件
const markdown = new Markdown(markdownContent, 1, 1, markdownTheme, defaultStyle);
root.addChild(markdown);

root.addChild(new Text("", 0, 1));
root.addChild(new Text(whiteBold("按 q 或 Ctrl+C 退出"), 0, 0));

tui.addChild(root);

tui.addInputListener((data) => {
	if (matchesKey(data, "q") || matchesKey(data, "ctrl+c")) {
		tui.stop();
		process.exit(0);
		return { consume: true };
	}
});

try {
	tui.start();
} catch (err) {
	tui.stop();
	throw err;
}
