# AgentHarness 钩子系统设计

<!-- 从 jot 3utlzkxy 同步。后续直接在仓库中编辑此文件。 -->

最终设计。

## 核心模型

事件通过类型只读幻影 (phantom) 携带其结果类型：

```ts
declare const HookResult: unique symbol;

interface HookEvent<TType extends string, TResult = void> {
  type: TType;
  readonly [HookResult]?: TResult;
}

type ResultOf<E> = E extends { readonly [HookResult]?: infer R } ? R : void;

type HookHandler<E, Ctx> = (
  event: E,
  ctx: Ctx,
  signal?: AbortSignal,
) => ResultOf<E> | void | Promise<ResultOf<E> | void>;

type HookObserver<E, Ctx> = (
  event: E,
  ctx: Ctx,
  signal?: AbortSignal,
) => void | Promise<void>;
```

示例：

```ts
interface ContextEvent extends HookEvent<"context", { messages?: AgentMessage[] }> {
  type: "context";
  messages: AgentMessage[];
}

interface ToolCallEvent extends HookEvent<"tool_call", { block?: boolean; reason?: string }> {
  type: "tool_call";
  toolName: string;
  input: Record<string, unknown>;
}

interface MessageEndEvent extends HookEvent<"message_end"> {
  type: "message_end";
  message: AgentMessage;
}
```

没有结果映射表。没有规范表格。事件类型定义其自己的结果。

## 钩子接口

```ts
interface AgentHarnessHooks<E extends HookEvent<string, unknown>, Ctx> {
  context: Ctx;

  setContext(ctx: Ctx): void;

  observe(handler: HookObserver<E, Ctx>): () => void;

  on<TType extends E["type"]>(
    type: TType,
    handler: HookHandler<Extract<E, { type: TType }>, Ctx>,
  ): () => void;

  emit<TEvent extends E>(
    event: TEvent,
    signal?: AbortSignal,
  ): Promise<ResultOf<TEvent> | undefined>;

  addCleanup(cleanup: () => void | Promise<void>): () => void;

  clear(): Promise<void>;
  dispose(): Promise<void>;
}
```

重要的区分：

- `observe()` 看到所有事件，只读，返回值被忽略
- `on(type, handler)` 参与该事件的语义
- `emit(event)` 是 `AgentHarness` 唯一调用的方法
- `clear()` 移除观察者/处理器并运行清理

## 默认实现内部

```ts
class DefaultAgentHarnessHooks<E extends HookEvent<string, unknown>, Ctx>
  implements AgentHarnessHooks<E, Ctx> {
  context: Ctx;

  private observers = new Set<HookObserver<E, Ctx>>();
  private handlers = new Map<string, Set<HookHandler<any, Ctx>>>();
  private cleanups = new Set<() => void | Promise<void>>();

  constructor(ctx: Ctx) {
    this.context = ctx;
  }

  setContext(ctx: Ctx): void {
    this.context = ctx;
  }

  observe(handler: HookObserver<E, Ctx>): () => void {
    this.observers.add(handler);
    return () => this.observers.delete(handler);
  }

  on(type, handler): () => void {
    let handlers = this.handlers.get(type);
    if (!handlers) {
      handlers = new Set();
      this.handlers.set(type, handlers);
    }
    handlers.add(handler);
    return () => handlers.delete(handler);
  }

  async emit(event, signal?) {
    for (const observer of this.observers) {
      await observer(event, this.context, signal);
    }

    switch (event.type) {
      case "context":
        return this.emitContext(event, signal);
      case "before_provider_request":
        return this.emitBeforeProviderRequest(event, signal);
      case "before_provider_payload":
        return this.emitBeforeProviderPayload(event, signal);
      case "before_agent_start":
        return this.emitBeforeAgentStart(event, signal);
      case "tool_call":
        return this.emitToolCall(event, signal);
      case "tool_result":
        return this.emitToolResult(event, signal);
      case "session_before_compact":
      case "session_before_tree":
        return this.emitFirstCancelOrLast(event, signal);
      default:
        await this.emitObservationHandlers(event, signal);
        return undefined;
    }
  }
}
```

实现内部的类型转换是可接受的，因为 `Map<string, ...>` 失去了具体性。公开 API 保持类型化。

## 变更语义

### 观察

```ts
await hooks.emit({ type: "message_end", message }, signal);
```

观察者运行。`message_end` 处理器运行。除非该事件后来获得了结果类型，返回值被忽略。

### 上下文转换

处理器按序运行。每个处理器看到当前消息。

```ts
let current = event;

for (const handler of handlers("context")) {
  const result = await handler(current, ctx, signal);
  if (result?.messages) {
    current = { ...current, messages: result.messages };
  }
}

return current.messages === event.messages ? undefined : { messages: current.messages };
```

### Provider 请求 / 载荷

顺序转换。每个处理器看到上一个输出。

```ts
let current = event;

for (const handler of handlers("before_provider_payload")) {
  const result = await handler(current, ctx, signal);
  if (result !== undefined) {
    current = { ...current, payload: result.payload };
  }
}

return changed ? { payload: current.payload } : undefined;
```

### Before agent start

收集注入的消息，链式处理系统提示词。

