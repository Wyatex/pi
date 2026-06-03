/**
 * 示例 03: Input 输入框 — 键盘交互
 *
 * 学习目标:
 *   1. Input 单行输入框的使用 (支持水平滚动)
 *   2. 监听 onSubmit / onEscape 事件
 *   3. 使用 Focusable 接口和焦点管理
 *   4. 使用 setKeybindings 自定义按键
 *   5. 动态度量文本视觉宽度
 *
 * 操作:
 *   - 输入文字: 直接键盘输入
 *   - Enter: 提交内容
 *   - Escape: 取消 (清空输入)
 *   - Tab: 切换到下一个输入框
 *   - Ctrl+A / Ctrl+E: 光标到行首/行尾
 *   - Ctrl+U / Ctrl+K: 删除到行首/行尾
 *   - Ctrl+Y: 粘贴 (kill-ring)
 *   - Ctrl+_: 撤销
 *
 * 运行: npx tsx 03-input-and-events.ts
 */

import {
	TUI,
	Container,
	Text,
	Input,
	Box,
	matchesKey,
	ProcessTerminal,
	getKeybindings,
} from "@earendil-works/pi-tui";

// ANSI 样式
const green = (s: string) => `\x1b[32m${s}\x1b[39m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[39m`;
const cyan = (s: string) => `\x1b[36m${s}\x1b[39m`;
const whiteBold = (s: string) => `\x1b[1;37m${s}\x1b[0m`;
const bgGray = (s: string) => `\x1b[48;5;236m${s}\x1b[49m`;

// =============================================================================
// 自定义按键绑定 (可选)
// 这里把提交键从 Enter + Ctrl+J 改为只保留 Enter
// =============================================================================

getKeybindings().setUserBindings({
	"tui.input.submit": ["enter"], // 默认是 ["enter", "C-j"], 现在去掉 C-j (避免和换行混淆)
});

// =============================================================================
// 构建 UI
// =============================================================================

const terminal = new ProcessTerminal();
const tui = new TUI(terminal, true);

const root = new Container();

root.addChild(new Text(whiteBold("📝 Input 输入框示例"), 0, 1));
root.addChild(new Text("下面有多个输入框, 按 Tab 切换焦点, Enter 提交, Esc 清空", 0, 0));
root.addChild(new Text("", 0, 0));

// ---- 输入框 1: 普通文本 ----
root.addChild(new Text(yellow("姓名:"), 1, 0));
const nameInput = new Input();
nameInput.onSubmit = (value) => {
	// 在 UI 中显示提交结果 (这里先更新提示, 后面渲染会体现)
	prompt1Text.setText(green(`✓ 已提交: ${value}`));
	// 清空输入框, 准备下一次输入
	nameInput.setValue("");
	// 通知 TUI 重新渲染
	tui.requestRender();
};
nameInput.onEscape = () => {
	nameInput.setValue("");
	prompt1Text.setText(yellow("已取消"));
	tui.requestRender();
};
root.addChild(nameInput);

// 显示提交结果的文本, 会被动态更新
const prompt1Text = new Text("", 1, 0);
root.addChild(prompt1Text);
root.addChild(new Text("", 0, 0));

// ---- 输入框 2: 带占位符效果 ----
root.addChild(new Text(yellow("邮箱:"), 1, 0));
const emailInput = new Input();
emailInput.onSubmit = (value) => {
	prompt2Text.setText(green(`✓ 已提交: ${value}`));
	emailInput.setValue("");
	tui.requestRender();
};
emailInput.onEscape = () => {
	emailInput.setValue("");
	prompt2Text.setText(yellow("已取消"));
	tui.requestRender();
};
// 设置初始值作为"占位符"
emailInput.setValue("user@example.com");
// 让 Input 框自动全选 (按 Ctrl+A 手动全选也行)
root.addChild(emailInput);

const prompt2Text = new Text("", 1, 0);
root.addChild(prompt2Text);
root.addChild(new Text("", 0, 0));

// ---- 输入框 3: 搜索框（带实时反馈） ----
root.addChild(new Text(yellow("搜索 (带实时反馈):"), 1, 0));

const searchInput = new Input();
const searchResultText = new Text("", 1, 0);

const updateSearchResults = () => {
	const value = searchInput.getValue();
	const items = ["apple", "banana", "cherry", "date", "elderberry", "fig", "grape"];
	if (!value) {
		searchResultText.setText("");
		return;
	}
	const matches = items.filter((item) => item.includes(value.toLowerCase()));
	searchResultText.setText(
		matches.length > 0
			? green(`🔍 匹配: ${matches.join(", ")}`)
			: yellow(`🔍 无匹配: "${value}"`),
	);
};

searchInput.handleInput = (data) => {
	const kb = getKeybindings();
	// Escape → 清空搜索框和结果
	if (kb.matches(data, "tui.select.cancel")) {
		searchInput.setValue("");
		searchResultText.setText("");
		tui.requestRender();
		return;
	}
	// Enter → 提交搜索
	if (kb.matches(data, "tui.input.submit") || data === "\n") {
		searchResultText.setText(green(`搜索: ${searchInput.getValue()}`));
		searchInput.setValue("");
		tui.requestRender();
		return;
	}
	// 其他按键 → 交给 Input 原始逻辑处理 (支持退格、光标移动、粘贴等)
	Input.prototype.handleInput.call(searchInput, data);
	// 处理完后立即读取当前值做实时过滤
	updateSearchResults();
	tui.requestRender();
};

root.addChild(searchInput);
root.addChild(searchResultText);
root.addChild(new Text("", 0, 0));

// ---- 提示区域 ----
const helpText = new Container();
helpText.addChild(new Text(whiteBold("⌨️ 快捷键提示:"), 0, 0));
const shortcuts = [
	"Enter    — 提交当前输入",
	"Esc      — 清空 / 取消",
	"Tab      — 切换到下一个输入框",
	"Ctrl+A   — 光标到行首",
	"Ctrl+E   — 光标到行尾",
	"Ctrl+U   — 删除到行首",
	"Ctrl+K   — 删除到行尾",
	"Ctrl+Y   — 粘贴已删除的文本",
	"Ctrl+_   — 撤销",
	"Ctrl+C   — 退出程序",
].join("\n");
helpText.addChild(new Text(cyan(shortcuts), 2, 1));

const helpBox = new Box(1, 0, bgGray);
helpBox.addChild(helpText);
root.addChild(helpBox);

// =============================================================================
// 焦点管理
// =============================================================================

// 收集所有 Input 组件用于焦点切换
const inputs = [nameInput, emailInput, searchInput];
let focusIndex = 0;

// TUI 会把 focused 设置为 true 的组件标记为"有焦点"
// 有焦点的 Focusable 组件会在渲染时发射 CURSOR_MARKER 来定位硬件光标
tui.setFocus(inputs[0]);
tui.addChild(root);

// Tab 切换焦点的逻辑
tui.addInputListener((data) => {
	if (matchesKey(data, "tab")) {
		// 切换到下一个输入框
		focusIndex = (focusIndex + 1) % inputs.length;
		tui.setFocus(inputs[focusIndex]);

		tui.requestRender();
		return { consume: true };
	}

	// q 退出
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
