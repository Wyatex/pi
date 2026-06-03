# AgentHarness 生命周期

`AgentHarness` 是底层 Agent 循环之上的编排层。它拥有会话持久化、运行时配置、资源解析、操作锁定和面向扩展的变更语义。

本文档描述了当前方向和已实现的行为。某些扩展/会话外观细节是计划中的，并会明确指出。

## 最终生命周期目标

Harness 的监听器和钩子应该能够闭包捕获 `AgentHarness` 实例，并在文档允许的任何事件中调用公开的 Harness API。这些调用不能破坏正在进行的轮次快照、重新排序持久化的转录条目、丢失待写入、导致结算死锁，或将 Harness 置于错误的阶段。

预期规则如下：

- 结构性操作在忙时保持拒绝
- 队列操作在文档定义的轮次安全点被接受
- 运行时配置设置器更新未来快照，不修改当前的 Provider 请求
- 忙时发起的会话写入被持久化排队，并以确定顺序刷新
- Getter 返回最新的 Harness 配置，而非正在进行的快照
- 监听器/钩子目前不接收外观；如果它们闭包捕获原始 Harness 并在活动运行期间调用 `waitForIdle()` 等结算 API，可能导致死锁。未来的外观应暴露 `runWhenIdle()` 替代

`AssistantMessageStream` 已经将 Provider 传输流（如 SSE 或 WebSocket 读取）与下游事件消费解耦。因此 Harness 可以等待监听器、扩展钩子、持久化和保存点工作，而不会阻塞 Provider 传输读取器或引入临时事件队列。生命周期代码应优先使用显式的 awaited 序列化，而非 fire-and-forget 的钩子/事件结算。

最终的生命周期加固阶段应通过广泛的监听器/钩子重入测试套件来证明这些保证。

## 错误处理

当前的划分是：

- 底层能力和辅助函数使用 `Result<TValue, TError>`，在预期失败被包含且不应抛出的场景，如 `ExecutionEnv`、文件系统/Shell 操作、Shell 输出捕获、资源加载和压缩辅助函数
- 高层变更/编排 API（如 `Session` 和 `AgentHarness`）拒绝/抛出异常，而非返回可被忽略的裸结果
- 公开的 `AgentHarness` 失败在可行时归一化为 `AgentHarnessError`；子系统错误作为 `cause` 保留

Harness 事件观察已提交的状态。公开的变更器在可行时先验证输入和持久化再提交，然后等待通知。如果钩子或订阅者在提交后失败，状态更改不会回滚，公开方法会以 `AgentHarnessError` 代码 `"hook"` 拒绝。

## 状态模型

Harness 将状态分为四个类别。

### Harness 配置

Harness 配置是应用程序或扩展设置的最新运行时配置：

- 模型 (model)
- 推理级别 (thinking level)
- 工具 (tools)
- 活跃工具名 (active tool names)
- 资源 (resources)
- 流式选项 (stream options)
- 系统提示词或系统提示词提供者 (system prompt)

Getter 返回 Harness 配置。它们不返回正在进行的 Provider 请求使用的快照。

Setter 立即更新 Harness 配置，包括在轮次进行中。更改影响下一个轮次快照，而非当前正在运行的 Provider 请求。

`setResources()` 接受具体资源，并在每次调用时发射 `resources_update` 事件，包含浅拷贝的当前和先前资源。应用程序拥有从磁盘或其他来源加载/重新加载资源的责任，并应使用新值调用 `setResources()`。

`getResources()` 返回浅拷贝的当前资源。它是实时配置读取，而非上一轮快照。

### 轮次快照

轮次快照是用于一次 LLM 轮次的具体状态。由 `createTurnState()` 创建，包含：

- 持久化的会话消息
- 解析后的资源
- 解析后的系统提示词
- 模型
- 推理级别
- 所有工具
- 活跃工具
- 流式选项
- 派生的会话 ID