```ts
let systemPrompt = event.systemPrompt;
const messages = [];

for (const handler of handlers("before_agent_start")) {
  const result = await handler({ ...event, systemPrompt }, ctx, signal);
  if (result?.messages) messages.push(...result.messages);
  if (result?.systemPrompt !== undefined) systemPrompt = result.systemPrompt;
}

return messages.length || systemPrompt !== event.systemPrompt
  ? { messages, systemPrompt }
  : undefined;
```

### 工具调用

顺序执行，阻塞时提前退出。

```ts
for (const handler of handlers("tool_call")) {
  const result = await handler(event, ctx, signal);
  if (result?.block) return result;
}
```

### 工具结果

顺序补丁累积。每个处理器看到当前已补丁的结果。

```ts
let current = event;
let modified = false;

for (const handler of handlers("tool_result")) {
  const result = await handler(current, ctx, signal);
  if (!result) continue;

  current = {
    ...current,
    content: result.content ?? current.content,
    details: result.details ?? current.details,
    isError: result.isError ?? current.isError,
  };

  modified = true;
}

return modified
  ? { content: current.content, details: current.details, isError: current.isError }
  : undefined;
```

### Session-before 事件

顺序执行，提前取消时退出。

```ts
let last;

for (const handler of handlers(event.type)) {
  const result = await handler(event, ctx, signal);
  if (!result) continue;
  last = result;
  if (result.cancel) return result;
}

return last;
```

## Harness 使用方式

Harness 只做这些：

```ts
await this.hooks.emit(event, signal);
```

或：

```ts
const result = await this.hooks.emit({ type: "context", messages }, signal);
return result?.messages ?? messages;
```

Harness 不存储处理器、不链式连接监听器、不了解扩展策略。

## 上下文

钩子系统应该是可恢复的。宿主应用程序调整上下文并在适当的时候调用 `setContext()`。

未来的设计应考虑：

- 上下文对象能否安全捕获？它是普通 Object？
- 上下文快照是否与轮次快照绑定？还是宿主应用程序提供的单个共享对象？
- `setContext()` 是否应该同步通知所有观察者？

当前设计：`context` 是钩子系统持有的普通值。`emit()` 将其传递给处理器。`setContext()` 替换它但不通知。

## 后续的扩展加载

扩展可以通过钩子注册表添加行为。

加载路径：

1. 宿主应用程序加载扩展
2. 每个扩展调用 `hooks.on("tool_call", handler)` 或 `hooks.observe(observer)`
3. 扩展可以通过闭包捕获自己的状态
4. 当扩展生命周期结束时，它们调用返回的取消订阅函数或等待 `hooks.clear()`
5. 钩子实现跟踪来源信息（扩展名称、版本、来源路径）

来源元数据：

```ts
interface HookRegistrationSource {
  extensionName: string;
  extensionVersion?: string;
  sourcePath?: string;
}
```

`on()` 和 `observe()` 接受可选的来源元数据。钩子系统存储它但不直接使用它。上层工具（如调试 UI、审计日志）可以查询来源信息。

## 寻找漏洞

### 1. 错误策略必须明确

钩子处理器中的错误不应使 Harness 崩溃。当前行为：

- 观察者错误：被吞掉或单独处理（待定）
- 结果处理器错误：如果处理器已修改状态，则使事件结果不确定。当前策略：第一个错误传播，Harness 拒绝，钩子系统保持有状态

更好的策略：隔离每个处理器，收集错误，根据映射表策略归约。

### 2. 来源元数据很重要

当多个扩展注册处理器时，来源信息对于调试、审计和治理至关重要。

### 3. 某些扩展能力是注册表而非钩子

工具注册、模型注册、资源路径发现不应通过钩子系统。它们应是独立的具体注册表，钩子只是访问它们的一种方式。

### 4. 现有的 coding-agent 事件可以表示

所有 coding-agent 扩展点都可以映射到钩子事件类型。见原文对照表。

### 5. 需要保持完全相同的旧语义

从 coding-agent 迁移时，特殊情况必须复制：

- `input`: 转换链，`handled` 短路
- `user_bash`: 第一个有意义的结果获胜
- `message_end`: 替换必须保持相同角色
- `before_agent_start`: `ctx.getSystemPrompt()` 必须反映当前链式提示词
- `resources_discover`: 聚合路径并保留扩展来源
- `tool_call`: 参数修改对后续处理器可见
- `tool_result`: 后续处理器看到先前的补丁

设计允许所有这些，但默认/coding 钩子实现必须编码它们。

### 6. `emit()` switch 可能遗漏自定义变更事件

当添加新的变更事件类型时，`emit()` 中的 switch 必须更新。这由类型系统强制执行：`AgentHarnessEventResultMap` 为每个事件类型定义结果类型。

### 7. 观察者语义有意受限

观察者看到事件但无法阻止或修改它们。这保持了与变更处理器的清晰职责分离。观察者应该永远无法影响执行；它们只能观察。

## 结论

钩子系统设计采用**事件驱动、类型安全、关注点分离**的方法：

- `HookEvent<TType, TResult>` 使用幻影类型在类型级别将结果类型关联到事件
- `AgentHarnessHooks` 接口区分观察者和变更处理器
- 变更语义有明确的规则：顺序执行、变换链、提前退出
- 来源信息是设计的显式部分
- 扩展可以干净地注册和取消注册
- 通过 `dispose()` 进行清理，确保不会泄漏资源
