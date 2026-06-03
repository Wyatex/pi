# 核心类型系统

`src/types.ts` 定义了 Agent 核心层（Agent + AgentLoop）的所有类型。这是整个 Agent 框架的数据基础。

## 目录

1. [消息模型 (AgentMessage)](#消息模型-agentmessage)
2. [状态模型 (AgentState)](#状态模型-agentstate)
3. [工具模型 (AgentTool)](#工具模型-agenttool)
4. [事件模型 (AgentEvent)](#事件模型-agentevent)
5. [循环配置 (AgentLoopConfig)](#循环配置-agentloopconfig)
6. [辅助类型](#辅助类型)

---

## 消息模型 (AgentMessage)

```typescript
export type AgentMessage = Message | AgentMessageUnion[keyof AgentMessageUnion];
```

`AgentMessage` 是 Agent 中使用的消息类型，它扩展了 `@earendil-works/pi-ai` 包的 `Message` 类型，增加了自定义消息类型。包含以下角色（role）：

| 角色 | 说明 |
|------|------|
| `user` | 用户消息 |
| `assistant` | 助手回复（含文本、思考过程、工具调用） |
| `toolResult` | 工具执行结果 |
| `bashExecution` | Shell 命令执行记录（含命令、输出、退出码） |
| `custom` | 自定义消息（扩展点） |
| `branchSummary` | 分支摘要消息 |
| `compactionSummary` | 上下文压缩摘要消息 |

### 关键类：AssistantMessage

助手消息是核心，包含：

- `content: (TextContent | ThinkingContent | ToolCallBlock)[]` — 多块内容：文本、思考过程、工具调用
- `usage?: Usage` — token 使用统计
- `stopReason?: StopReason` — 停止原因：`"stop" | "length" | "toolUse" | "aborted" | "error"`
- `errorMessage?: string` — 错误信息
- `model?: string` — 模型名称
- `provider?: string` — 提供商

### 工具调用块 (ToolCallBlock)

```typescript
type ToolCallBlock = {
  type: "toolCall";
  id: string;
  name: string;
  arguments: string; // JSON 字符串
};
```

### 工具结果消息 (ToolResultMessage)

```typescript
type ToolResultMessage = {
  role: "toolResult";
  content: (TextContent | ImageContent)[];
  toolCallId: string;
  toolName: string;
  isError: boolean;
};
```

---

## 状态模型 (AgentState)

```typescript
export interface AgentState {
  systemPrompt: string;              // 系统提示词
  model: Model<any>;                 // 当前使用的模型
  thinkingLevel: ThinkingLevel;      // 推理级别
  tools: AgentTool<any>[];           // 可用工具列表
  messages: AgentMessage[];          // 对话历史
  readonly isStreaming: boolean;     // 是否正在处理
  readonly streamingMessage?: AgentMessage;  // 当前流式输出中的部分消息
  readonly pendingToolCalls: ReadonlySet<string>;  // 正在执行的工具调用 ID 集合
  readonly errorMessage?: string;    // 最近一次失败/取消的错误信息
}
```

`ThinkingLevel` 控制推理深度：

```typescript
export type ThinkingLevel = "off" | "minimal" | "low" | "medium" | "high";
```

`QueueMode` 控制消息排队行为：

```typescript
export type QueueMode = "all" | "one-at-a-time";
```

- `"all"` — 累积所有排队消息
- `"one-at-a-time"` — 每次只处理一条，处理后发射 `turn_end`/`agent_end`

---

## 工具模型 (AgentTool)

```typescript
export interface AgentTool<TParameters extends TSchema = TSchema, TDetails = unknown> {
  label: string;  // 工具的人类可读名称

  // 可选的参数兼容层：将工具调用参数转换为 schema 验证前的格式
  prepareArguments?: (args: unknown) => Static<TParameters>;

  // 执行工具，失败时抛出异常（而非在 content 中编码错误）
  execute: (
    toolCallId: string,
    params: Static<TParameters>,
    signal?: AbortSignal,
    onUpdate?: AgentToolUpdateCallback<TDetails>,  // 流式更新回调
  ) => Promise<AgentToolResult<TDetails>>;

  // 执行模式覆盖
  executionMode?: ToolExecutionMode;
}
```

### AgentToolResult

```typescript
export interface AgentToolResult<T> {
  content: Array<TextContent | ImageContent>;  // 结果内容
  details?: T;         // 可选的结构化详情
  terminate?: boolean; // 设为 true 可提前终止后续工具调用
}
```

`terminate` 是一个关键设计：当某个工具的结果表明不需要继续执行时（如文件读取失败、条件不满足），可以终止当前批次的剩余工具调用。

### 执行模式

```typescript
export type ToolExecutionMode = "sequential" | "parallel";
```

- `"sequential"`: 该工具必须与其他工具调用串行执行
- `"parallel"`: 该工具可以与其他工具调用并发执行

默认模式的决策在 `AgentLoopConfig.defaultExecutionMode` 中控制。

---

## 事件模型 (AgentEvent)

Agent 通过事件流对外暴露执行过程：

```typescript
export type AgentEvent =
  | { type: "message_start"; message: AgentMessage }
  | { type: "message_update"; message: AgentMessage }
  | { type: "message_end"; message: AgentMessage }
  | { type: "tool_execution_start"; toolCallId: string; toolName: string; args: unknown }
  | { type: "tool_execution_update"; toolCallId: string; toolName: string; args: unknown; partialResult: AgentToolResult }
  | { type: "tool_execution_end"; toolCallId: string; toolName: string; args: unknown; result: AgentToolResult }
  | { type: "turn_end"; message: AssistantMessage; toolResults: FinalizedToolCallOutcome[] }
  | { type: "agent_end"; messages: AgentMessage[] };
```

### 事件生命周期

```
prompt() / continue()
    |
    ├── message_start (版本固定消息)
    ├── message_update (流式增量，可能多次)
    ├── message_end (完整助手响应)
    │
    ├── 如果有工具调用：
    │   ├── tool_execution_start (每个工具)
    │   ├── tool_execution_update (可选进度)
    │   └── tool_execution_end (每个工具)
    │
    ├── turn_end (当前轮次结束)
    │   └── （如果有排队消息，开始下一轮）
    │
    └── agent_end (所有排队消息处理完毕)
```

---

## 循环配置 (AgentLoopConfig)

```typescript
export interface AgentLoopConfig extends SimpleStreamOptions {
  systemPrompt: string;
  model: Model<any>;
  messages: AgentMessage[];
  tools?: AgentTool<any>[];
  signal?: AbortSignal;

  // 事件接收器
  onEvent?: AgentEventSink;

  // 钩子函数
  beforeToolCall?: (context: BeforeToolCallContext, signal?: AbortSignal) => BeforeToolCallResult | Promise<BeforeToolCallResult>;
  afterToolCall?: (context: AfterToolCallContext, signal?: AbortSignal) => AfterToolCallResult | Promise<AfterToolCallResult>;
  shouldStopAfterTurn?: (context: ShouldStopAfterTurnContext) => boolean | Promise<boolean>;
  prepareNextTurn?: (context: PrepareNextTurnContext) => AgentMessage[] | Promise<AgentMessage[]>;

  // 工具执行控制
  defaultExecutionMode?: ToolExecutionMode;
  maxToolCallBatch?: number;
  skipInitialSteeringPoll?: boolean;
  skipToolCallBatching?: boolean;
  turnType?: "steer" | "followUp" | "nextTurn";

  // 流式选项
  streamOptions?: StreamOptions;
  getApiKeyAndHeaders?: (model: Model<any>) => Promise<{ apiKey: string; headers?: Record<string, string> } | undefined>;
}
```

### 钩子上下文

**BeforeToolCallContext**: 工具调用前的上下文，包含 `assistantMessage` (触发调用的助手消息)、`toolCall` (工具调用详情)、`args` (已解析的参数)、`context` (AgentContext，含消息和工具列表)。

**AfterToolCallContext**: 工具执行后的上下文，包含执行结果 `result`、是否错误 `isError`、以及 `BeforeToolCallContext` 的所有字段。

**ShouldStopAfterTurnContext**: 包含 `context` (AgentContext)、`event` (turn_end 事件)、`toolResults` (本轮工具结果列表)、`hasQueuedMessages` (是否有排队消息)。

### 工具执行阶段 (FinalizedToolCallOutcome)

```typescript
type FinalizedToolCallOutcome = {
  toolCall: ToolCallBlock;
  result: AgentToolResult<any>;
  isError: boolean;
};
```

这是工具调用经过 `afterToolCall` 钩子处理后的最终结果，会被转成 `ToolResultMessage` 追加到消息列表。

---

## 辅助类型

### StreamFn

```typescript
export type StreamFn = (model: Model<any>, context: Context, options?: StreamOptions) => EventStream;
```

流式响应函数签名。通过 `AgentLoopConfig.streamFn` 注入，默认为 `streamText`。

### AgentContext

```typescript
export interface AgentContext {
  messages: AgentMessage[];
  tools: AgentTool<any>[];
  model: Model<any>;
  systemPrompt: string;
  thinkingLevel: ThinkingLevel;
}
```

Loop 中不可变的状态快照，在每一轮开始时创建。

### EventStream

```typescript
class EventStream<TEvent, TResult> {
  [Symbol.asyncIterator](): AsyncIterator<TEvent>;
  waitForResult(): Promise<TResult>;
}
```

异步可迭代的事件流。用 for-await-of 消费事件，用 `waitForResult()` 等待最终结果。