静态选项值直接使用。系统提示词提供者回调在每次 `createTurnState()` 调用时被调用一次。该轮次的所有逻辑使用同一个快照。

资源数组在创建快照时浅拷贝。单个技能 (skill) 和提示词模板 (prompt-template) 对象不会被深拷贝。

流式选项在创建快照时浅拷贝。`headers` 和 `metadata` 映射浅拷贝；其值不会被深拷贝。`getApiKeyAndHeaders()` 的凭证在每个 Provider 请求时解析（以便过期令牌可以刷新），但配置的流式选项和派生的会话 ID 来自当前轮次快照。

### 会话

会话只包含持久化的条目。会话读取返回持久化的状态，不包括排队的写入。

会话存储实现必须将叶节点变更持久化为 `leaf` 条目。`setLeafId()` 不是纯内存的游标更新；它追加一个持久化条目，其 `targetId` 是活跃的树叶节点或 `null`（根）。重新打开存储必须从最新的持久化叶节点影响条目重建当前叶节点。

### 待写入的会话条目

在操作活跃期间请求的会话写入被排队为待写入的会话条目。待写入基于会话条目的形状（不含生成的字段：`id`、`parentId`、`timestamp`）。

待写入的会话条目总是被持久化。它们在保存点、操作结算和失败清理时刷新。

公开的待写入/会话外观 API 已规划但尚未实现。

## 操作阶段

Harness 有明确的阶段：

```ts
type AgentHarnessPhase = "idle" | "turn" | "compaction" | "branch_summary" | "retry";
```

结构性操作要求 `phase === "idle"`，并在第一个 `await` 前同步设置阶段：

- `prompt`
- `skill`
- `promptFromTemplate`
- `compact`
- `navigateTree`

在 Harness 非空闲时启动另一个结构性操作会以 `AgentHarnessError` 代码 `"busy"` 拒绝。

以下操作在适当时的轮次中允许：

- `steer`
- `followUp`
- `nextTurn`
- `abort`
- 运行时配置设置器

阶段/结算语义仍在临时状态，需要完整的生命周期审查。

## 轮次执行

`prompt`、`skill` 和 `promptFromTemplate` 遵循相同的流程：

1. 断言空闲并将阶段设为 `"turn"`
2. 使用 `createTurnState()` 创建轮次快照
3. 从该快照派生出调用文本
4. 使用 `executeTurn()` 执行轮次

`skill` 和 `promptFromTemplate` 从传递给轮次的同一快照解析其资源。它们不单独解析资源。

`steer`、`followUp` 和 `nextTurn` 接受文本加可选图片，并在内部创建用户消息。`nextTurn` 消息在下一轮用户发起轮次之前插入。

队列模式是动态的，非轮次快照化的：

- `getSteeringMode()` / `setSteeringMode()`
- `getFollowUpMode()` / `setFollowUpMode()`

在运行期间更改队列模式会影响下一次队列排空。队列排空发生在安全点。

## 保存点

保存点发生在助手轮次及其工具结果消息完成后。

在保存点，Harness：

1. 在该轮次的 Agent 发射消息后刷新待写入的会话条目
2. 如果底层循环可能继续，创建新的轮次快照
3. 在下一个 Provider 请求之前应用新上下文/模型/推理级别/流式选项/会话 ID 状态

这使得在轮次期间进行的模型、推理级别、工具、资源、流式选项和系统提示词更改能够影响同一运行中的下一轮，而永远不会修改正在进行的 Provider 请求。由于 Provider 传输读取已被 `AssistantMessageStream` 解耦，保存点工作和钩子结算可以直接等待，以保持转录/会话排序的确定性。循环回调在保存点不会重新创建。

底层循环在 Provider 边界将 Harness 的 `ThinkingLevel` 转换为 Provider 的 `reasoning`：

- `"off"` → `undefined`
- 其他所有推理级别直接传递

`agent_end` 时无需刷新状态，除了刷新剩余的待写入会话条目和清除操作阶段。确切的 `settled` 事件时序仍在审查中。

