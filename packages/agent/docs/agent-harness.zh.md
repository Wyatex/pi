# AgentHarness 生命周期

`AgentHarness` 是底层 agent 循环之上的编排层。它拥有会话持久化、运行时配置、资源解析、操作锁定和面向扩展的突变语义。

本文档描述了当前的方向和已实现的行为。一些扩展/会话外观的细节已被规划并明确列出。

## 最终生命周期目标

Harness 监听器和钩子应该能够闭包 `AgentHarness` 实例，并从任何允许调用公开 harness API 的事件中调用它们。这些调用不得破坏飞行中的轮次快照、重排持久化的转录条目、丢失待写入的数据、死锁结算或将 harness 置于错误的阶段。

预期的规则是：

- 结构操作在忙碌时保持被拒绝
- 队列操作在文档化的轮次安全点被接受
- 运行时配置设置器更新未来快照，而不突变当前的提供者请求
- 在忙碌时进行的会话写入被持久化排队并以确定性顺序刷新
- getter 返回最新的 harness 配置，而不是飞行中的快照
- 监听器/钩子当前不接收 facade；如果它们闭包原始 harness 并在活跃运行期间调用结算 API（如 `waitForIdle()`），则可能死锁。未来的 facade 应该暴露 `runWhenIdle()` 替代方案。

最终的生命周期加固将通过广泛的监听器/钩子重入性测试套件来证明这些保证。

## 错误处理

当前的划分是：

- 底层能力和辅助功能使用 `Result<TValue, TError>`，预期失败被包含且不得抛出，如 `ExecutionEnv`、文件系统/shell 操作、shell 输出捕获、资源加载和压缩辅助功能
- 高级突变/编排 API（如 `Session` 和 `AgentHarness`）拒绝/抛出而不是返回可被忽略的裸结果
- 公开 `AgentHarness` 失败在实际可行的情况下归一化为 `AgentHarnessError`；子系统错误保留为 `cause`

Harness 事件观察已提交的状态。公开 mutators 在提交前验证所需输入和持久性（如果实际可行），然后等待通知。如果钩子或订阅者在提交后失败，状态变更不会被回滚，且公开方法以 `AgentHarnessError` 代码 `"hook"` 拒绝。

## 状态模型

harness 将状态分为四类。

### Harness 配置

Harness 配置是由应用程序或扩展设置的最新运行时配置：

- model
- thinking level
- tools
- active tool names
- resources
- stream options
- system prompt 或 system prompt provider

Getter 返回 harness 配置。它们不返回飞行中提供者请求使用的快照。

Setter 立即更新 harness 配置，包括在轮次飞行期间。更改影响下一轮快照，而不是当前运行的提供者请求。

`setResources()` 接受具体资源并在每次调用时发出 `resources_update`，带有浅复制的当前和先前资源。应用程序拥有从磁盘或其他源加载/重新加载资源的职责，并应使用新值调用 `setResources()`。

`getResources()` 返回浅复制的当前资源。它是实时配置读取，而不是最后一轮快照。

### Turn snapshot

一轮快照是用于一个 LLM 轮的 concrete state。它由 `createTurnState()` 创建，包含：

- 持久化的会话消息
- 解析的资源
- 解析的系统提示
- model
- thinking level
- 所有工具
- active tools
- stream options
- 派生的会话 id

静态选项值被直接使用。系统提示 provider 回调在每次 `createTurnState()` 调用时执行一次。该轮的所有逻辑使用相同的快照。

资源数组在创建快照时被浅复制。单个 skill 和 prompt-template 对象不被深复制。

Stream options 在创建快照时被浅复制。`headers` 和 `metadata` map 被浅复制；它们的值不被深复制。来自 `getApiKeyAndHeaders()` 的凭据按提供者请求解析，以便过期的令牌可以刷新，但配置的 stream options 和派生的会话 id 来自当前轮快照。

### Session

Session 仅包含持久化的条目。Session 读取返回持久化状态，不包括排队中的写入。

