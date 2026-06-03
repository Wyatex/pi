/**
 * 示例 02: Text 和 Box — 文本组件与容器
 *
 * 学习目标:
 *   1. 使用 Text 显示多行文本 (自动换行)
 *   2. 使用 TruncatedText 截断超长文本
 *   3. 使用 Box 容器添加背景色和内边距
 *   4. 使用 ANSI 样式函数给文字着色
 *   5. 嵌套 Container 组合多个组件
 *
 * 运行: npx tsx 02-text-and-box.ts
 */

import {
	TUI,
	Container,
	Text,
	TruncatedText,
	Box,
	Spacer,
	matchesKey,
	ProcessTerminal,
} from "@earendil-works/pi-tui";

// =============================================================================
// ANSI 样式工具函数
// 这类函数接收字符串, 返回带 ANSI 转义码的字符串
// pi-tui 的组件会把这些函数传给终端渲染
// =============================================================================

/** 红色前景 */
const red = (s: string) => `\x1b[31m${s}\x1b[39m`;
/** 绿色前景 */
const green = (s: string) => `\x1b[32m${s}\x1b[39m`;
/** 黄色前景 */
const yellow = (s: string) => `\x1b[33m${s}\x1b[39m`;
/** 蓝色前景 */
const blue = (s: string) => `\x1b[34m${s}\x1b[39m`;
/** 青色前景 */
const cyan = (s: string) => `\x1b[36m${s}\x1b[39m`;
/** 白色粗体 */
const whiteBold = (s: string) => `\x1b[1;37m${s}\x1b[0m`;
/** 绿色背景 */
const bgGreen = (s: string) => `\x1b[42m${s}\x1b[49m`;
/** 蓝色背景 */
const bgBlue = (s: string) => `\x1b[44m${s}\x1b[49m`;

// =============================================================================
// 构建组件树
// =============================================================================

const terminal = new ProcessTerminal();
const tui = new TUI(terminal);

// ---- 最外层容器 ----
const root = new Container();

// ============================================================
// 1. 最简单的 Text 组件
// ============================================================

const line1 = new Text(whiteBold("1. Text 组件 — 自动换行文本"), 0, 0);
root.addChild(line1);

// Text 组件支持: 内边距(paddingX/paddingY)、自动换行、背景色函数
// 默认 paddingX=1, paddingY=1
const simpleText = new Text(
	"这是一段会自动换行的文本。Text 组件会根据终端宽度自动折行。" +
		"你不需要手动处理换行逻辑，修改终端窗口大小它也会自适应。",
	1, // paddingX: 左右内边距 1 个空格
	1, // paddingY: 上下内边距 1 个空行
);
root.addChild(simpleText);

root.addChild(new Spacer(1));

// ============================================================
// 2. Text + 样式函数
// ============================================================

const line2 = new Text(whiteBold("2. Text 搭配 ANSI 样式函数"), 0, 0);
root.addChild(line2);

// Text 的构造函数没有直接的 color 参数, 但文本内容里可以嵌入 ANSI 转义码
const styledText = new Text(
	[
		`${red("红色文本")} ${green("绿色文本")} ${yellow("黄色文本")}`,
		`${blue("蓝色文本")} ${cyan("青色文本")}`,
		`${bgGreen("绿色背景")} ${bgBlue("蓝色背景")}`,
		`\x1b[1m粗体\x1b[0m \x1b[3m斜体\x1b[0m \x1b[4m下划线\x1b[0m \x1b[9m删除线\x1b[0m`,
	].join("\n"),
	1,
	0,
);
root.addChild(styledText);

root.addChild(new Spacer(1));

// ============================================================
// 3. TruncatedText — 截断文本
// ============================================================

const line3 = new Text(whiteBold("3. TruncatedText — 超长文本自动截断"), 0, 0);
root.addChild(line3);

// TruncatedText 不会换行, 超出终端宽度时用 ... 截断
// 适合状态栏、标题等单行场景
const truncated = new TruncatedText(
	"这是一段非常非常长的文本, TeuncatedText 不会自动换行, 而是用省略号截断以适应当前终端宽度。",
	1, // paddingX
	1, // paddingY
);
root.addChild(truncated);

root.addChild(new Spacer(1));

// ============================================================
// 4. Box 容器 — 背景色 + 内边距
// ============================================================

const line4 = new Text(whiteBold("4. Box 容器 — 背景色和内边距"), 0, 0);
root.addChild(line4);

// Box 为子组件整体添加背景色和内边距
// 内边距默认 paddingX=1, paddingY=1
const box = new Box(
	2, // paddingX
	1, // paddingY
	bgGreen, // 背景色函数
);
box.addChild(new Text("这是 Box 容器内的文本", 0, 0));
box.addChild(new Text("Box 会为所有子组件包裹背景色", 0, 0));
box.addChild(new Text("paddingX=2, paddingY=1 的内边距", 0, 0));
root.addChild(box);

root.addChild(new Spacer(1));

// ============================================================
// 5. 嵌套组合 — Container + Box
// ============================================================

const line5 = new Text(whiteBold("5. 嵌套组合 — 构建复杂布局"), 0, 0);
root.addChild(line5);

const outerBox = new Box(1, 0, bgBlue);
const innerText = new Text(
	[
		"框内第一行",
		"框内第二行 — 可以看到整行都有蓝色背景",
		"框内第三行",
	].join("\n"),
	1,
	1,
);
outerBox.addChild(innerText);
root.addChild(outerBox);

// 底部退出提示
root.addChild(new Spacer(1));
root.addChild(new Text(`   ${yellow("按 q 或 Ctrl+C 退出")}`, 0, 0));

// =============================================================================
// 启动
// =============================================================================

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