如果系统提示词回调在启动 `prompt`、`skill` 或 `promptFromTemplate` 时抛出，操作以 `AgentHarnessError` 拒绝，Harness 返回空闲状态。如果它在 `prepareNextTurn` 创建的保存点快照中抛出，底层 Agent 运行会记录一条助手错误消息。

## 钩子和事件

目标钩子系统在 [hooks.md](./hooks.md) 中描述。

摘要：

- `AgentHarness` 发射类型化钩子事件并消费类型化结果
- 单个钩子实现拥有注册、清理、来源和结果归约器
- 观察性和变更钩子使用同一个事件特定的 `on()` API；事件结果类型决定处理程序是否可以返回结果
- 产生结果的事件由类型化归约器表归约；应用特定钩子仅为应用特定的产生结果的事件添加归约器
- 钩子注册来源是注册上的旁元数据（sidecar metadata）。资源和工具来源属于应用特定的具体值类型
- 钩子上下文应为普通的外观对象，而非原始内部实现或延迟绑定的 getter 迷宫

事件载荷描述正在发生的事情。Harness getter 描述未来快照的最新配置。钩子和监听器结算应在可能时按生命周期顺序等待；传输背压在 Harness 层之下由 `AssistantMessageStream` 处理，因此 Harness 不需要一个单独的事件异步队列来保持 SSE 或 WebSocket 读取继续进行。

## 计划的会话外观

Session 外观限制了从事件/钩子中调用的 API。它使用 `AgentHarness` 作为内部状态源。

```ts
interface SessionFacade {
  steer(text: string, options?: { images?: ImageContent[] }): void;
  followUp(text: string, options?: { images?: ImageContent[] }): void;
  nextTurn(text: string, options?: { images?: ImageContent[] }): void;
  setModel(model: Model<any>): void;
  setThinkingLevel(level: ThinkingLevel): void;
  setActiveTools(toolNames: string[]): void;
  setResources(resources: AgentHarnessResources): void;
}
```

规则：

- 所有外观方法都是异步安全的：它们修改 Harness 状态并记录待写入会话条目，但从不直接写入存储
- 没有公开的 `getModel()`/`getThinkingLevel()` 返回快照值。钩子必须接收当前值作为事件载荷的一部分
- 没有 `waitForIdle()`。外部代码应使用 `runWhenIdle()` 模式以避免死锁
- 没有 `prompt()`/`skill()`/`compact()`/`navigateTree()`。结构操作在事件内部被限制，以防止重入混乱

## 中止

Abort 流程：

1. 通过 `finishRun()` 信号通知取消当前运行
2. 发射 `abort` 事件（暴露原因）
3. 等待运行结算（通过 `activeRun.promise`）
4. 如果仍有排队消息，在结算后发射 `settled` 事件
5. 返回中止时的结果摘要

中止时不会销毁队列。调用 `abort()` 后，Harness 返回空闲状态，排队消息保持未消费状态，因此恢复时不会丢失。

## 压缩和树导航

压缩和树导航是结构性操作：

- require `phase === "idle"`（与轮次相同的规则）
- 在压缩/导航期间释放 idle 之前，`prompt` 等会收到 `busy` 错误
- 压缩将压缩摘要消息写入会话并可选地生成其自己的叶条目
- 树导航将 `branch_summary` 条目写入会话，然后更新叶条目

压缩和树导航都有 `before_*` 事件，允许扩展合并上下文信息或取消操作。

## 测试组织

- `test/harness/agent-harness.test.ts` — AgentHarness 单元测试（配置、状态、队列、轮次执行）
- `test/harness/agent-harness-stream.test.ts` — 流式场景
- `test/harness/session.test.ts` — Session 测试
- `test/harness/storage.test.ts` — 存储实现测试
- `test/harness/repo.test.ts` — 仓库实现测试
- `test/harness/nodejs-env.test.ts` — NodeExecutionEnv 测试
- `test/harness/compaction.test.ts` — 压缩测试
- `test/harness/skills.test.ts` — 技能加载测试
- `test/harness/system-prompt.test.ts` — 系统提示词测试
- `test/harness/prompt-templates.test.ts` — 提示词模板测试
- `test/harness/truncate.test.ts` — 截断测试

