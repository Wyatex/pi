# Agent 类

`src/agent.ts` 中的 `Agent` 类是核心层的高层 API。它在 `agent-loop.ts` 的纯函数引擎之上包装了状态管理、消息队列、事件系统和生命周期控制。

## 目录

1. [设计目标](#设计目标)
2. [消息转换](#消息转换)
3. [可变更状态](#可变更状态)
4. [配置项 (AgentOptions)](#配置项-agentoptions)
5. [PendingMessageQueue 双队列系统](#pendingmessagequeue-双队列系统)
6. [Agent 类](#agent-类)
7. [生命周期与事件处理](#生命周期与事件处理)

---

## 设计目标

`Agent` 类解决以下问题：

- 管理可变状态（消息列表、工具注册、模型选择）
- 提供 `prompt()` / `continue()` 等简洁的 API
- 支持消息排队（steering 和 follow-up 双队列）
- 事件订阅机制
- 并发安全（防止重复调用）
- 中止和重置能力

---

## 消息转换

```typescript
function defaultConvertToLlm(messages: AgentMessage[]): Message[]
```

将 `AgentMessage[]` 转换为 LLM API 使用的 `Message[]`。对于非标准角色（如 `bashExecution`、`custom`、`branchSummary`、`compactionSummary`），转换成对应的 `user` / `assistant` / `toolResult` 消息：

- `bashExecution` → 格式化为 `user` 消息
- `custom` → 根据 `display` 字段决定是否包含
- `branchSummary` / `compactionSummary` → 格式化为 `user` 消息

---

## 可变更状态

```typescript
type MutableAgentState = Omit<AgentState, "isStreaming" | "streamingMessage" | "pendingToolCalls" | "errorMessage">;
```

`createMutableAgentState()` 创建状态的初始值：

```typescript
function createMutableAgentState(options: AgentOptions = {}): MutableAgentState
```

关键点是 `tools` 和 `messages` 的 getter/setter 设计：

- **tools getter**: 返回当前工具数组
- **tools setter**: 保存新数组（通过赋值触发变更，而非原地修改）
- **messages getter**: 返回当前消息数组
- **messages setter**: 保存新数组

---

## 配置项 (AgentOptions)

```typescript
export interface AgentOptions {
  systemPrompt?: string;              // 系统提示词，默认 ""
  model?: Model<any>;                 // LLM 模型
  thinkingLevel?: ThinkingLevel;      // 推理级别，默认 "off"
  tools?: AgentTool<any>[];           // 初始工具列表
  messages?: AgentMessage[];          // 初始消息历史
  systemPromptFn?: SystemPromptFn;    // 动态系统提示词生成函数
  convertToLlm?: ConvertToLlm;        // 自定义消息转换函数
  streamFn?: StreamFn;                // 流式请求函数
  streamOptions?: StreamOptions;      // 流式选项
  steeringMode?: QueueMode;           // steering 队列模式
  followUpMode?: QueueMode;           // follow-up 队列模式
  maxToolCallBatch?: number;          // 最大批次工具调用数
  getApiKeyAndHeaders?: (model: Model<any>) => Promise<...>; // API 密钥获取
}
```

---

## PendingMessageQueue 双队列系统

Agent 的核心设计是双队列架构：

```typescript
class PendingMessageQueue {
  private queue: AgentMessage[] = [];
  private mode: QueueMode;

  constructor(mode: QueueMode);
  enqueue(message: AgentMessage): void;   // 追加到队列
  hasItems(): boolean;                     // 检查是否有消息
  drain(): AgentMessage[];                 // 取出并清空队列
  clear(): void;                           // 清空队列
}
```

### 两个队列

1. **Steering 队列** (`steeringMode`): 高优先级，用于"引导" Agent 立即转向新任务。在每轮开始时优先被消费。
2. **FollowUp 队列** (`followUpMode`): 低优先级，用于追加后续指令。

**`QueueMode` 控制了队列的行为：**

- `"all"` 模式下，`drain()` 返回所有排队消息；Agent 会将它们一起发送给 LLM
- `"one-at-a-time"` 模式下，Agent 每次只消费一条消息，处理完毕后触发 `turn_end`/`agent_end`，让外部有机会观察中间结果

---

## Agent 类

### 构造函数

```typescript
export class Agent {
  constructor(options: AgentOptions = {});
```

初始化内部状态、创建两个消息队列、保存配置。

### 属性 getter/setter

| 属性 | 类型 | 说明 |
|------|------|------|
| `state` | `AgentState` | 当前状态快照（只读方式的视图） |
| `steeringMode` | `QueueMode` | Steering 队列模式 |
| `followUpMode` | `QueueMode` | Follow-up 队列模式 |
| `signal` | `AbortSignal \| undefined` | 当前运行的中止信号 |

### 消息排队

```typescript
steer(message: AgentMessage): void        // 高优先级插入
followUp(message: AgentMessage): void     // 低优先级追加
clearSteeringQueue(): void                // 清空 steering 队列
clearFollowUpQueue(): void                // 清空 follow-up 队列
clearAllQueues(): void                    // 清空所有队列
hasQueuedMessages(): boolean              // 是否有任何排队消息
```

### 生命周期控制

```typescript
prompt(input: string | AgentMessage | AgentMessage[], images?: ImageContent[]): Promise<void>
continue(): Promise<void>
abort(): void
waitForIdle(): Promise<void>
reset(): void
```

- **`prompt()`**: 发送新提示词。内部调用 `normalizePromptInput()` 将字符串或消息数组标准化为消息列表，然后注入到消息历史中，最后调用 `runPromptMessages()`。
- **`continue()`**: 在没有新用户输入的情况下让 Agent 继续（用于处理工具结果后的后续推理）。调用 `runContinuation()`。
- **`abort()`**: 中止当前运行。
- **`waitForIdle()`**: 等待当前运行完成。
- **`reset()`**: 重置状态到初始值，清空所有消息队列。

### 订阅

```typescript
subscribe(listener: (event: AgentEvent, signal: AbortSignal) => Promise<void> | void): () => void
```

返回取消订阅函数。

---

## 生命周期与事件处理

### runWithLifecycle — 运行生命周期管理

```typescript
private async runWithLifecycle(executor: (signal: AbortSignal) => Promise<void>): Promise<void>
```

这是所有公开入口（prompt/continue）的统一执行框架：

1. 检查 `activeRun`，如果已有运行则抛出错误
2. 创建新的 `AbortController`
3. 设置状态：`isStreaming = true`, `streamingMessage = undefined`, `errorMessage = undefined`
4. 执行 `executor`
5. 捕获异常 → `handleRunFailure(error, aborted)`
6. finally → `finishRun()`

### processEvents — 事件驱动状态更新

```typescript
private async processEvents(event: AgentEvent): Promise<void>
```

这是 Agent 状态更新的核心。对每种事件类型：

| 事件 | 状态变更 |
|------|---------|
| `message_start` | `streamingMessage = event.message` |
| `message_update` | `streamingMessage = event.message` |
| `message_end` | `streamingMessage = undefined`, 消息追加到 `messages[]` |
| `tool_execution_start` | `toolCallId` 加入 `pendingToolCalls` 集合 |
| `tool_execution_end` | `toolCallId` 从 `pendingToolCalls` 删除 |
| `turn_end` | 如果有 `errorMessage`，记录到状态 |
| `agent_end` | `streamingMessage = undefined` |

每次状态变更后，通知所有已注册的监听器。

### createLoopConfig — 构建循环配置

```typescript
private createLoopConfig(options: { skipInitialSteeringPoll?: boolean }): AgentLoopConfig
```

将 Agent 的当前状态（消息、工具、模型、系统提示词）和双队列消息打包成 `AgentLoopConfig`，传递给 `agent-loop.ts` 的循环引擎。这是核心层和循环层的桥梁。

### runPromptMessages / runContinuation

```typescript
private async runPromptMessages(messages: AgentMessage[]): Promise<void>
private async runContinuation(): Promise<void>
```

- `runPromptMessages`: 将消息追加到内部队列，然后用 `runAgentLoop()` 启动新循环
- `runContinuation`: 直接用 `runAgentLoopContinue()` 继续当前循环

### 错误处理

```typescript
private async handleRunFailure(error: unknown, aborted: boolean): Promise<void>
```

- 非中止错误：创建包含错误信息的助手消息，通过 `processEvents` 发射
- 中止错误：通过正常事件流反馈
- 两种情况下都发射 `turn_end` 和 `agent_end` 事件

### finishRun

```typescript
private finishRun(): void
```

清理运行状态：`isStreaming = false`, 清空 `activeRun`, 解析 promise。
