/**
 * 示例 08: 自定义组件 — 实现自己的 Component
 *
 * 学习目标:
 *   1. 实现 Component 接口的基本方法
 *   2. 处理键盘输入
 *   3. 实现 Focusable 接口 (带光标定位)
 *   4. 缓存优化
 *   5. 与 TUI 交互
 *
 * 运行: npx tsx 08-custom-component.ts
 */

import {
	TUI,
	Container,
	Text,
	Box,
	Spacer,
	type Component,
	CURSOR_MARKER,
	type Focusable,
	matchesKey,
	ProcessTerminal,
	visibleWidth,
	truncateToWidth,
} from "@earendil-works/pi-tui";

// ANSI 样式
const green = (s: string) => `\x1b[32m${s}\x1b[39m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[39m`;
const cyan = (s: string) => `\x1b[36m${s}\x1b[39m`;
const whiteBold = (s: string) => `\x1b[1;37m${s}\x1b[0m`;
const bgGray = (s: string) => `\x1b[48;5;236m${s}\x1b[49m`;
const bgGreen = (s: string) => `\x1b[42m${s}\x1b[49m`;
const bgYellow = (s: string) => `\x1b[43m${s}\x1b[49m`;

// =============================================================================
// 自定义组件 1: ColorPicker — 按数字键切换颜色
//
// 演示: 基本 Component 接口、键盘事件、invalidate
// =============================================================================

interface ColorPickerTheme {
	/** 渲染每个颜色块 */
	swatch: (colorCode: string) => string;
	/** 选中的指示标记 */
	selectedMarker: (text: string) => string;
}

class ColorPicker implements Component {
	// 颜色列表: [ANSI 前景色码, 名称]
	private colors: Array<{ code: string; name: string }> = [
		{ code: "31", name: "红" },
		{ code: "32", name: "绿" },
		{ code: "33", name: "黄" },
		{ code: "34", name: "蓝" },
		{ code: "35", name: "紫" },
		{ code: "36", name: "青" },
		{ code: "37", name: "白" },
	];

	// 当前选中的下标
	private selectedIndex = 0;

	// 回调: 颜色变化时通知外部
	public onChange?: (colorCode: string, colorName: string) => void;

	// 缓存 (渲染优化)
	private cachedWidth = -1;
	private cachedLines: string[] | null = null;

	constructor(private theme: ColorPickerTheme) {}

	/** Component 接口: 处理键盘事件 */
	handleInput(data: string): void {
		if (matchesKey(data, "left") || matchesKey(data, "h")) {
			// 左移
			this.selectedIndex = (this.selectedIndex - 1 + this.colors.length) % this.colors.length;
			// 清除缓存, 触发重渲染
			this.invalidate();
			// 通知外部
			const color = this.colors[this.selectedIndex]!;
			this.onChange?.(color.code, color.name);
		} else if (matchesKey(data, "right") || matchesKey(data, "l")) {
			// 右移
			this.selectedIndex = (this.selectedIndex + 1) % this.colors.length;
			this.invalidate();
			const color = this.colors[this.selectedIndex]!;
			this.onChange?.(color.code, color.name);
		}
	}

	/** Component 接口: 渲染 */
	render(width: number): string[] {
		// 缓存命中: 如果宽度没变就直接返回缓存
		if (this.cachedWidth === width && this.cachedLines) {
			return this.cachedLines;
		}

		// 构建每一块颜色
		const parts: string[] = [];
		for (let i = 0; i < this.colors.length; i++) {
			const color = this.colors[i]!;
			const isSelected = i === this.selectedIndex;

			// 颜色块: 用 ANSI 背景色渲染一个小方块
			const swatch = this.theme.swatch(color.code);

			if (isSelected) {
				// 选中项: 包裹选中标记 + 颜色名
				const label = this.theme.selectedMarker(` ${color.name} `);
				parts.push(`${swatch} ${label}`);
			} else {
				parts.push(swatch);
			}

			// 颜色块之间加空格
			if (i < this.colors.length - 1) {
				parts.push("  ");
			}
		}

		const line = parts.join("");

		// 重要: 检查视觉宽度是否超过终端宽度!
		// 如果超过, 需要用 truncateToWidth 截断或用其他方式处理
		if (visibleWidth(line) > width) {
			// 这里简单截断处理
			const result = [truncateToWidth(line, width)];
			this.cachedLines = result;
			this.cachedWidth = width;
			return result;
		}

		// 补齐到终端宽度 (避免背景色不完整)
		const padding = width - visibleWidth(line);
		const result = [line + " ".repeat(Math.max(0, padding))];

		// 更新缓存
		this.cachedWidth = width;
		this.cachedLines = result;

		return result;
	}

