📚 Pi Coding Agent 学习路径

  第一阶段：理解架构（1-2 小时）

  1. 阅读核心文档

  按顺序阅读以下文档：

  ┌────────────────────────────────────────────────────────────────────────────────────────┬──────────────────────────────────┐
  │                                          文档                                          │               作用               │
  ├────────────────────────────────────────────────────────────────────────────────────────┼──────────────────────────────────┤
  │ README.md (file:///E:/project/ai/pi/packages/coding-agent/README.md)                   │ 了解产品定位、使用方式、哲学理念 │
  ├────────────────────────────────────────────────────────────────────────────────────────┼──────────────────────────────────┤
  │ docs/extensions.md (file:///E:/project/ai/pi/packages/coding-agent/docs/extensions.md) │ 理解扩展系统（核心架构）         │
  ├────────────────────────────────────────────────────────────────────────────────────────┼──────────────────────────────────┤
  │ docs/sessions.md (file:///E:/project/ai/pi/packages/coding-agent/docs/sessions.md)     │ 理解会话管理和树结构             │
  ├────────────────────────────────────────────────────────────────────────────────────────┼──────────────────────────────────┤
  │ docs/sdk.md (file:///E:/project/ai/pi/packages/coding-agent/docs/sdk.md)               │ SDK API 概览                     │
  └────────────────────────────────────────────────────────────────────────────────────────┴──────────────────────────────────┘

  2. 阅读核心源码（按依赖顺序）

# 1️⃣ 基础层 - TUI 组件库 (packages/tui/)

- src/components/          # UI 组件（编辑器、状态栏等）
- src/rendering/           # 渲染逻辑

# 2️⃣ AI 工具集 - packages/ai/

- src/index.ts             # 导出入口
- src/types.ts             # 类型定义（Model, Message, Tool 等）
- src/providers/           # 模型提供者实现
- src/session.ts           # 会话管理

# 3️⃣ Agent 框架 - packages/agent/

- src/index.ts             # 导出入口
- src/types/message.ts     # 消息类型定义
- src/types/tool-call.ts   # 工具调用类型

# 4️⃣ 核心运行时 - packages/coding-agent/src/core/

  关键文件优先级：

  ┌────────┬───────────────────────────────────────┬──────────────────────────────────┐
  │ 优先级 │                 文件                  │               作用               │
  ├────────┼───────────────────────────────────────┼──────────────────────────────────┤
  │ ⭐⭐⭐ │ src/core/index.ts                     │ 核心模块导出表，了解所有可用组件 │
  ├────────┼───────────────────────────────────────┼──────────────────────────────────┤
  │ ⭐⭐⭐ │ src/main.ts                           │ CLI 入口，理解整个流程编排       │
  ├────────┼───────────────────────────────────────┼──────────────────────────────────┤
  │ ⭐⭐   │ src/agent-session.ts                  │ 会话管理（消息树、分支、压缩）   │
  ├────────┼───────────────────────────────────────┼──────────────────────────────────┤
  │ ⭐⭐   │ src/core/extensions/index.ts          │ 扩展系统核心 API                 │
  ├────────┼───────────────────────────────────────┼──────────────────────────────────┤
  │ ⭐     │ src/modes/interactive/components/*.ts │ TUI 组件实现                     │
  └────────┴───────────────────────────────────────┴──────────────────────────────────┘

  ---
  第二阶段：理解数据流（2-3 小时）

  1. 追踪关键流程

  会话创建流程：
  main.ts:423 → createAgentSessionRuntime()
    → createAgentSessionServices()
      → createAgentSessionFromServices()
        → AgentSession.prompt()

  建议阅读：

- src/main.ts (file:///E:/project/ai/pi/packages/coding-agent/src/main.ts) - CLI 入口，理解参数解析和模式选择
- src/core/agent-session-runtime.ts (file:///E:/project/ai/pi/packages/coding-agent/src/core/agent-session-runtime.ts) - 运行时工厂
- src/core/agent-session-services.ts (file:///E:/project/ai/pi/packages/coding-agent/src/core/agent-session-services.ts) - 服务创建

  2. 理解事件系统

  关键文件：

- src/core/event-bus.ts - 事件总线实现
- src/core/messages.ts - 消息处理逻辑
- SDK 文档中的 Events 章节（第 267-329 行）

  ---
  第三阶段：阅读示例代码（1-2 小时）

  SDK 提供了 13 个循序渐进的示例，按顺序学习：

  ┌──────┬─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┬─────────────────────────┐
  │ 编号 │                                                      文件                                                       │        学习内容         │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 01   │ examples/sdk/01-minimal.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/01-minimal.ts)          │ 最小化会话创建          │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 02   │ 02-custom-model.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/02-custom-model.ts)             │ 自定义模型选择          │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 03   │ 03-custom-prompt.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/03-custom-prompt.ts)           │ 自定义系统提示词        │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 04   │ 04-skills.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/04-skills.ts)                         │ Skills 技能包           │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 05   │ 05-tools.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/05-tools.ts)                           │ 自定义工具              │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 06   │ 06-extensions.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/06-extensions.ts)                 │ Extensions 扩展系统     │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 07   │ 07-context-files.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/07-context-files.ts)           │ 上下文文件（AGENTS.md） │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 08   │ 08-prompt-templates.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/08-prompt-templates.ts)     │ Slash 命令模板          │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 09   │ 09-api-keys-and-oauth.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/09-api-keys-and-oauth.ts) │ 认证管理                │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 10   │ 10-settings.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/10-settings.ts)                     │ Settings 配置管理       │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 11   │ 11-sessions.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/11-sessions.ts)                     │ 会话持久化和树 API      │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 12   │ 12-full-control.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/12-full-control.ts)             │ 完整控制示例            │
  ├──────┼─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼─────────────────────────┤
  │ 13   │ 13-session-runtime.ts (file:///E:/project/ai/pi/packages/coding-agent/examples/sdk/13-session-runtime.ts)       │ Session Runtime API     │
  └──────┴─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┴─────────────────────────┘

  ---
  第四阶段：深入核心模块（3-4 小时）

  1. 工具系统（Tools）

  src/core/tools/
  ├── index.ts              # 工具注册表
  ├── read.ts               # 文件读取工具
  ├── write.ts              # 文件写入工具
  ├── edit.ts               # 编辑工具（带 diff）
  ├── bash.ts               # Bash 执行器
  └── find/grep/ls.ts       # 其他工具

  2. 扩展系统（Extensions）

  src/core/extensions/
  ├── index.ts              # 核心 API
  ├── loader.ts             # 扩展加载器
  ├── runner.ts             # 扩展运行环境
  └── types.ts              # 类型定义

  3. 会话管理（Sessions）

  src/core/session-manager.ts    # 会话持久化
  src/core/compaction/           # 上下文压缩
  ├── compaction.ts              # 压缩逻辑
  └── branch-summarization.ts    # 分支摘要

  ---
  第五阶段：实战练习（持续）

  练习 1：创建自定义工具

  // 在 ~/.pi/agent/extensions/ 创建 my-tool.ts
  export default function (pi: ExtensionAPI) {
    pi.registerTool({
      name: "greet",
      label: "Greeting",
      description: "Say hello to someone",
      parameters: /*...*/,
      execute: async () => ({ content: [{ type: "text", text: "Hello!" }] }),
    });
  }

  练习 2：创建扩展命令

  // 添加自定义命令
  pi.registerCommand("stats", {
    description: "Show session statistics",
    action: async (ctx) => {
      // ...
    },
  });

  练习 3：使用 SDK 构建简单应用

  基于 examples/sdk/01-minimal.ts，创建一个自己的 CLI 工具。

  ---
  🎯 学习建议

  快速入门（1 天）

  1. 阅读 README.md + docs/extensions.md
  2. 运行 npm run build 从源码启动 pi
  3. 完成 SDK 示例 01-05

  中级理解（1 周）

  1. 通读核心模块源码（按优先级顺序）
  2. 完成所有 SDK 示例
  3. 阅读 AGENTS.md 开发规范

  高级掌握（1 个月+）

  1. 修改内置工具实现自定义行为
  2. 创建自己的扩展包并发布到 npm
  3. 阅读测试代码理解边界情况

  ---
  📖 推荐学习顺序总结

  graph TD
      A[README.md] --> B[docs/extensions.md]
      B --> C[SDK 文档 docs/sdk.md]
      C --> D[SDK 示例 01-13]
      D --> E[src/core/index.ts]
      E --> F[src/main.ts]
      F --> G[src/core/agent-session.ts]
      G --> H[深入工具/扩展/会话模块]

  ---
  💡 关键概念速查表

  ┌────────────┬─────────────────────────────┬─────────────────────────────────────┐
  │    概念    │          核心文件           │                说明                 │
  ├────────────┼─────────────────────────────┼─────────────────────────────────────┤
  │ Session    │ src/core/session-manager.ts │ JSONL 树结构持久化                  │
  ├────────────┼─────────────────────────────┼─────────────────────────────────────┤
  │ Tool       │ src/core/tools/             │ read/write/bash/edit/grep/find/ls   │
  ├────────────┼─────────────────────────────┼─────────────────────────────────────┤
  │ Extension  │ src/core/extensions/        │ TypeScript 模块，可注册工具/命令/UI │
  ├────────────┼─────────────────────────────┼─────────────────────────────────────┤
  │ Skill      │ src/core/skills.ts          │ Markdown 文件，按需加载的指令包     │
  ├────────────┼─────────────────────────────┼─────────────────────────────────────┤
  │ Event Bus  │ src/core/event-bus.ts       │ 事件驱动架构核心                    │
  ├────────────┼─────────────────────────────┼─────────────────────────────────────┤
  │ Compaction │ src/core/compaction/        │ 上下文压缩（自动/手动）             │
  └────────────┴─────────────────────────────┴─────────────────────────────────────┘