Session 存储实现必须将 leaf 更改持久化为 `leaf` 条目。`setLeafId()` 不是内存-only cursor 更新；它附加一个持久化条目，其 `targetId` 是活动树叶或根节点的 `null`。重新打开存储必须从最新的持久化叶影响条目重建当前叶。

### Pending session writes

在操作活动期间请求的会话写入被排队为待处理会话写入。待处理写入基于会话条目形状，不包含生成字段（`id`、`parentId`、`timestamp`）。

待处理会话写入总是被持久化。它们在保存点、操作结算和失败清理时刷新。

计划了一个公开的待处理写入/会话外观 API，但尚未实现。

## 操作阶段

Harness 有一个明确的阶段：

```ts
type AgentHarnessPhase = "idle" | "turn" | "compaction" | "branch_summary" | "retry";
```

结构操作需要 `phase === "idle"`，并在第一个 `await` 之前同步设置阶段：

- `prompt`
- `skill`
- `promptFromTemplate`
- `compact`
- `navigateTree`

当 harness 不处于空闲状态时启动另一个结构操作会拒绝并抛出 `AgentHarnessError` 代码 `"busy"`。

以下操作在适当的轮次期间允许：

- `steer`
- `followUp`
- `nextTurn`
- `abort`
- 运行时配置设置器

阶段/结算语义仍然是临时的，需要完整生命周期传递。

## 轮次执行

`prompt`、`skill` 和 `promptFromTemplate` 遵循相同的流程：

1. 断言空闲并将阶段设置为 `"turn"`。
2. 使用 `createTurnState()` 创建一轮快照。
3. 从该快照派生调用文本。
4. 使用 `executeTurn()` 执行轮次。

`skill` 和 `promptFromTemplate` 从传递给轮的同一快照解析资源。它们不单独解析资源。

`steer`、`followUp` 和 `nextTurn` 接受文本加可选图像并在内部创建用户消息。`nextTurn` 消息在下一个用户发起的轮次中插入到新用户消息之前。

队列模式是实时的，不是轮次快照：

- `getSteeringMode()` / `setSteeringMode()`
- `getFollowUpMode()` / `setFollowUpMode()`

在运行期间更改队列模式会影响下一队列排水。队列排水发生在安全点。

## 保存点

保存点在助手轮及其工具结果消息完成后发生。

在保存点，harness：

1. 在该轮的 agent 发出消息后刷新待处理会话写入
2. 如果底层循环可能继续则创建新的轮次快照
3. 在下一次提供者请求之前应用新鲜上下文/model/thinking-level/stream-options/session-id 状态

这允许在轮次期间进行的 model、thinking level、tool、resource、stream option 和 system prompt 更改影响同一运行中的下一轮，同时从不突变飞行中的提供者请求。循环回调不在保存点重新创建。

底层循环在提供者边界将 harness `ThinkingLevel` 转换为提供者 `reasoning`：

- `"off"` -> `undefined`
- 所有其他 thinking level 通过

除了刷新剩余的待处理会话写入和清除操作阶段外，不需要在 `agent_end` 上刷新状态。确切的 `settled` 事件时间仍在审查中。

如果系统提示回调在启动 `prompt`、`skill` 或 `promptFromTemplate` 时抛出异常，则操作拒绝并抛出 `AgentHarnessError`，且 harness 返回空闲。如果它从 `prepareNextTurn` 创建的保存点快照抛出异常，则底层 agent 运行记录助手错误消息。

## Hooks 和事件

目标钩子系统在 [hooks.md](./hooks.md) 中描述。

总结：

- `AgentHarness` 发出类型化的钩子事件并消费类型化的结果。
- 单个 hooks 实现拥有注册、清理、来源和结果 reducer。
- 观察性和突变 hook 使用一个事件特定的 `on()` API；事件结果类型确定处理器是否可以返回结果。
- 产生结果的 event 由类型化 reducer table 减少；应用程序特定 hook 只为应用程序特定结果产生 event 添加 reducer。
- Hook 注册 provenance 是注册上的 sidecar metadata。资源和工具 provenance 属于应用程序特定 concrete value types。
- Hook context 应该是 facade 的 plain object，而不是 raw internals 或 late-bound getter mazes。