	/** 获取当前选中颜色的 ANSI 码 */
	getSelectedColor(): string {
		return this.colors[this.selectedIndex]!.code;
	}

	/** Component 接口: 清除缓存 */
	invalidate(): void {
		this.cachedWidth = -1;
		this.cachedLines = null;
	}
}

// =============================================================================
// 自定义组件 2: Counter — 带硬件光标的焦点组件
//
// 演示: Focusable 接口 + CURSOR_MARKER 发射
// =============================================================================

class Counter implements Component, Focusable {
	private count = 0;

	// Focusable 接口: TUI 会设置这个值
	focused = false;

	// 当前光标的水平位置 (用于发射 CURSOR_MARKER)
	private cursorCol = 0;

	// 缓存
	private cachedWidth = -1;
	private cachedLines: string[] | null = null;

	// 回调
	public onChange?: (value: number) => void;

	handleInput(data: string): void {
		if (matchesKey(data, "up") || matchesKey(data, "k")) {
			this.count++;
			this.invalidate();
			this.onChange?.(this.count);
		} else if (matchesKey(data, "down") || matchesKey(data, "j")) {
			this.count--;
			this.invalidate();
			this.onChange?.(this.count);
		} else if (matchesKey(data, "r")) {
			this.count = 0;
			this.invalidate();
			this.onChange?.(this.count);
		}
	}

	render(width: number): string[] {
		if (this.cachedWidth === width && this.cachedLines) {
			return this.cachedLines;
		}

		// 构建显示文本
		const displayValue = String(this.count);
		const arrow = this.focused ? yellow("▸") : " ";
		const prefix = `${arrow} 当前数值: `;
		const valueStr = `\x1b[1;37m${displayValue}\x1b[0m`;
		const hint = `  (↑/↓ 增减, r 重置)`;

		const line = prefix + valueStr + hint;

		// 计算光标应该放在哪里 (数值后面)
		// visibleWidth 可以正确计算带 ANSI 码的字符串视觉宽度
		this.cursorCol = visibleWidth(prefix) + displayValue.length;

		// 如果 focused, 在光标位置发射 CURSOR_MARKER
		// CURSOR_MARKER 是一个零宽 APC 序列 (\x1b_pi:c\x07)
		// TUI 会在渲染结果中找到它, 然后把硬件光标移过去
		const marker = this.focused ? CURSOR_MARKER : "";
		const finalLine = line + marker;

		// 截断和补齐
		const visLen = visibleWidth(finalLine);
		const result = [visLen > width ? truncateToWidth(finalLine, width) : finalLine + " ".repeat(Math.max(0, width - visLen))];

		this.cachedWidth = width;
		this.cachedLines = result;
		return result;
	}

	getCount(): number {
		return this.count;
	}

	invalidate(): void {
		this.cachedWidth = -1;
		this.cachedLines = null;
	}
}

// =============================================================================
// 自定义组件 3: ProgressBar — 纯渲染组件 (无交互)
//
// 演示: 没有 handleInput 的组件 + 动态渲染
// =============================================================================

class ProgressBar implements Component {
	constructor(
		private progress: number, // 0-100
		private width_: number = 40,
	) {}

	setProgress(value: number): void {
		this.progress = Math.max(0, Math.min(100, value));
		this.invalidate();
	}

	render(width: number): string[] {
		// 计算实际的进度条长度 (不超过终端宽度-2)
		const barWidth = Math.min(this.width_, width - 10);
		const filled = Math.round((this.progress / 100) * barWidth);
		const empty = barWidth - filled;

		// 绿色已填充 + 灰色未填充
		const bar = `\x1b[42m${" ".repeat(filled)}\x1b[0m\x1b[48;5;236m${" ".repeat(empty)}\x1b[0m`;
		const label = ` ${this.progress}%`;

		const line = `[${bar}]${label}`;
		// 补齐
		const padding = width - visibleWidth(line);
		return [line + " ".repeat(Math.max(0, padding))];
	}

