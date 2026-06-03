/**
 * 示例 01: Hello World — 最简单的 TUI 程序
 *
 * 学习目标:
 *   1. 创建 TUI 实例并绑定到终端
 *   2. 添加一个 Text 组件显示文本
 *   3. 监听键盘事件来退出程序
 *   4. 启动和停止 TUI
 *
 * 运行: npx tsx 01-hello-world.ts
 */

// =============================================================================
// 1. 导入
// =============================================================================

import { TUI, Container, Text, matchesKey, ProcessTerminal } from "@earendil-works/pi-tui";

// =============================================================================
// 2. 创建终端和 TUI 实例
// =============================================================================

// ProcessTerminal 封装了终端 raw mode 设置、Kitty 键盘协议检测等底层操作
const terminal = new ProcessTerminal();

// TUI 是核心控制器: 管理渲染循环、键盘事件分发、Overlay 堆栈
const tui = new TUI(terminal);

// =============================================================================
// 3. 创建组件树
// =============================================================================

// Container 是最简单的容器, 按顺序排列子组件
// TUI 本身继承自 Container, 可以直接添加子组件
const content = new Container();

// 添加一个带样式的标题行
content.addChild(new Text("🎉 Hello TUI World!", 0, 1));

// 添加一个空行 (Spacer 用于留白)
content.addChild(new Text("欢迎来到 pi-tui 示例教程", 0, 0));

// 添加说明文本
content.addChild(new Text("按 q 或 Ctrl+C 退出", 0, 1));

// 把内容挂到 TUI 上
tui.addChild(content);

// =============================================================================
// 4. 监听键盘事件
// =============================================================================

// 通过全局 InputListener 监听按键
// matchesKey 支持 Kitty 键盘协议和传统逃逸序列
tui.addInputListener((data) => {
	// data 是终端输入的原始字符串, matchesKey 帮我们匹配按键
	if (matchesKey(data, "q") || matchesKey(data, "ctrl+c")) {
		// 返回 { consume: true } 表示这个事件被消费了, 不再往下传递
		tui.stop();
		process.exit(0);
		return { consume: true };
	}
	// 返回 undefined 表示不消费, 事件继续传递给其他 listener
});

// =============================================================================
// 5. 启动! 进入事件循环
// =============================================================================

// start() 会设置终端 raw mode, 开始渲染, 进入键盘事件循环
// 需要包在 try-catch 里, 确保即使出错也能恢复终端状态
try {
	tui.start();
} catch (err) {
	// 确保终端退出 raw mode, 否则终端会无法正常使用
	tui.stop();
	throw err;
}