Event payloads 描述正在发生的事情。Harness getters 描述未来快照的最新配置。

## 计划的 Session facade

扩展最终应该与 harness-scoped `HarnessSession` facade 交互，而不是原始 session。Facade 应该包装内部 session 并强制 harness 待处理写入排序语义。一旦存在，hooks 和 event listeners 可以接收一个上下文，暴露完整的 `AgentHarness` 加会话 facade，而不给予直接访问无序的原始会话写入。

计划的读取语义：

- reads 委托给持久化会话状态
- reads 不包括排队的待处理写入

计划的写入语义：

- idle: 立即持久化
- busy: 排队为待处理会话写入

一个计划的 diagnostics API 可能明确暴露待处理写入：

```ts
getPendingWrites(): readonly PendingSessionWrite[]
```

Agent 发出的消息在 `message_end` 上被持久化以保留转录顺序。待处理的扩展/会话写入在保存点在这些消息之后刷新。

## Abort

Abort 在轮次期间允许。它中止底层运行并清除 steering/follow-up 队列。

Abort 不清除 `nextTurn` 消息。使用 `nextTurn()` 排队的消息在中止后幸存，并在下一个用户发起的轮次中插入到用户消息之前。

Abort 不丢弃待处理会话写入。如果到达保存点，则待处理写入在下次保存点刷新，或在 `agent_end`，或在操作失败清理时刷新。

Abort barrier 语义仍然需要审计。

## Compaction 和树导航

Compaction 和树导航是结构会话突变。

它们仅在空闲时允许且不排队。它们在持久化会话状态上操作。下一个提示创建新的轮次快照。

分支摘要生成是树导航操作的一部分。

Auto-compaction 和 retry decision points 在 `AgentHarness` 中尚未实现。

## Test organization

Harness tests 应按区域保持专注，而不是增长一个大型 catch-all 文件。

当前结构：

- `packages/agent/test/harness/agent-harness.test.ts`: core lifecycle 和 public API behavior。
- `packages/agent/test/harness/agent-harness-stream.test.ts`: stream options 和 provider hook semantics。

首选的未来结构：

- `agent-harness-resources.test.ts`: resource snapshot/loading semantics。
- `agent-harness-tools.test.ts`: tool registry getters, active-tool semantics, 和 update events。
- `agent-harness-lifecycle.test.ts`: phase/save-point/settled/reentrancy behavior。

使用 `pi-ai` faux provider (`registerFauxProvider`, `fauxAssistantMessage`) 进行确定性 harness/provider tests。Faux response factories 可以检查 `StreamOptions`，调用 `options.onPayload`，并在没有真实 provider API 或网络访问的情况下返回脚本化的助手消息。

Harness coverage 与默认包测试运行分开配置：

```bash
npm run test:harness
npm run coverage:harness
```

`coverage:harness` 运行 `test/harness/**/*.test.ts` 并为 `src/harness/**/*.ts` 以及它直接练习的非 harness runtime files (`src/agent.ts` 和 `src/agent-loop.ts`) 报告覆盖率到 `coverage/harness`。类型-only dependencies（如 `src/types.ts`）不包含在内，因为它们没有有意义的运行时覆盖率。

## Implementation todo

此列表跟踪在将 `AgentHarness` 视为迁移就绪之前的剩余工作。Active/planned items 按从易到难的顺序排列。Completed items 归档在底部。

### 1. Add explicit tool registry read/update semantics

Status: In progress

Done:

- Added `setTools(tools, activeToolNames?)`.
- Added `setActiveTools(toolNames)`.
- Invalid active tool names reject with `AgentHarnessError`.
- Added generic app tool shape via `AgentHarness<TSkill, TPromptTemplate, TTool>`.
- Exported `QueueMode` from core types.
- Added `AgentHarnessOptions.steeringMode` and `followUpMode`.
- Added live `getSteeringMode()` / `setSteeringMode()` and `getFollowUpMode()` / `setFollowUpMode()`.

