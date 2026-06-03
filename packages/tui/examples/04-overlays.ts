/**
 * 示例 04: Overlays — 弹出层系统
 *
 * 学习目标:
 *   1. showOverlay() 弹出各种位置的覆盖层
 *   2. Overlay 的大小指定 (绝对数值 / 百分比)
 *   3. Overlay 的定位 (center / top-left / bottom-right 等)
 *   4. Overlay 的边距和锚点
 *   5. 多层 Overlay 堆叠
 *   6. Stacking within the overlay stack
 *
 * 操作:
 *   1-7 数字键弹出不同位置的 Overlay
 *   Escape / q 关闭当前 Overlay
 *   Ctrl+C 退出
 *
 * 运行: npx tsx 04-overlays.ts
 */

import {
	TUI,
	Container,
	Text,
	Box,
	Spacer,
	type OverlayHandle,
	matchesKey,
	ProcessTerminal,
} from "@earendil-works/pi-tui";

// ANSI 样式
const red = (s: string) => `\x1b[31m${s}\x1b[39m`;
const green = (s: string) => `\x1b[32m${s}\x1b[39m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[39m`;
const cyan = (s: string) => `\x1b[36m${s}\x1b[39m`;
const whiteBold = (s: string) => `\x1b[1;37m${s}\x1b[0m`;
const bgRed = (s: string) => `\x1b[41m${s}\x1b[49m`;
const bgBlue = (s: string) => `\x1b[44m${s}\x1b[49m`;
const bgMagenta = (s: string) => `\x1b[45m${s}\x1b[49m`;
const bgCyan = (s: string) => `\x1b[46m${s}\x1b[49m`;
const bgGray = (s: string) => `\x1b[48;5;236m${s}\x1b[49m`;

// =============================================================================
// 创建 TUI
// =============================================================================

const terminal = new ProcessTerminal();
const tui = new TUI(terminal);

// ---- 主内容 ----
const root = new Container();

root.addChild(new Text(whiteBold("🔲 Overlay 弹出层示例"), 0, 1));
root.addChild(new Text("按数字键 1-7 弹出不同位置的 Overlay", 0, 0));
root.addChild(new Text("按 Escape 或 q 关闭当前 Overlay", 0, 0));
root.addChild(new Spacer(1));

// 选项列表
const options = [
	["1", "居中 (默认)", "center"],
	["2", "左上角", "top-left"],
	["3", "右上角 50% 宽度", "top-right"],
	["4", "底部居中 80% 宽度", "bottom-center"],
	["5", "居中 30% 宽度 + 多层叠加", "center"],
	["6", "带边距的右下角", "bottom-right"],
	["7", "居中 50% 高度 (可滚动)", "center"],
].map(
	([key, desc]) => `  ${green(key)} ${cyan("→")} ${desc}`,
);
root.addChild(new Text(options.join("\n"), 0, 0));

root.addChild(new Spacer(1));
root.addChild(new Text("提示: 弹出 Overlay 后, 焦点会自动切换到 Overlay 上", 1, 0));
root.addChild(new Text("按 Esc 关闭当前 Overlay 会恢复之前的焦点", 1, 0));

// ---- 帮助框 ----
const helpBox = new Box(1, 0, bgGray);
helpBox.addChild(new Text(yellow("按 1-7 弹窗 | Esc/q 关闭 | Ctrl+C 退出"), 1, 0));
root.addChild(helpBox);

tui.addChild(root);

// =============================================================================
// 辅助函数: 创建 Overlay 的文本内容
// =============================================================================

function createOverlayContent(
	title: string,
	bgFn: (s: string) => string,
	extraContent?: string,
): Container {
	const c = new Container();
	c.addChild(new Text(whiteBold(title), 1, 0));
	c.addChild(new Text("这是一个 Overlay 弹出层", 1, 0));
	c.addChild(new Text("按 Esc 或 q 关闭它", 1, 0));
	if (extraContent) {
		c.addChild(new Text("", 0, 0));
		c.addChild(new Text(extraContent, 1, 0));
	}
	const box = new Box(2, 1, bgFn);
	box.addChild(c);
	const container = new Container();
	container.addChild(box);
	return container;
}

// =============================================================================
// 输入处理: 数字键弹出 Overlay
// =============================================================================

// 管理当前活动的 Overlay 句柄, 用于关闭
let overlayHandle: OverlayHandle | null = null;

function showOverlay(
	content: Container,
	options?: {
		anchor?: "center" | "top-left" | "top-right" | "bottom-left" | "bottom-right" | "top-center" | "bottom-center" | "left-center" | "right-center";
		width?: number | `${number}%`;
		maxHeight?: number | `${number}%`;
		minWidth?: number;
		margin?: { top?: number; right?: number; bottom?: number; left?: number };
	},
) {
	overlayHandle = tui.showOverlay(content, options);
}

tui.addInputListener((data) => {
	// Esc 或 q 关闭当前 Overlay
	if ((matchesKey(data, "esc") || matchesKey(data, "q")) && overlayHandle) {
		overlayHandle.hide();
		overlayHandle = null;
		tui.requestRender();
		return { consume: true };
	}

	if (matchesKey(data, "ctrl+c")) {
		tui.stop();
		process.exit(0);
		return { consume: true };
	}

	// 数字键弹窗
	let handled = true;

	if (matchesKey(data, "1")) {
		// Overlay 1: 居中 (默认 anchor)
		const content = createOverlayContent("Overlay 1: 居中", bgRed);
		showOverlay(content);
	} else if (matchesKey(data, "2")) {
		// Overlay 2: 左上角, 带最小宽度
		const content = createOverlayContent("Overlay 2: 左上角", bgBlue);
		showOverlay(content, {
			anchor: "top-left",
			minWidth: 40,
		});
	} else if (matchesKey(data, "3")) {
		// Overlay 3: 右上角, 50% 宽度
		const content = createOverlayContent("Overlay 3: 右上角 50% 宽度", bgMagenta);
		showOverlay(content, {
			anchor: "top-right",
			width: "50%",
		});
	} else if (matchesKey(data, "4")) {
		// Overlay 4: 底部居中, 80% 宽度
		const content = createOverlayContent("Overlay 4: 底部居中 80% 宽度", bgCyan);
		showOverlay(content, {
			anchor: "bottom-center",
			width: "80%",
		});
	} else if (matchesKey(data, "5")) {
		// Overlay 5: 居中, 30% 宽度, 叠加弹窗演示
		const content = createOverlayContent(
			"Overlay 5: 30% 宽度",
			bgRed,
			"再按一次 5 会叠加第二个 Overlay\n按 Esc 逐个关闭",
		);
		showOverlay(content, {
			anchor: "center",
			width: "30%",
		});
	} else if (matchesKey(data, "6")) {
		// Overlay 6: 右下角 + 边距
		const content = createOverlayContent("Overlay 6: 右下角 + 边距", bgBlue);
		showOverlay(content, {
			anchor: "bottom-right",
			margin: { right: 4, bottom: 2 },
		});
	} else if (matchesKey(data, "7")) {
		// Overlay 7: 居中, 50% 高度, 内容可滚动
		const longContent = Array.from({ length: 30 }, (_, i) => `这是第 ${i + 1} 行内容`).join("\n");
		const content = createOverlayContent("Overlay 7: 50% 高度 (超长内容)", bgMagenta, longContent);
		showOverlay(content, {
			anchor: "center",
			width: "60%",
			maxHeight: "50%",
		});
	} else {
		handled = false;
	}

	if (handled) {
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
