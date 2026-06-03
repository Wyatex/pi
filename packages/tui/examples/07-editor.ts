/**
 * 示例 07: Editor — 多行编辑器 + 自动补全
 *
 * 学习目标:
 *   1. Editor 多行编辑器的使用
 *   2. 自定义 EditorTheme (光标、选区、行号)
 *   3. 文件路径自动补全
 *   4. 自定义自动补全提供者
 *   5. Slash command (/command) 支持
 *   6. 获取编辑器内容
 *
 * 操作:
 *   打字输入 — 支持多行
 *   Enter      — 换行
 *   Tab        — 触发自动补全
 *   Ctrl+S     — 提交内容 (模拟保存)
 *   ↑/↓        — 上下移动光标 (单行时)
 *   Ctrl+←/→   — 按词移动光标
 *   Ctrl+Shift+/ — 打开 slash command 菜单
 *   Esc        — 退出程序
 *
 * 运行: npx tsx 07-editor.ts
 */

import {
	TUI,
	Container,
	Text,
	Editor,
	type EditorTheme,
	Box,
	CombinedAutocompleteProvider,
	type AutocompleteItem,
	type AutocompleteProvider,
	type AutocompleteSuggestions,
	Spacer,
	matchesKey,
	ProcessTerminal,
} from "@earendil-works/pi-tui";

// ANSI 样式
const green = (s: string) => `\x1b[32m${s}\x1b[39m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[39m`;
const cyan = (s: string) => `\x1b[36m${s}\x1b[39m`;
const whiteBold = (s: string) => `\x1b[1;37m${s}\x1b[0m`;
const bgGray = (s: string) => `\x1b[48;5;236m${s}\x1b[0m`;
const bgBlue = (s: string) => `\x1b[44m${s}\x1b[49m`;

// =============================================================================
// 自定义 Editor 主题
// =============================================================================

const editorTheme: EditorTheme = {
	// 边框颜色: 暗灰色
	borderColor: (text) => `\x1b[90m${text}\x1b[0m`,
	// 自动补全列表主题
	selectList: {
		selectedPrefix: (text) => green("▸ "),
		selectedText: (text) => `\x1b[1;37m${text}\x1b[0m`,
		description: (text) => cyan(text),
		noMatch: (text) => `\x1b[31m${text}\x1b[0m`,
		scrollInfo: (text) => yellow(text),
	},
};

// =============================================================================
// 自定义自动补全提供者
//
// Editor 内置了文件路径补全 (自动检测你输入的路径)
// 我们再加一个自定义的 emoji 补全提供者
// =============================================================================

const emojiList: AutocompleteItem[] = [
	{ value: ":smile:", label: "😄 笑脸" },
	{ value: ":heart:", label: "❤️ 心" },
	{ value: ":thumbsup:", label: "👍 点赞" },
	{ value: ":rocket:", label: "🚀 火箭" },
	{ value: ":fire:", label: "🔥 火" },
	{ value: ":star:", label: "⭐ 星" },
	{ value: ":check:", label: "✅ 勾选" },
	{ value: ":warning:", label: "⚠️ 警告" },
	{ value: ":bug:", label: "🐛 Bug" },
	{ value: ":code:", label: "💻 代码" },
	{ value: ":book:", label: "📖 书" },
	{ value: ":idea:", label: "💡 想法" },
];

class EmojiAutocompleteProvider implements AutocompleteProvider {
	async getSuggestions(
		lines: string[],
		cursorLine: number,
		cursorCol: number,
		options: { signal: AbortSignal; force?: boolean },
	): Promise<AutocompleteSuggestions | null> {
		const text = lines[cursorLine] || "";
		// 只在输入 : 后触发
		const textBefore = text.slice(0, cursorCol);
		const colonIdx = textBefore.lastIndexOf(":");
		if (colonIdx === -1 || colonIdx === textBefore.length - 1) {
			return null; // 不触发
		}

		// 检查冒号后跟的是否都是字母(没有空格)
		const query = textBefore.slice(colonIdx + 1);
		if (!/^[a-zA-Z]*$/.test(query)) {
			return null;
		}

		// 过滤匹配的 emoji
		const filtered = emojiList.filter((item) =>
			item.value.toLowerCase().includes(query.toLowerCase()),
		);

		if (filtered.length === 0) {
			return null;
		}

		return {
			items: filtered,
			prefix: textBefore.slice(colonIdx),
		};
	}