	invalidate(): void {
		// 无缓存, 无需操作
	}
}

// =============================================================================
// 构建主 UI
// =============================================================================

const terminal = new ProcessTerminal();
const tui = new TUI(terminal);

const root = new Container();

root.addChild(new Text(whiteBold("🔧 自定义组件示例"), 0, 1));
root.addChild(new Text("下面演示了 3 个完全手写的自定义组件:", 0, 0));
root.addChild(new Spacer(1));

// ============================================================
// 区域 1: ColorPicker
// ============================================================

root.addChild(new Text(whiteBold("1. ColorPicker — 键盘交互组件"), 0, 0));

// 用来显示当前颜色的文本
const colorDisplayText = new Text("", 0, 0);

// 创建 ColorPicker
const colorPicker = new ColorPicker({
	swatch: (code) => {
		// 用 ANSI 背景色渲染色块: 带黑色边框
		return `\x1b[48;5;${code === "31" ? "196" : code === "32" ? "82" : code === "33" ? "226" : code === "34" ? "21" : code === "35" ? "201" : code === "36" ? "51" : "255"}m  \x1b[0m`;
	},
	selectedMarker: (text) => `\x1b[1;33m${text}\x1b[0m`,
});

colorPicker.onChange = (code, name) => {
	const colorStyle = `\x1b[${code}m`;
	colorDisplayText.setText(green(`已选颜色: ${colorStyle}${name}\x1b[0m (ANSI ${code})`));
	tui.requestRender();
};

// 触发一次初始显示
colorPicker.onChange("31", "红");

root.addChild(new Text("  按 ← → 或 h l 切换颜色", 0, 0));
root.addChild(colorPicker);
root.addChild(colorDisplayText);
root.addChild(new Spacer(1));

// ============================================================
// 区域 2: Counter (Focusable)
// ============================================================

root.addChild(new Text(whiteBold("2. Counter — 带硬件光标的焦点组件"), 0, 0));

// 注意: 这个 Counter 是 Focusable, 可以接收焦点
// 当你用 Tab 切换到它时, 它会发射 CURSOR_MARKER
// 这样终端就能把真正的硬件光标定位到数字后面, IME 候选窗口也能正确弹出
const counter = new Counter();
counter.onChange = (value) => {
	counterValueText.setText(green(`当前值: ${value}`));
	tui.requestRender();
};

// 设置为有焦点 (这样它的光标标记才会被发射)
counter.focused = true;

const counterValueText = new Text(green("当前值: 0"), 0, 0);

root.addChild(new Text("  ↑/↓ 或 j/k 增减数值 | r 重置", 0, 0));
root.addChild(counter);
root.addChild(counterValueText);

// 把 counter 加入焦点管理, 让 Tab 能切到它
// 这里为了演示, 我们让 counter 和下面的 ProgressBar 都不动
// 实际应用中你可以管理一组 Focusable 组件
root.addChild(new Spacer(1));

// ============================================================
// 区域 3: ProgressBar
// ============================================================

root.addChild(new Text(whiteBold("3. ProgressBar — 纯渲染组件"), 0, 0));

const progressBar = new ProgressBar(0);
// 模拟进度变化
let pct = 0;
setInterval(() => {
	pct = (pct + 2) % 100;
	progressBar.setProgress(pct);
	tui.requestRender();
}, 200);

root.addChild(new Text("  每 200ms 自动推进 (仅用于演示渲染)", 0, 0));
root.addChild(progressBar);
root.addChild(new Spacer(1));

// ============================================================
// 帮助和退出
// ============================================================

const helpBox = new Box(1, 0, bgGray);
helpBox.addChild(
	new Text(
		[
			yellow("快捷键: "),
			"← → 切换颜色 | ↑↓ 修改数值 | r 重置",
		].join(""),
		1,
		0,
	),
);
root.addChild(helpBox);

root.addChild(new Text("", 0, 1));
root.addChild(new Text(yellow("按 q 或 Ctrl+C 退出"), 0, 0));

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
