# Pi 可观测性设计笔记

<!-- 从 jot qe0ikdqs 同步。后续直接在仓库中编辑此文件。 -->

## 目标

使 `packages/ai` 和 `packages/agent`/harness 变得可观测，而不依赖于 OpenTelemetry、Sentry 或任何 APM 供应商。

Pi 应发射稳定、结构化的生命周期事件。外部监听器可以将这些事件转换为 OTel spans、Sentry spans、日志、指标或自定义遥测。

## 心智模型

一个 trace 是一个因果工作树，例如一个用户轮次。

一个 span 是该树中的一个计时操作。通常由 ID（而非对象指针）表示：

```ts
interface SpanRecord {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  startTime: number;
  endTime?: number;
  attributes: Record<string, unknown>;
  status: "ok" | "error";
}
```

示例树：

```text
traceId=t1 spanId=s1 parent=-  name=pi.agent.prompt
traceId=t1 spanId=s2 parent=s1 name=pi.agent.turn
traceId=t1 spanId=s3 parent=s2 name=pi.ai.provider.request
traceId=t1 spanId=s4 parent=s2 name=pi.agent.tool_call
traceId=t1 spanId=s5 parent=s4 name=pi.session.append_entry
```

## 异步上下文

JavaScript 有一个事件循环，但多个异步链可能交错执行。单一的全局 `currentContext` 在并发下会崩溃。

`AsyncLocalStorage` 是 Node 中 async continuations 的 `ThreadLocal` 等价物。它让并发操作保持不同的当前上下文：

```ts
await Promise.all([
  runWithPiContext({ userId: "alice" }, () => harness.prompt("A")),
  runWithPiContext({ userId: "bob" }, () => harness.prompt("B")),
]);
```

深层代码随后可以读取正确的当前上下文，用于当前活动的异步链。

Pi 必须在 Node、Bun、浏览器、Worker 和其他 JS 运行时中运行，因此 ALS 不能是核心抽象。它应该是运行时适配器。

## 核心设计

Pi 拥有一个小的、运行时无关的可观测性抽象：

```ts
export interface PiObservabilityContext {
  traceId?: string;
  currentSpanId?: string;
  userContext?: Record<string, unknown>;
}

export interface PiObservabilityEvent {
  type: "start" | "end" | "error" | "event";
  name: string;
  traceId: string;
  spanId?: string;
  parentSpanId?: string;
  timestamp: number;
  durationMs?: number;
  context?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  error?: { name: string; message: string };
}

export interface PiObservability {
  getContext(): PiObservabilityContext | undefined;
  runWithContext<T>(context: PiObservabilityContext, fn: () => T): T;
  emit(event: PiObservabilityEvent): void;
  hasSubscribers(): boolean;
}
```

公开 API：

```ts
export function configurePiObservability(observability: PiObservability): void;
export function subscribePiObservability(listener: (event: PiObservabilityEvent) => void): () => void;
export function runWithPiContext<T>(userContext: Record<string, unknown>, fn: () => T): T;
export function traceOperation<T>(name: string, payload: Record<string, unknown>, fn: () => T): T;
```

`traceOperation()`：

1. 读取当前上下文
2. 如果缺失则创建 `traceId`
3. 创建新的 `spanId`
4. 使用当前 span 作为 `parentSpanId`
5. 发射 `start`
6. 在子上下文中运行回调
7. 发射 `end` 或 `error`
8. 错误时重新抛出

伪代码：

```ts
function traceOperation<T>(name: string, payload: Record<string, unknown>, fn: () => T): T {
  const parent = getContext();
  const traceId = parent?.traceId ?? createId();
  const spanId = createId();
  const parentSpanId = parent?.currentSpanId;

  const child = { ...parent, traceId, currentSpanId: spanId };

  emit({ type: "start", name, traceId, spanId, parentSpanId, timestamp: Date.now(), context: parent?.userContext, payload });

  return runWithContext(child, () => {
    try {
      const result = fn();
      // Promise-aware 实现会在 settled 后发射 end/error
      emit({ type: "end", name, traceId, spanId, parentSpanId, timestamp: Date.now(), context: child.userContext, payload });
      return result;
    } catch (error) {
      emit({ type: "error", name, traceId, spanId, parentSpanId, timestamp: Date.now(), context: child.userContext, payload, error: serializeError(error) });
      throw error;
    }
  });
}
```

## 运行时适配器

核心包不应导入 Node 专用 API。

可能的实现：

- Node 适配器：`AsyncLocalStorage` 用于上下文，可选的 `diagnostics_channel` 发布
- 浏览器/Worker 回退：本地订阅者集合和有限的手动上下文传播
- Bun/Deno 适配器：使用运行时的特定异步上下文（如果可用）