	applyCompletion(
		lines: string[],
		cursorLine: number,
		cursorCol: number,
		item: AutocompleteItem,
		prefix: string,
	): { lines: string[]; cursorLine: number; cursorCol: number } {
		// 默认实现: 将 prefix 替换为 item.value
		const line = lines[cursorLine] || "";
		const prefixStart = cursorCol - prefix.length;
		const newLine = line.slice(0, prefixStart) + item.value + line.slice(cursorCol);
		const newLines = [...lines];
		newLines[cursorLine] = newLine;
		return {
			lines: newLines,
			cursorLine,
			cursorCol: prefixStart + item.value.length,
		};
	}

	cancel(): void {
		// 不需要清理
	}
}

// =============================================================================
// Slash Command 定义 (Editor 内置 / 命令菜单)
// =============================================================================

const slashCommands = [
	{
		name: "save",
		description: "保存内容到文件",
	},
	{
		name: "clear",
		description: "清空编辑器内容",
	},
	{
		name: "help",
		description: "显示快捷键列表",
	},
];

// 组合文件路径补全 + emoji 补全
// CombinedAutocompleteProvider 接收 (SlashCommand[], basePath)
const combinedProvider = new CombinedAutocompleteProvider(slashCommands, process.cwd());

// =============================================================================
// 构建 UI
// =============================================================================

const terminal = new ProcessTerminal();
const tui = new TUI(terminal);

const root = new Container();

root.addChild(new Text(whiteBold("📝 Editor 多行编辑器示例"), 0, 1));
root.addChild(new Text("这是一个功能完整的多行编辑器, 支持语法高亮和自动补全", 0, 0));
root.addChild(new Spacer(1));

// ---- Editor 组件 ----
const editor = new Editor(tui, editorTheme, {
	autocompleteMaxVisible: 5,
});
// 设置自定义自动补全提供者 (路径补全 + emoji 补全 + slash commands)
editor.setAutocompleteProvider(combinedProvider);
// 设置初始文本
editor.setText(`你好! 这是一个多行编辑器。

试试这些功能:
- 输入 / 触发 Slash Command 菜单
- 输入文件路径 (比如 ./) 触发文件补全
- Ctrl+S 保存
- Tab 触发补全`);

// 检查保存事件
editor.onSubmit = (text) => {
	statusText.setText(green("✓ 已保存!"));
	tui.requestRender();

	// 3 秒后清除状态
	setTimeout(() => {
		statusText.setText("");
		tui.requestRender();
	}, 3000);
};

root.addChild(editor);

// ---- 状态栏 ----
root.addChild(new Spacer(1));

const statusText = new Text("", 1, 0);
root.addChild(statusText);

// ---- 帮助栏 ----
const shortcuts = [
	`${yellow("Tab")}    触发自动补全`,
	`${yellow("Ctrl+S")} 保存内容`,
	`${yellow("Ctrl+Z")} 撤销`,
	`${yellow("Ctrl+Y")} 恢复`,
	`${yellow("Ctrl+F")} 搜索`,
	`${yellow("Ctrl+D")} 选中下一个匹配`,
	`${yellow("Ctrl+L")} 选中当前行`,
	`${yellow("Ctrl+A")} 全选`,
].join("\n");

const helpBox = new Box(1, 0, bgGray);
helpBox.addChild(new Text(shortcuts, 1, 0));
root.addChild(helpBox);

root.addChild(new Spacer(1));
root.addChild(new Text(yellow("按 Ctrl+C 退出") + " (编辑器内输入不会退出)", 1, 0));

tui.addChild(root);

// =============================================================================
// 输入: 退出程序
// =============================================================================

tui.addInputListener((data) => {
	if (matchesKey(data, "ctrl+c")) {
		tui.stop();
		process.exit(0);
		return { consume: true };
	}
});

// =============================================================================
// 启动
// =============================================================================

try {
	tui.start();
} catch (err) {
	tui.stop();
	throw err;
}
