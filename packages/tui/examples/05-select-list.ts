/**
 * 示例 05: SelectList — 选择列表 + 模糊搜索
 *
 * 学习目标:
 *   1. SelectList 的基本用法 (选项列表 + 选择)
 *   2. 模糊过滤功能 (打字即可搜索)
 *   3. 自定义主题 (颜色、前缀)
 *   4. 键盘导航
 *   5. 获取选中项
 *
 * 操作:
 *   ↑/↓ 或 j/k — 上下移动
 *   Enter       — 确认选择
 *   / 或直接打字 — 开始搜索 (模糊过滤)
 *   Escape      — 退出搜索模式
 *   q           — 退出程序
 *
 * 运行: npx tsx 05-select-list.ts
 */

import {
	TUI,
	Container,
	Text,
	Box,
	SelectList,
	type SelectItem,
	type SelectListTheme,
	Spacer,
	matchesKey,
	ProcessTerminal,
} from "@earendil-works/pi-tui";

// ANSI 样式
const green = (s: string) => `\x1b[32m${s}\x1b[39m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[39m`;
const cyan = (s: string) => `\x1b[36m${s}\x1b[39m`;
const whiteBold = (s: string) => `\x1b[1;37m${s}\x1b[0m`;
const bgGray = (s: string) => `\x1b[48;5;236m${s}\x1b[49m`;

// =============================================================================
// 创建 TUI
// =============================================================================

const terminal = new ProcessTerminal();
const tui = new TUI(terminal);

const root = new Container();

root.addChild(new Text(whiteBold("📋 SelectList 选择列表示例"), 0, 1));
root.addChild(new Text("按 / 或直接打字开始搜索过滤, Enter 确认选择", 0, 0));
root.addChild(new Spacer(1));

// =============================================================================
// 准备选项数据
// =============================================================================

const fruits: SelectItem[] = [
	{ value: "apple", label: "苹果", description: "Apple — 红富士" },
	{ value: "banana", label: "香蕉", description: "Banana — 进口香蕉" },
	{ value: "cherry", label: "樱桃", description: "Cherry — 车厘子" },
	{ value: "durian", label: "榴莲", description: "Durian — 猫山王" },
	{ value: "elderberry", label: "接骨木莓", description: "Elderberry" },
	{ value: "fig", label: "无花果", description: "Fig" },
	{ value: "grape", label: "葡萄", description: "Grape — 巨峰葡萄" },
	{ value: "honeydew", label: "蜜瓜", description: "Honeydew Melon" },
	{ value: "kiwi", label: "猕猴桃", description: "Kiwi — 新西兰奇异果" },
	{ value: "lemon", label: "柠檬", description: "Lemon" },
	{ value: "mango", label: "芒果", description: "Mango — 海南芒果" },
	{ value: "orange", label: "橙子", description: "Orange — 脐橙" },
	{ value: "pear", label: "梨", description: "Pear — 雪花梨" },
	{ value: "quince", label: "榅桲", description: "Quince" },
	{ value: "strawberry", label: "草莓", description: "Strawberry" },
];

// =============================================================================
// 自定义主题
// =============================================================================

const theme: SelectListTheme = {
	// 选中项的前缀 (比如 "> ")
	selectedPrefix: (text) => green("▶ "),
	// 选中项的文本样式
	selectedText: (text) => `\x1b[1;33m${text}\x1b[0m`, // 黄色粗体
	// 描述文字样式
	description: (text) => cyan(text),
	// 滚动指示器样式
	scrollInfo: (text) => yellow(text),
	// 无匹配时的提示
	noMatch: (text) => `\x1b[31m${text}\x1b[0m`, // 红色
};

// =============================================================================
// 创建 SelectList
// =============================================================================

const selectList = new SelectList(fruits, 5, theme);

// 监听选择变化
selectList.onSelectionChange = (item) => {
	resultText.setText(green(`当前选中: ${item.label} (${item.value})`));
	tui.requestRender();
};

// 监听确认 (Enter)
selectList.onSelect = (item) => {
	resultText.setText(`\x1b[1;32m✓ 已确认: ${item.label} (${item.value})\x1b[0m`);
	tui.requestRender();
};

root.addChild(selectList);

// =============================================================================
// 结果显示区域
// =============================================================================

root.addChild(new Spacer(1));

const resultText = new Text(green("当前选中: 葡萄 (grape)"), 1, 0);
root.addChild(resultText);

root.addChild(new Spacer(1));

// 快捷键提示
const helpBox = new Box(1, 0, bgGray);
helpBox.addChild(
	new Text(
		[
			yellow("快捷键: "),
			"↑↓/jk 移动 | / 搜索 | Enter 确认 | Esc 退出搜索 | q 退出程序",
		].join(""),
		1,
		0,
	),
);
root.addChild(helpBox);

tui.addChild(root);

// =============================================================================
// 输入处理
// =============================================================================

tui.addInputListener((data) => {
	if (matchesKey(data, "q") || matchesKey(data, "ctrl+c")) {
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