Remaining:

- Add `getTools()` semantics.
- Add `getActiveTools()` semantics.
- Decide and implement tool update observability events.
- Include active-tool-only updates in the runtime config observability plan.

### 2. Design per-`AgentHarness` model registry

Status: Planned

Done:

- Current `setModel()` behavior is preserved.

Remaining:

- Decide how applications supply the model registry.
- Decide whether the harness stores concrete `Model` objects, model references, or both.
- Validate model selection against the registry.
- Define model change semantics during active turns and save points.

### 3. Full `AgentHarness` lifecycle/state pass

Status: In progress

Done:

- Removed constructor `void syncFromTree()`, `syncFromTree()`, `liveOperationId`, and `shell()`.
- Added `createTurnState()`, `applyTurnState()`, and `executeTurn()`.
- Added explicit `phase` in place of boolean idle state.
- Save points refresh context, model, thinking level, stream options, and session snapshot state.
- Pending session writes use session-entry shapes without generated fields.
- Pending session writes flush at save points, settlement, and failure cleanup.
- `steer`, `followUp`, and `nextTurn` create user messages from text plus optional images.
- `nextTurn` messages are inserted before the new user prompt.
- Structural compaction/tree operations restore phase with `finally`.
- Public harness failures normalize subsystem causes to `AgentHarnessError`.
- Pending session writes flush one-by-one and are not dropped on failure.
- Queue drains roll back if queue-update notification fails.
- `message_end` persistence happens before subscriber notification.
- `abort()` signals cancellation before notifications and still waits for idle through notification errors.
- Idle model/thinking/tool updates validate and persist before committing in-memory state.
- `setLeafId()` persists durable `leaf` entries so tree navigation survives storage reopen.

Remaining:

- Finalize phase/idle semantics.
- Audit whether `settled` can fire too early.
- Make session writes inside `settled` callbacks deterministic.
- Audit follow-up behavior around `agent_end`.
- Implement auto-compaction decision point.
- Implement retry handling.
- Verify `before_agent_start` hook semantics against coding-agent.
- Decide whether `before_agent_start` needs more turn info such as tools/tool snippets.
- Document or change runtime config event timing while busy.
- Audit `abort()` barrier semantics.

### 4. Implement generic hook/event extension mechanism

Status: Designed in [hooks.md](./hooks.md), not implemented

Done:

- Removed `AgentHarnessContext`.
- Hooks receive only event payloads.
- `emitHook(event)` derives the hook type from `event.type`.
- Provider request/payload hooks have ordered transform semantics.

Remaining:

- Add `HookEvent`, `ResultOf`, registration options with generic source metadata, and the single `AgentHarnessHooks` implementation.
- Move result chaining out of `AgentHarness` into reducer functions.
- Type-check base harness reducers so every result-producing `AgentHarnessEvent` has reducer semantics.
- Make `AgentHarness` accept and expose the concrete hooks instance with constructor inference for app-specific hooks.
- Define the initial harness/context facades exposed through hook context.
- Preserve current provider hook behavior, including stream option patch deletion semantics.
- Add parity tests for reducer semantics: transform chaining, patch chaining, early block/cancel, cleanup, source metadata, and typed app-specific reducer coverage.

### 5. Final lifecycle hardening suite

Status: Planned

Done:

- None.

Remaining:

- Add broad listener/hook reentrancy tests across relevant events.
- Test runtime config setters from low-level lifecycle events and harness events.
- Test runtime config observability for model, thinking, resources, tools, active tools, and stream options.
- Test resource/tool/model/thinking/stream-option updates during active turns and save points.
- Test session writes from listeners and hooks, including `settled` writes.
- Test queue operations from turn events, tool events, and provider hooks.
- Test rejected structural operations while busy.
- Test abort from listeners/hooks.
- Test getter behavior during active operations.
- Test deterministic ordering of agent-emitted messages and pending listener writes.
- Test no deadlocks when async listeners call harness APIs and await them.
- Test phase cleanup through success, provider error, hook error, abort, compaction, and tree navigation.

