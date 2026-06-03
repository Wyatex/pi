# HTTP 流式代理

`src/proxy.ts` 实现了通过 HTTP SSE（Server-Sent Events）将 LLM Provider 的流式响应转发给远程代理服务器的功能。

## 目录

1. [应用场景](#应用场景)
2. [核心类型](#核心类型)
3. [ProxyMessageEventStream](#proxymessageeventstream)
4. [streamProxy 函数](#streamproxy-函数)
5. [processProxyEvent 函数](#processproxyevent-函数)
6. [数据流](#数据流)

---

## 应用场景

当 Agent 在受限环境（如浏览器、边缘函数）中运行时，无法直接调用 LLM Provider API。此时可以将 Agent 的 LLM 请求通过 HTTP 转发给一个代理服务器，由代理服务器与 LLM Provider 通信，然后将流式响应转发回来。

```
Agent (受限环境)         代理服务器            LLM Provider
     │                      │                      │
     │── HTTP POST ────────→│── API request ──────→│
     │                      │                      │
     │   SSE stream ◄───────│── stream response ◄──│
     │                      │                      │
     │── abort (可选) ─────→│                      │
```

---

## 核心类型

### ProxyAssistantMessageEvent

```typescript
export type ProxyAssistantMessageEvent =
  | { type: "start" }
  | { type: "text_start"; contentIndex: number }
  | { type: "text_delta"; contentIndex: number; delta: string }
  | { type: "text_end"; contentIndex: number; contentSignature?: string }
  | { type: "thinking_start"; contentIndex: number }
  | { type: "thinking_delta"; contentIndex: number; delta: string }
  | { type: "thinking_end"; contentIndex: number; contentSignature?: string }
  | { type: "toolcall_start"; contentIndex: number; id: string; toolName: string }
  | { type: "toolcall_delta"; contentIndex: number; delta: string }
  | { type: "toolcall_end"; contentIndex: number }
  | { type: "done"; reason: "stop" | "length" | "toolUse"; usage: AssistantMessage["usage"] }
  | { type: "error"; reason: "aborted" | "error"; errorMessage?: string; usage: AssistantMessage["usage"] };
```

这些事件类型覆盖了 LLM 流式响应的所有阶段：

- `start`: 响应开始
- `text_*`: 文本内容的开始/增量/结束（支持 `contentSignature` 用于验证）
- `thinking_*`: 思考过程的开始/增量/结束
- `toolcall_*`: 工具调用的开始/增量/结束
- `done`: 正常结束（含 token 使用量）
- `error`: 异常结束（中止或错误）

### ProxySerializableStreamOptions

```typescript
type ProxySerializableStreamOptions = Pick<
  SimpleStreamOptions,
  "maxTokens" | "temperature" | "topP" | "stop" | "thinking" | "metadata"
>;
```

这是可序列化并发送给代理服务器的流式选项子集。排除了不可序列化的字段（如 `signal`、`onEvent`）。

### ProxyStreamOptions

```typescript
export interface ProxyStreamOptions extends ProxySerializableStreamOptions {
  proxyEndpoint?: string;           // 代理服务器 URL
  extraHeaders?: Record<string, string>;  // 额外的 HTTP 头
  proxyTimeoutMs?: number;           // 超时时间
}
```

---

## ProxyMessageEventStream

```typescript
class ProxyMessageEventStream extends EventStream<ProxyAssistantMessageEvent, AssistantMessage | undefined> {
  constructor() {
    super();
    this._resolveAbort = this._abortController.abort.bind(this._abortController);
  }
}
```

继承自 `EventStream`，专门用于代理消息的流式事件。内部管理一个 `AbortController` 用于取消。

---

## streamProxy 函数

```typescript
export function streamProxy(
  model: Model<any>,
  context: Context,
  options?: ProxyStreamOptions,
): ProxyMessageEventStream
```

这是代理的核心函数，返回一个 `ProxyMessageEventStream`。

### 内部逻辑

1. **构建请求选项**: `buildProxyRequestOptions()` 从 `ProxyStreamOptions` 提取可序列化字段
2. **获取 API 密钥**: 从 `options.streamOptions.getApiKeyAndHeaders` 获取
3. **构建请求体**: 包含 `model`、`provider`、`context`（消息列表 + 系统提示词）、`options`
4. **发送 HTTP 请求**: 使用 `fetch()` 发送 POST 请求到代理端点（默认 `/api/stream`）
5. **读取 SSE 流**: 使用 `ReadableStreamDefaultReader` 逐行读取
6. **解析事件**: 将 SSE 行解析为 `ProxyAssistantMessageEvent`
7. **发射事件**: 通过 `_enqueue()` 发射到事件流

### 中止处理

```typescript
const abortHandler = () => {
  if (reader) {
    reader.cancel("Request aborted by user").catch(() => {});
  }
};
```

当外部调用 `abort()` 时，取消 HTTP 流读取。

### URL 构建

代理请求的 URL 由以下部分组成：

- 基础 URL: 从 `model.proxyEndpoint` 或 `options.proxyEndpoint` 或默认 `/api/stream` 获取
- 认证头: 从 `options.streamOptions.getApiKeyAndHeaders` 获取，通过 `buildHeaders` 构建

---

## processProxyEvent 函数

```typescript
function processProxyEvent(event: ProxyAssistantMessageEvent, message: AssistantMessage): void
```

将 `ProxyAssistantMessageEvent` 转换为 `AssistantMessage` 的内部表示：

| 代理事件 | 对消息的影响 |
|----------|-------------|
| `start` | 不修改消息 |
| `text_start` | 在 `contentIndex` 位置创建新的文本块 |
| `text_delta` | 向对应文本块追加文本 |
| `text_end` | 标记文本块完成 |
| `thinking_start` | 在 `contentIndex` 位置创建新的思考块 |
| `thinking_delta` | 向对应思考块追加文本 |
| `thinking_end` | 标记思考块完成 |
| `toolcall_start` | 在 `contentIndex` 位置创建新的工具调用块（含 `id` 和 `name`） |
| `toolcall_delta` | 向对应工具调用的参数 JSON 追加增量 |
| `toolcall_end` | 标记工具调用块完成 |
| `done` | 设置 `stopReason` 和 `usage` |
| `error` | 设置 `stopReason` 为 `error`/`aborted` 和 `errorMessage`，设置 `usage` |

---

## 数据流

```
调用方                                proxy.ts                   代理服务器
  │                                    │                          │
  │  streamProxy(model, ctx, opt)      │                          │
  │  ───────────────────────────────→  │                          │
  │                                    │                          │
  │  返回 ProxyMessageEventStream      │                          │
  │  ←───────────────────────────────  │                          │
  │                                    │                          │
  │  for await (const event of stream) │                          │
  │  ───────────────────────────────→  │  HTTP POST /api/stream    │
  │                                    │ ────────────────────────→ │
  │                                    │                          │
  │  ◄── SSE: start ────────────────── │  ◄─── SSE events ─────── │
  │  ◄── SSE: text_start ───────────── │                          │
  │  ◄── SSE: text_delta ────────────  │                          │
  │  ◄── SSE: text_end ─────────────── │                          │
  │  ◄── SSE: toolcall_start ───────── │                          │
  │  ◄── SSE: toolcall_delta ───────── │                          │
  │  ◄── SSE: toolcall_end ─────────── │                          │
  │  ◄── SSE: done ─────────────────── │                          │
  │                                    │                          │
  │  stream.waitForResult()            │                          │
  │  → AssistantMessage                │                          │
```
