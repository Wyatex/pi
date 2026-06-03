# pi-agent-core 中文文档

`@earendil-works/pi-agent-core` 是一个通用的 AI Agent 框架，提供从简单 API 调用到生产级对话管理的全栈能力。

## 文档结构

### 核心层 (Core Layer)

| 文档 | 说明 |
|------|------|
| [01-core-types.md](./01-core-types.md) | Agent 核心类型系统：消息、状态、工具、事件 |
| [02-agent-class.md](./02-agent-class.md) | Agent 类：高层 API、状态管理、消息队列 |
| [03-agent-loop.md](./03-agent-loop.md) | Loop 引擎：LLM 流式请求、工具调用编排 |
| [04-proxy.md](./04-proxy.md) | HTTP 流式代理 |

### Harness 层 (Production Framework)

| 文档 | 说明 |
|------|------|
| [05-harness-architecture.md](./05-harness-architecture.md) | Harness 整体架构与类型系统 |
| [06-agent-harness-class.md](./06-agent-harness-class.md) | AgentHarness 类全解 |
| [07-messages-and-prompts.md](./07-messages-and-prompts.md) | 消息转换、提示词模板、系统提示 |
| [08-skills.md](./08-skills.md) | 技能系统 |
| [09-compaction.md](./09-compaction.md) | 上下文压缩与分支摘要 |
| [10-session.md](./10-session.md) | 会话持久化系统 |
| [11-nodejs-env-and-utils.md](./11-nodejs-env-and-utils.md) | Node.js 执行环境与工具函数 |

### 英文文档翻译

| 文档 | 说明 |
|------|------|
| [harness-lifecycle.md](./harness-lifecycle.md) | 翻译: agent-harness.md — Harness 生命周期设计 |
| [durable-harness-design.md](./durable-harness-design.md) | 翻译: durable-harness.md — 持久化 Harness 设计 |
| [hooks-design.md](./hooks-design.md) | 翻译: hooks.md — 钩子系统设计 |
| [observability-design.md](./observability-design.md) | 翻译: observability.md — 可观测性设计 |

## 架构概览

```
src/
├── index.ts              # 统一导出
├── types.ts              # 核心类型 (AgentMessage, AgentState, AgentTool, AgentEvent)
├── agent.ts              # Agent 类 (高层 API)
├── agent-loop.ts         # Loop 引擎 (纯函数)
├── proxy.ts              # HTTP 流式代理
│
└── harness/
    ├── types.ts          # Harness 类型 (Session, ExecutionEnv, Skill, 事件体系)
    ├── agent-harness.ts  # AgentHarness 类 (生产级编排)
    ├── messages.ts       # 消息格式转换
    ├── prompt-templates.ts # 提示词模板加载与参数替换
    ├── system-prompt.ts  # 系统提示词生成
    ├── skills.ts         # 技能加载
    ├── compaction/
    │   ├── compaction.ts          # 上下文压缩引擎
    │   ├── branch-summarization.ts # 分支摘要
    │   └── utils.ts               # 文件操作追踪
    ├── session/
    │   ├── session.ts     # Session 类 (树形会话)
    │   ├── memory-storage.ts # 内存存储
    │   ├── memory-repo.ts # 内存仓库
    │   ├── jsonl-storage.ts # JSONL 文件存储
    │   ├── jsonl-repo.ts  # JSONL 文件仓库
    │   ├── repo-utils.ts  # 仓库工具函数
    │   └── uuid.ts        # UUID v7 生成
    ├── env/
    │   └── nodejs.ts      # Node.js 执行环境
    └── utils/
        ├── shell-output.ts # Shell 输出捕获
        └── truncate.ts    # 行/字节截断算法
```

核心层和 Harness 层的区别：

- **核心层** (`src/agent.ts` + `src/agent-loop.ts`): 无状态、无持久化的纯 Agent 引擎。适用于简单场景或需要完全自定义状态的场景。
- **Harness 层** (`src/harness/`): 有状态、可持久化的生产级框架。包含会话管理、上下文压缩、技能系统、Hook 事件体系、分支导航等。
