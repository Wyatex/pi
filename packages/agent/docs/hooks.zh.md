# AgentHooks 设计

本文档描述了 `AgentHarness` 和应用程序特定 harness 集成的目标钩子系统。

## 目标

- `AgentHarness` 发出钩子事件并消费类型化的结果。
- 钩子注册、来源（provenance）、清理和突变链语义在钩子实现中管理。
- 只有一个注册 API 和一个发射 API。
- 观察性和突变钩子使用相同的注册 API；事件结果类型确定处理器是否可以返回结果。
- 应用程序可以扩展事件联合、上下文类型、来源/来源类型和 reducer，而无需更改 `AgentHarness`。
- 资源和工具在其应用程序特定的具体值类型上携带来源。钩子处理器将来源作为注册侧车元数据携带。

## 值来源

对于非钩子值，来源属于应用程序特定的具体类型。

```ts
interface AppSource {
	path: string;
	scope: "user" | "project" | "temporary";
}

type AppSkill = Skill & { source: AppSource };
type AppPromptTemplate = PromptTemplate & { source: AppSource };
type AppTool = AgentTool & { source: AppSource };
```

Harness 已经接受通用的资源/工具类型，因此不需要 `{ value, source }` 这样的包装器。

```ts
const harness = new AgentHarness<AppSkill, AppPromptTemplate, AppTool>({
	resources: { skills, promptTemplates },
	tools,
	// ...
});
```

像 `loadSourcedSkills()` 和 `loadSourcedPromptTemplates()` 这样的加载器可以在将值传递给 harness 之前将来源元数据映射到应用程序特定的具体值类型。

## 钩子事件类型化

每个钩子事件通过一个类型化的虚拟字段拥有其处理器结果类型。

```ts
declare const HookResult: unique symbol;

export interface HookEvent<TType extends string, TResult = void> {
	type: TType;
	readonly [HookResult]?: TResult;
}

export type ResultOf<TEvent> = TEvent extends { readonly [HookResult]?: infer TResult } ? TResult : void;
```

观察性事件省略结果类型：

```ts
interface MessageStartEvent extends HookEvent<"message_start"> {
	type: "message_start";
	message: AgentMessage;
}
```

突变/策略事件声明其结果类型：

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
```

没有中央结果映射或事件规范表。事件类型本身定义了处理器可以产生的返回类型。

## 钩子处理器和注册选项

处理器是普通函数。来源和清理存在于注册上。

```ts
export type HookCleanup = () => void | Promise<void>;

export type HookHandler<TEvent, TContext> = (
	event: TEvent,
	context: TContext,
	signal?: AbortSignal,
) => ResultOf<TEvent> | void | Promise<ResultOf<TEvent> | void>;

export interface HookRegistrationOptions<TSource> {
	source?: TSource;
	cleanup?: HookCleanup;
}
```

示例：

```ts
hooks.on(
	"context",
	(event, context) => ({ messages: injectContext(event.messages, context) }),
	{
		source: extensionSource,
		cleanup: () => cache.dispose(),
	},
);
```

清理运行一次，要么在返回的取消注册函数被调用时，要么当 `clear()` / `dispose()` 清除注册时。

## Reducers

产生结果的事件需要 reducer。观察性事件不需要。

```ts
type ResultfulEvent<TEvent> = TEvent extends HookEvent<string, infer TResult>
	? [TResult] extends [void]
		? never
		: TEvent
	: never;

type HookRegistration<TContext, TSource> = {
	handler: HookHandler<any, TContext>;
	source?: TSource;
	cleanup?: HookCleanup;
	disposed: boolean;
	order: number;
};

type Reducer<TEvent, TContext, TSource> = (
	event: TEvent,
	registrations: readonly HookRegistration<TContext, TSource>[],
	context: TContext,
	signal?: AbortSignal,
) => Promise<ResultOf<TEvent> | undefined>;