## 实现待办事项

### 1. 添加显式的工具注册表读/更新语义

（已完成 — `Map<string, TTool>` 带 `activeToolNames` 数组。）

### 2. 设计每个 `AgentHarness` 的模型注册表

（改期 — 使用传入的 `Model<any>` 实例，没有注册表。）

### 3. 完整的 `AgentHarness` 生命周期/状态审查

状态：进行中

已完成：
- 移除了构造函数的 `void syncFromTree()`、`syncFromTree()`、`liveOperationId` 和 `shell()`
- 添加了 `createTurnState()`、`applyTurnState()` 和 `executeTurn()`
- 添加了显式的 `phase` 替代布尔型 idle 状态
- 保存点刷新上下文、模型、推理级别、流式选项和会话快照状态
- 待写入的会话条目使用无生成字段的会话条目形状
- 待写入的会话条目在保存点、结算和失败清理时刷新
- `steer`、`followUp` 和 `nextTurn` 从文本加可选图片创建用户消息
- `nextTurn` 消息在新的用户提示词之前插入
- 结构性压缩/树操作使用 `finally` 恢复阶段
- 公开的 Harness 失败将子系统原因归一化为 `AgentHarnessError`
- 待写入的会话条目逐个刷新，不会在失败时丢弃
- 如果队列更新通知失败，队列排空会回滚
- `message_end` 持久化发生在订阅者通知之前
- `abort()` 在通知前信号取消，但仍然通过通知错误等待空闲
- 空闲时的模型/推理/工具更新在提交到内存状态之前验证并持久化
- `setLeafId()` 持久化持久的 `leaf` 条目，以便树导航在存储重新打开后存活

剩余：
- 最终确定阶段/空闲语义
- 审计 `settled` 是否可能过早触发
- 使 `settled` 回调内的会话写入确定性
- 审计 `agent_end` 前后的 follow-up 行为
- 实现自动压缩决策点
- 实现重试处理
- 验证 `before_agent_start` 钩子语义与 coding-agent 一致
- 决定 `before_agent_start` 是否需要更多轮次信息，如工具/工具片段
- 记录或更改忙时的运行时配置事件时序
- 审计 `abort()` 屏障语义

### 4. 实现通用的钩子/事件扩展机制

（已完成 — 见 [hooks.md](./hooks.md)）

### 5. 快速实现半持久化 Harness/会话恢复

（改期）

### 6. 最终生命周期加固套件

### 7. 后续 coding-agent 迁移计划

### 已完成的实现待办事项

### 8. 从 `AgentHarness` 移除 `Agent` 依赖

（已完成 — 使用 `agentLoop()`/`runAgentLoop()` 纯函数）

### 9. 完成策展的 Provider/流式配置

（已完成 — 添加了 `AgentHarnessStreamOptions`、`streamOptions` 和 `applyStreamOptionsPatch`）

### 10. 完成底层 `Result` 清理

（已完成 — 详细列表见原文）

剩余：
- 无。

注意：

- 保持底层能力/辅助 API 不抛出（返回 `Result`）
- 保持会话存储/仓库/会话 API 抛出类型化 `SessionError`
- 保持公开的结构化 Harness 失败归一化为 `AgentHarnessError`
- 保持 Node 特定 API 隔离在 `src/harness/env/nodejs.ts`、Node 支持的存储/会话实现或显式的 Node 入口点下
- 审计通用 Harness 工具中是否有 Node 全局变量
- 审计包导出，使浏览器/通用导入不拉入 Node 专用模块
- 随着 API 的演进，持续扩展 `ExecutionEnv` 和 Shell 输出契约测试
