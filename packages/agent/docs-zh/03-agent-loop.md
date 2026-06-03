# Loop 引擎

`src/agent-loop.ts` 是整个 Agent 的核心引擎。它包含一组纯函数，负责 LLM 流式请求、工具调用编排、事件发射等核心逻辑。`Agent` 类的高层 API 最终都委托给这里的函数执行。

## 目录

1. [总体架构](#总体架构)
2. [入口函数](#入口函数)
3. [主循环 (runLoop)](#主循环-runloop)
4. [流式响应 (streamAssistantResponse)](#流式响应-streamassistantresponse)
5. [工具执行](#工具执行)
6. [工具调用生命周期详解](#工具调用生命周期详解)
7. [辅助函数](#辅助函数)

---

## 总体架构

```
Agent 类 API                     agent-loop.ts 纯函数
┌─────────────────┐           ┌──────────────────────────┐
│ agent.prompt()  │──────────→│ runAgentLoop()           │
│ agent.continue()│──────────→│ runAgentLoopContinue()   │
│ agent.steer()   │──排队──→  │ agentLoop() (generator)  │
│ agent.followUp()│──排队──→  │ agentLoopContinue()      │
└─────────────────┘           └──────────────────────────┘
                                       │
                              ┌────────┴────────┐
                              │    runLoop()     │
                              │  (主控制循环)    │
                              └────────┬────────┘
                         ┌──────────────┼──────────────┐
                         ▼              ▼              ▼
                 streamAssistant   executeTool     pollSteering
                 Response()        Calls()         /消费队列
```

### 事件接收器

```typescript
export type AgentEventSink = (event: AgentEvent) => Promise<void> | void;
```

所有事件通过此类型函数派发。

---

## 入口函数

### Generator 版本 (用于 Agent 类)

```typescript
export function agentLoop(config: AgentLoopConfig): Generator<void, AgentMessage[]>;
export function agentLoopContinue(config: AgentLoopConfig): Generator<void, AgentMessage[]>;
```

这两个 generator 函数用于 `Agent` 类内部的协作式调度。调用 `next()` 后执行到下一个暂停点（等待工具结果或 LLM 响应），返回控制权给调用者。

### 完整运行版本

```typescript
export async function runAgentLoop(config: AgentLoopConfig): Promise<AgentMessage[]>;
export async function runAgentLoopContinue(config: AgentLoopConfig): Promise<AgentMessage[]>;
```

这两个 async 函数是完整的一次性运行入口，内部使用 generator 版本直到完成。

---

## 主循环 (runLoop)

```typescript
async function runLoop(
  config: AgentLoopConfig,
  stream: EventStream<AgentEvent, AgentMessage[]>,
  isContinue?: boolean,
): Promise<AgentMessage[]>
```

这是整个 Agent 执行的核心循环：

### 循环步骤

1. **消费 Steering 队列**（除非 `skipInitialSteeringPoll`）
   - 从配置中取出 steering 消息
   - 如果有，生成 `turn_end` 事件返回给调用者

2. **调用 LLM**
   - 调用 `streamAssistantResponse()` 发射流式事件
   - 等待 LLM 返回完整的助手消息

3. **如果有工具调用**：
   - 调用 `executeToolCalls()` 执行所有工具
   - 工具结果转为 `ToolResultMessage` 追加到消息列表
   - 触发 `turn_end` 事件

4. **如果没有工具调用**（纯文本响应）：
   - 直接触发 `turn_end` 事件

5. **消费 Follow-up 队列**
   - 从配置中取出 follow-up 消息
   - 如果有，继续下一轮（回到步骤 2）

6. **`shouldStopAfterTurn` 钩子**
   - 如果返回 `true` 且没有排队消息，停止循环
   - 如果返回 `true` 但有排队消息，继续消费

7. **`prepareNextTurn` 钩子**
   - 如果返回消息，将这些消息注入为下一轮的用户输入

8. 循环直到所有条件满足后发射 `agent_end`

### 决策逻辑

```
for each turn:
  1. poll steering queue → if messages, inject and continue
  2. stream LLM response
  3. if tool calls: execute tools → append results → turn_end
  4. else: turn_end (no tool calls)
  5. poll followUp queue → if messages, inject and continue
  6. check shouldStopAfterTurn → if true, stop
  7. check prepareNextTurn → if messages, inject and continue
```

---

## 流式响应 (streamAssistantResponse)

```typescript
async function streamAssistantResponse(
  config: AgentLoopConfig,
  stream: EventStream<AgentEvent, AgentMessage[]>,
): Promise<{ message: AssistantMessage; stopReason: StopReason }>
```

此函数负责：

1. 获取 API key 和 headers（通过 `config.getApiKeyAndHeaders` 或 `config.streamOptions`）
2. 调用 LLM 的流式 API（通过 `config.streamFn`）
3. 实时发射事件：
   - `message_start` — 初始消息结构
   - `message_update` — 文本增量、思考增量、工具调用开始/增量/结束
   - 逐步构建完整的 `AssistantMessage`
4. 等待流结束，返回完整的消息和停止原因

### 事件流式发射

在流式响应过程中，每收到一个 LLM 块就发射对应事件：

- 文本块 → `message_update` with `text_delta`
- 思考块 → `message_update` with `thinking_delta`
- 工具调用开始 → `message_update` with `toolcall_start`
- 工具调用增量 → `message_update` with `toolcall_delta`
- 工具调用结束 → `message_update` with `toolcall_end`
- 流结束 → `message_end`

---

## 工具执行

### 入口

```typescript
async function executeToolCalls(
  assistantMessage: AssistantMessage,
  config: AgentLoopConfig,
  stream: EventStream<AgentEvent, AgentMessage[]>,
): Promise<FinalizedToolCallEntry[]>
```

根据 `config.defaultExecutionMode` 决定串行或并行执行，并检查 `shouldTerminateToolBatch()`。

### 串行执行

```typescript
async function executeToolCallsSequential(
  assistantMessage: AssistantMessage,
  toolCalls: AgentToolCall[],
  config: AgentLoopConfig,
  stream: EventStream<AgentEvent, AgentMessage[]>,
): Promise<ExecutedToolCallBatch[]>
```

- 逐个执行工具调用
- 每个工具执行前先 `prepareToolCall()`（调用 `beforeToolCall` 钩子）
- 执行后 `finalizeExecutedToolCall()`（调用 `afterToolCall` 钩子）
- 如果某个工具返回 `terminate: true`，停止后续工具执行

### 并行执行

```typescript
async function executeToolCallsParallel(
  assistantMessage: AssistantMessage,
  toolCalls: AgentToolCall[],
  config: AgentLoopConfig,
  stream: EventStream<AgentEvent, AgentMessage[]>,
): Promise<ExecutedToolCallBatch[]>
```

- 将所有工具调用分组为批次
- 每批次内串行执行 `prepareToolCall`（before 钩子）
- 所有批次内的工具并行执行
- 所有批次内的工具串行进行 `finalizeExecutedToolCall`（after 钩子）
- 批次间按模式决策

---

## 工具调用生命周期详解

### 完整流程

```
助手消息中的 tool calls
        │
        ▼
prepareToolCall() ──→ beforeToolCall 钩子
        │                 （可修改参数、中止）
        ▼
executePreparedToolCall() ──→ tool.execute()
        │                        │
        │                   ┌────┴────┐
        │                   │ 成功/失败 │
        │                   └────┬────┘
        │                        │
        ▼                        │
finalizeExecutedToolCall() ◄─────┘
        │
        ├── afterToolCall 钩子（可修改结果、标记错误）
        │
        ▼
emitToolExecutionEnd() ──→ tool_execution_end 事件
        │
        ▼
createToolResultMessage() → ToolResultMessage
        │
        ▼
emitToolResultMessage() → 追加到消息列表
```

### prepareToolCall

```typescript
async function prepareToolCall(
  currentContext: AgentContext,
  tool: AgentTool<any>,
  toolCall: AgentToolCall,
  assistantMessage: AssistantMessage,
  config: AgentLoopConfig,
  signal?: AbortSignal,
): Promise<ImmediateToolCallOutcome>
```

1. 解析工具调用参数（JSON parse）
2. 调用 `tool.prepareArguments()`（如果存在）
3. 调用 `config.beforeToolCall` 钩子
4. 发射 `tool_execution_start` 事件
5. 返回准备好的调用

### executePreparedToolCall

```typescript
async function executePreparedToolCall(...): Promise<ExecutedToolCallOutcome>
```

1. 调用 `tool.execute()`
2. 工具执行期间通过 `onUpdate` 回调发射 `tool_execution_update` 事件
3. 捕获异常转为错误结果
4. 返回执行结果

### finalizeExecutedToolCall

```typescript
async function finalizeExecutedToolCall(...): Promise<FinalizedToolCallOutcome>
```

1. 调用 `config.afterToolCall` 钩子
2. 钩子可修改 `content`、`details`、`terminate`、`isError`
3. 返回最终的确定性结果

---

## 辅助函数

| 函数 | 说明 |
|------|------|
| `createErrorToolResult(message)` | 创建包含错误信息的工具结果 |
| `emitToolExecutionEnd(...)` | 发射 `tool_execution_end` 事件 |
| `createToolResultMessage(...)` | 将 FinalizedToolCallOutcome 转为 ToolResultMessage |
| `emitToolResultMessage(...)` | 发射工具结果消息事件 |
| `prepareToolCallArguments(...)` | 解析和准备工具调用参数 |
| `shouldTerminateToolBatch(...)` | 检查批次是否应终止 |