type Reducers<TEvent, TContext, TSource> = {
	[TType in ResultfulEvent<TEvent>["type"]]: Reducer<
		Extract<ResultfulEvent<TEvent>, { type: TType }>,
		TContext,
		TSource
	>;
};
```

Reducer 编码钩子语义，例如：

- `context`：顺序转换；每个处理器看到当前消息。
- `before_provider_request`：顺序补丁/转换；每个处理器看到当前请求状态。
- `before_provider_payload`：顺序负载转换。
- `before_agent_start`：链式 `systemPrompt`；收集注入的消息。
- `tool_call`：相同的可变事件/输入对后续处理器可见；第一个 `{ block: true }` 停止。
- `tool_result`：顺序补丁累积；每个处理器看到当前修补的结果。
- `message_end`：顺序消息替换；替换必须保持原始角色。
- `session_before_*`：第一个 `{ cancel: true }` 停止；否则返回最后一个有意义的结果。

基础 harness reducer 定义一次：

```ts
const agentHarnessReducers = {
	context: reduceContext,
	before_provider_request: reduceBeforeProviderRequest,
	before_provider_payload: reduceBeforeProviderPayload,
	before_agent_start: reduceBeforeAgentStart,
	tool_call: reduceToolCall,
	tool_result: reduceToolResult,
	message_end: reduceMessageEnd,
	session_before_compact: reduceFirstCancelOrLast,
	session_before_tree: reduceFirstCancelOrLast,
} satisfies Reducers<AgentHarnessEvent, AgentHarnessContext, unknown>;
```

如果 `AgentHarnessEvent` 获得新的产生结果的事件，TypeScript 强制更新 reducer 表。

## Single hooks 实现

hooks 实现存储注册并运行 reducer。

```ts
class AgentHarnessHooks<
	TEvent extends HookEvent<string, unknown>,
	TContext,
	TSource = unknown,
> {
	context: TContext;

	constructor(
		context: TContext,
		extraReducers?: ExtraReducers<TEvent, AgentHarnessEvent, TContext, TSource>,
	) {
		this.context = context;
		this.reducers = {
			...agentHarnessReducers,
			...extraReducers,
		} as Reducers<TEvent, TContext, TSource>;
	}

	setContext(context: TContext): void {
		this.context = context;
	}

	on<TType extends TEvent["type"]>(
		type: TType,
		handler: HookHandler<Extract<TEvent, { type: TType }>, TContext>,
		options?: HookRegistrationOptions<TSource>,
	): () => Promise<void> {
		// Store the registration and return unregister.
	}

	async emit<TEmittedEvent extends TEvent>(
		event: TEmittedEvent,
		signal?: AbortSignal,
	): Promise<ResultOf<TEmittedEvent> | undefined> {
		const registrations = this.getRegistrations(event.type);
		const reducer = this.reducers[event.type as keyof typeof this.reducers];

		if (reducer) {
			return reducer(event as never, registrations as never, this.context, signal) as Promise<
				ResultOf<TEmittedEvent> | undefined
			>;
		}

		for (const registration of registrations) {
			await registration.handler(event, this.context, signal);
		}

		return undefined;
	}

	async clear(): Promise<void> {
		// Remove all registrations and run remaining cleanups once in reverse registration order.
	}

	dispose(): Promise<void> {
		return this.clear();
	}
}
```

公开 API：

```ts
hooks.on(...);
hooks.emit(...);
hooks.clear();
hooks.dispose();
```

没有通配符订阅和单独的观察者 API。

## 应用程序特定事件和 reducer

应用程序扩展事件联合。

观察性应用程序事件不需要 reducer：

```ts
interface SessionStartEvent extends HookEvent<"session_start"> {
	type: "session_start";
	reason: "startup" | "reload" | "new" | "resume" | "fork";
}
```

产生结果的应用程序事件需要额外的 reducer：

```ts
type InputResult =
	| { action: "continue" }
	| { action: "transform"; text: string; images?: ImageContent[] }
	| { action: "handled" };

interface InputEvent extends HookEvent<"input", InputResult> {
	type: "input";
	text: string;
	images?: ImageContent[];
	source: "interactive" | "rpc" | "extension";
}
```

```ts
const codingAgentExtraReducers = {
	input: reduceInput,
	user_bash: reduceFirstResult,
	resources_discover: reduceResourcesDiscover,
	session_before_switch: reduceFirstCancelOrLast,
	session_before_fork: reduceFirstCancelOrLast,
} satisfies ExtraReducers<CodingAgentEvent, AgentHarnessEvent, CodingAgentContext, AppSource>;
```

基础 reducer 由 hooks 构造函数包含。应用程序只为应用程序特定的产生结果的事件提供 reducer。

```ts
type CodingAgentEvent =
	| AgentHarnessEvent<AppSkill, AppPromptTemplate, AppTool>
	| SessionStartEvent
	| SessionShutdownEvent
	| InputEvent
	| UserBashEvent
	| ResourcesDiscoverEvent;