对于 Node，diagnostics channels 可以用作被动事件总线：

```ts
import { channel } from "diagnostics_channel";
channel("pi.observability").publish(event);
```

订阅者可以创建 OTel/Sentry spans，而无需 monkey-patch pi。

## Pi 发射什么

Pi 发射已经发生的事情。它不直接创建 OTel/Sentry spans。

初始最小事件名称：

```text
pi.agent.prompt
pi.agent.skill
pi.agent.prompt_template
pi.agent.compaction
pi.agent.branch_navigation
pi.agent.session.append_entry
pi.ai.provider.request
```

每个操作发射：

```text
start
end
error
```

后续添加：

```text
pi.agent.turn
pi.agent.tool_call
pi.agent.queue_update
pi.ai.provider.retry
pi.ai.provider.first_token
pi.ai.provider.usage
pi.session.read
pi.session.write
```

## 最小插桩点

### packages/agent

包裹：

- `AgentHarness.prompt()`
- `AgentHarness.skill()`
- `AgentHarness.promptFromTemplate()`
- `AgentHarness.compact()`
- `AgentHarness.navigateTree()`
- `Session.appendTypedEntry()` 或存储追加外观

示例：

```ts
return traceOperation(
  "pi.agent.prompt",
  {
    sessionId: turnState.sessionId,
    provider: turnState.model.provider,
    model: turnState.model.id,
    promptLength: text.length,
    imageCount: options?.images?.length ?? 0,
  },
  () => this.executeTurn(turnState, text, options),
);
```

会话写入：

```ts
return traceOperation(
  "pi.agent.session.append_entry",
  { entryType: entry.type },
  async () => {
    await this.unwrap(this.storage.appendEntry(entry));
    return entry.id;
  },
);
```

### packages/ai

包裹通用的 Provider 边界：

- `streamSimple()`
- `completeSimple()`

示例：

```ts
return traceOperation(
  "pi.ai.provider.request",
  {
    api: model.api,
    provider: model.provider,
    model: model.id,
    sessionId: options.sessionId,
    reasoning: options.reasoning,
  },
  () => actualStreamSimple(model, context, options),
);
```

结束/错误载荷可以包含安全的元数据：

- 停止原因
- 状态码
- 重试次数
- 输入/输出/总 token 数
- 总成本
- 中止/超时标记

## 安全性与脱敏

默认载荷必须安全。

默认安全：

- Provider
- 模型
- API 标识符
- 会话 ID
- 条目类型
- 工具名称
- 状态码
- 停止原因
- Token 计数
- 成本
- 持续时间

默认不安全：

- 提示词
- 补全内容
- 工具参数
- 工具结果
- Shell 输出
- 文件内容
- Provider 请求载荷
- Provider 响应体
- API 密钥
- 头部信息

内容捕获可以在后续阶段通过显式的脱敏钩子选择启用。

## 监听器行为

可观测性绝不能影响 Pi 的执行。

订阅者错误应被吞掉或隔离。Harness 钩子是控制面板，可能影响执行；可观测性订阅者是被动的，绝不能影响执行。

## 用户上下文

用户可以将任意上下文与轮次关联：

```ts
await runWithPiContext(
  {
    userId: "u123",
    orgId: "acme",
    region: "eu",
  },
  () => harness.prompt("fix this"),
);
```

在该异步链内发射的每个事件都包含该上下文：

```ts
{
  type: "start",
  name: "pi.ai.provider.request",
  traceId: "t1",
  spanId: "s3",
  parentSpanId: "s1",
  context: {
    userId: "u123",
    orgId: "acme",
    region: "eu",
  },
  payload: {
    provider: "anthropic",
    model: "claude-sonnet-4",
  },
}
```

OTel 适配器可以将其映射到 span 属性。Sentry 适配器可以将其映射到 Sentry context/spans。自定义用户可以记录 JSON。

## 包的故事

最小的初始包：

```text
packages/observability
  运行时无关的 context + traceOperation + subscribe
```

然后：

```text
packages/ai
  发射 pi.ai.* 事件

packages/agent
  发射 pi.agent.* / pi.session.* 事件
```

可选后续：

```text
packages/observability-node
  AsyncLocalStorage + diagnostics_channel 桥

packages/otel
  订阅 pi 事件并创建 OpenTelemetry spans
```

## 核心论点

Pi 定义一个稳定、安全的事件契约。适配器定义事件去向。

这使得 ai/harness 层的可观测性成为可能，而无需将核心包绑定到 OTel、Sentry、Node 专用 API 或 monkey-patching。