### 6. Later coding-agent migration plan

Status: Planned

Done:

- None.

Remaining:

- Map coding-agent resources to sourced loaders.
- Keep app-level resource dedupe/provenance outside the harness.
- Adapt extension loading to the future hook/session facade.
- Preserve UI/session behavior outside core.
- Move coding-agent stream/auth/retry/header behavior onto harness stream configuration and provider hooks.

---

## Completed implementation todo

### 7. Remove `Agent` dependency from `AgentHarness`

Status: Done

Done:

- `AgentHarness` calls `runAgentLoop()` directly.
- Harness owns run lifecycle, abort controller, queue draining, provider stream config, event reduction, session persistence, pending write flushing, and save-point snapshots.
- Harness tests cover prompt construction, queue draining, abort behavior, save-point refresh, pending write ordering, awaited listener settlement, tool hooks, and provider stream wrapping.

Remaining:

- None.

Notes:

- Broader listener/hook reentrancy coverage is tracked in item 5.

### 8. Finish curated provider/stream configuration

Status: Done

Done:

- Added curated `AgentHarnessOptions.streamOptions`, `getStreamOptions()`, and `setStreamOptions()`.
- Stream options, headers, metadata, and derived session id are snapshotted per turn.
- Harness-owned stream wrapper calls `streamSimple()` and keeps lifecycle-owned `signal` and `reasoning` from the low-level loop.
- `getApiKeyAndHeaders()` resolves credentials per provider request.
- `before_provider_request`, `before_provider_payload`, and `after_provider_response` hooks are implemented.
- Stream option patching supports explicit field deletion and ordered hook chaining.
- `agent-harness-stream.test.ts` covers forwarding, auth merge, hook patching/deletion/chaining, payload hooks, and busy/save-point snapshot behavior.

Remaining:

- None.

### 9. Complete low-level `Result` cleanup

Status: Done

Done:

- Added generic `Result<TValue, TError>` plus helpers.
- Updated `ExecutionEnv` and `NodeExecutionEnv` to return typed results for filesystem/process operations.
- Split filesystem and shell capabilities.
- Moved JSONL session storage/repo onto filesystem picks instead of direct Node imports.
- Added `ExecutionEnv.appendFile()` for streaming append use cases.
- Updated skill and prompt-template loaders to consume `ExecutionEnv` results.
- Updated shell output capture to return a result and use `ExecutionEnv`, including full-output spill via `appendFile()`.
- Removed `NodeExecutionEnv` from browser-safe root exports.
- Replaced `Buffer` usage in generic truncation utilities with runtime-neutral UTF-8 handling.
- Converted compaction and branch-summary helpers to typed result returns.
- Added `readTextLines()` so JSONL metadata loading reads only the header line.
- Removed no-op abort handling from Node filesystem methods where cancellation is not meaningful.
- Mapped filesystem errors crossing the session boundary to typed `SessionError`.
- Added typed branch-summary errors and cause-aware public harness error normalization.
- Resource loaders report structured diagnostics for non-`not_found` filesystem failures.
- Expanded `NodeExecutionEnv` tests for file operations, exec errors, aborts, callbacks, timeouts, and shell-output spill.

Remaining:

- None.

Notes:

- Keep low-level capability/helper APIs non-throwing where they return `Result`.
- Keep session storage/repo/session APIs throwing typed `SessionError`.
- Keep public structural harness failures normalized to `AgentHarnessError`.
- Keep Node-specific APIs isolated under `src/harness/env/nodejs.ts`, Node-backed storage/session implementations, or explicit Node-only entry points.
- Audit generic harness utilities for Node globals as APIs are added.
- Audit package exports so browser/generic imports do not pull Node-only modules.
- Keep expanding `ExecutionEnv` and shell-output contract tests as APIs evolve.