const hooks = new AgentHarnessHooks<CodingAgentEvent, CodingAgentContext, AppSource>(
	context,
	codingAgentExtraReducers,
);
```

## Harness 类型化

`AgentHarness` 存储并暴露具体的 hooks 对象。

```ts
type DefaultHooks<TSkill, TPromptTemplate, TTool> = AgentHarnessHooks<
	AgentHarnessEvent<TSkill, TPromptTemplate, TTool>,
	undefined,
	unknown
>;

class AgentHarness<
	TSkill extends Skill = Skill,
	TPromptTemplate extends PromptTemplate = PromptTemplate,
	TTool extends AgentTool = AgentTool,
	THooks = DefaultHooks<TSkill, TPromptTemplate, TTool>,
> {
	readonly hooks: THooks;

	constructor(options: AgentHarnessOptions<TSkill, TPromptTemplate, TTool, THooks>) {
		this.hooks = options.hooks ?? createDefaultHooks();
	}
}
```

当传递自定义 hooks 时，TypeScript 从 `options.hooks` 推断 `THooks`。

```ts
const hooks = new CodingAgentHooks(context, codingAgentExtraReducers);

const harness = new AgentHarness({
	model,
	session,
	hooks,
	resources,
	tools,
});

harness.hooks; // CodingAgentHooks
```

自定义应用程序 API 存在于 `harness.hooks` 上；它们不代理到 `AgentHarness`。

## Harness 用法

Harness 只发射事件并使用类型化的结果。

```ts
await this.hooks.emit({ type: "message_start", message }, signal);
```

```ts
const result = await this.hooks.emit({ type: "context", messages }, signal);
messages = result?.messages ?? messages;
```

```ts
const result = await this.hooks.emit({ type: "tool_call", toolName, input }, signal);
if (result?.block) return blockedToolResult(result.reason);
```

`AgentHarness` 不存储处理器，也不实现钩子链式语义。

## 上下文模型

上下文是由 hooks 实现的普通对象拥有。

```ts
hooks.setContext(nextContext);
```

每次运行的 `AbortSignal` 单独传递给 `emit()` 和处理器。

动态应用程序状态应通过小型 facade 暴露，而不是晚期绑定 getter 迷宫。

示例应用程序上下文：

```ts
interface CodingAgentContext {
	harness: HarnessFacade;
	session: SessionFacade;
	ui: UiFacade;
	models: ModelFacade;
}
```

钩子上下文不应向钩子处理器暴露 `waitForIdle()`。未来的 facade 可以暴露 `runWhenIdle(() => Promise<void>)` 用于安全的延迟工作。

## 清理语义

每个注册最多拥有一个清理。

- 手动取消注册移除注册并运行其清理一次。
- `clear()` 移除所有剩余注册并运行它们的清理一次。
- `dispose()` 调用 `clear()`。
- 清理顺序是反向注册顺序。
- 收集清理错误；清理继续；如果任何清理失败，`clear()` 抛出聚合错误。

## 错误策略

基础 hooks 实现默认可以抛出处理器错误。

加载不受信任/用户扩展的应用程序特定 hooks 应使用继续并报告策略。Reducer 接收注册来源元数据，因此它们可以用来源报告错误：

```ts
for (const registration of registrations) {
	try {
		const result = await registration.handler(event, context, signal);
		// apply result
	} catch (error) {
		reportHookError({
			event: event.type,
			source: registration.source,
			error,
		});
	}
}
```

## 扩展加载草图

应用程序级别的扩展主机拥有扩展加载和非 hooks 注册。Harness 只接收 hooks。

```ts
class ExtensionHost {
	constructor(private readonly hooks: AgentHarnessHooks<CodingAgentEvent, CodingAgentContext, AppSource>) {}

	async load(paths: string[]): Promise<void> {
		for (const path of paths) {
			const extension = await loadExtension(path);
			const source = createExtensionSource(path);

			const api = {
				on: (type, handler, cleanup) => {
					this.hooks.on(type, handler, { source, cleanup });
				},
				registerTool: (tool) => {
					this.tools.set(tool.name, { ...tool, source });
				},
			};

			await extension(api);
		}
	}

	async clear(): Promise<void> {
		this.tools.clear();
		this.commands.clear();
		await this.hooks.clear();
	}
}
```

非 hooks 注册，如工具、命令、标志、快捷键、消息渲染器、提供程序和 OAuth 提供程序，仍然是应用程序级别的问题。
