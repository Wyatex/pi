# AgentHarness 类

`src/harness/agent-harness.ts` 中的 `AgentHarness` 类是生产级 Agent 编排的核心。它整合了核心层的 Agent 循环、会话持久化、技能系统、提示词模板、上下文压缩和 Hook 事件体系。

## 目录

1. [设计目标](#设计目标)
2. [内部状态](#内部状态)
3. [构造函数](#构造函数)
4. [事件与 Hook 系统](#事件与-hook-系统)
5. [核心方法](#核心方法)
6. [工具管理](#工具管理)
7. [会话与持久化](#会话与持久化)
8. [压缩与分支导航](#压缩与分支导航)
9. [配置管理](#配置管理)
10. [生命周期控制](#生命周期控制)
11. [完整调用流程](#完整调用流程)

---

## 设计目标

`AgentHarness` 解决的问题：

- **有状态管理**: 在多个 prompt/skill 调用之间保持模型、推理级别、工具、资源的配置一致性
- **自动会话持久化**: 每次消息交互自动写入会话存储
- **技能和模板系统**: 支持按名称调用预加载的技能和提示词模板
- **上下文压缩**: 当上下文窗口达到阈值时自动压缩历史
- **分支导航**: 支持在会话树中回退到任意节点
- **Hook 事件**: 丰富的事件体系，允许外部在生命周期各阶段介入
- **并发安全**: 防止并发操作，确保状态一致性

---

## 内部状态

### 阶段 (Phase)

```typescript
export type AgentHarnessPhase = "idle" | "turn" | "compaction" | "tree_navigation" | "error";
```

### AgentHarnessTurnState

每一轮执行时都创建快照状态：

```typescript
interface AgentHarnessTurnState<TSkill, TPromptTemplate, TTool> {
  model: Model<any>;
  thinkingLevel: ThinkingLevel;
  systemPrompt: string;
  activeTools: TTool[];
  resources: AgentHarnessResources<TSkill, TPromptTemplate>;
  streamOptions: AgentHarnessStreamOptions;
  skills: TSkill[];
  promptTemplates: TPromptTemplate[];
}
```

### 内部属性

| 属性 | 类型 | 说明 |
|------|------|------|
| `env` | `ExecutionEnv` | 执行环境 |
| `session` | `Session` | 当前会话 |
| `model` | `Model<any>` | 当前模型 |
| `thinkingLevel` | `ThinkingLevel` | 推理级别 |
| `tools` | `Map<string, TTool>` | 完整工具注册表 |
| `activeToolNames` | `string[]` | 激活的工具名称 |
| `activeTurnState` | `AgentHarnessTurnState` | 当前轮次快照 |
| `phase` | `AgentHarnessPhase` | 当前阶段 |
| `pendingSessionWrites` | `PendingSessionWrite[]` | 待写入的会话条目 |
| `steeringQueue` / `followUpQueue` | `AgentMessage[]` | 消息队列 |
| `nextTurnQueue` | `AgentMessage[]` | 下轮消息队列 |
| `handlers` | `Map<string, Set<Handler>>` | Hook 处理器注册表 |
| `streamOptions` | `AgentHarnessStreamOptions` | 流式选项 |
| `resources` | `AgentHarnessResources` | 资源 |
| `nextTurnCount` | `number` | 排队等待的下轮消息数 |

---

## 构造函数

```typescript
export class AgentHarness<
  TSkill extends Skill = Skill,
  TPromptTemplate extends PromptTemplate = PromptTemplate,
  TTool extends AgentTool = AgentTool,
> {
  constructor(options: AgentHarnessOptions<TSkill, TPromptTemplate, TTool>);
```

构造函数初始化所有内部状态，并验证工具名是否有重复。

---

## 事件与 Hook 系统

### emitHook — 核心发射方法

```typescript
private async emitHook<TType extends keyof AgentHarnessEventResultMap>(
  type: TType,
  event: AgentHarnessEvent<TSkill, TPromptTemplate>,
  signal?: AbortSignal,
): Promise<AgentHarnessEventResultMap[TType] | void>
```

1. 查找注册的处理器
2. 按序调用每个处理器
3. 如果处理器返回结果，合并到累计结果中
4. 返回最终合并结果

### emitOwn / emitAny

```typescript
private emitOwn(event: AgentHarnessOwnEvent<TSkill, TPromptTemplate>, signal?: AbortSignal): Promise<void>
private emitAny(event: AgentHarnessEvent<TSkill, TPromptTemplate>, signal?: AbortSignal): Promise<void>
```

- `emitOwn`: 只发射 Harness 自有事件
- `emitAny`: 可发射任何事件（自有的或核心层传递的）

### subscribe / on

```typescript
subscribe(listener: (event: AgentHarnessEvent, signal?: AbortSignal) => Promise<void> | void): () => void
on<TType extends keyof AgentHarnessEventResultMap>(
  type: TType,
  handler: ...,
): () => void
```

- `subscribe`: 监听所有事件（只读，不返回结果）
- `on`: 监听特定类型事件（可以返回结果修改行为）

---

## 核心方法

### prompt

```typescript
async prompt(text: string, options?: { images?: ImageContent[] }): Promise<AgentMessage[]>
```

1. 创建用户消息
2. 调用 `executeTurn()` 执行一轮
3. 返回本轮产生的所有消息

### skill

```typescript
async skill(name: string, additionalInstructions?: string): Promise<AgentMessage[]>
```

1. 查找技能
2. 格式化技能调用指令
3. 创建用户消息并执行

### promptFromTemplate

```typescript
async promptFromTemplate(name: string, args: string[] = []): Promise<AgentMessage[]>
```

1. 查找模板
2. 替换参数
3. 创建用户消息并执行

### steer / followUp / nextTurn

```typescript
steer(text: string, options?: { images?: ImageContent[] }): Promise<AgentMessage[]>
followUp(text: string, options?: { images?: ImageContent[] }): Promise<AgentMessage[]>
nextTurn(text: string, options?: { images?: ImageContent[] }): Promise<AgentMessage[]>
```

- `steer`: 高优先级插入到 steering 队列
- `followUp`: 低优先级追加到 follow-up 队列
- `nextTurn`: 追加到下一轮队列（在下一次 prompt/skill/template 调用前消费）

---

## 工具管理

```typescript
getTools(): TTool[]                                      // 获取完整工具列表
setTools(tools: TTool[], activeToolNames?: string[]): Promise<void>  // 设置工具
getActiveTools(): TTool[]                                // 获取当前激活的工具
setActiveTools(toolNames: string[]): Promise<void>        // 仅变更激活的工具名
```

`setTools` 会触发的操作：
1. 更新工具注册表
2. 发送 `tools_update` 事件
3. 如果提供了 `activeToolNames`，更新活跃工具列表到会话

---

## 会话与持久化

### handleAgentEvent — 自动持久化

```typescript
private async handleAgentEvent(event: AgentEvent, signal?: AbortSignal): Promise<void>
```

核心事件处理器，自动将每次交互写入会话：

- `message_end`: 将消息追加到会话，发射事件
- `turn_end`: 发射事件，刷新待写入的会话条目，发射 `save_point`
- `agent_end`: 刷新待写入，设阶段为 idle，发射 `settled`
- 其他事件: 直接转发

### flushPendingSessionWrites

```typescript
private async flushPendingSessionWrites(): Promise<void>
```

将累积的 `pendingSessionWrites`（包含模型变更、推理级别变更、工具变更等）实际写入会话存储。顺序执行以避免写冲突，并将会话写入错误转为 `AgentHarnessError`。

---

## 压缩与分支导航

### compact

```typescript
async compact(
  options?: { model?: Model<any>; customInstructions?: string; ... },
): Promise<CompactResult>
```

上下文压缩流程：

1. 发射 `session_before_compact` 事件
2. 进入 `compaction` 阶段
3. 使用 LLM 生成旧消息的摘要
4. 将摘要写入会话作为压缩条目
5. 发射 `session_compact` 事件
6. 回到 `idle` 阶段
7. 返回压缩详情

### navigateTree

```typescript
async navigateTree(entryId: string | null, options?: {
  summary?: { summary: string; details?: unknown; fromHook?: boolean };
}): Promise<NavigateTreeResult>
```

分支导航流程：

1. 发射 `session_before_tree` 事件
2. 进入 `tree_navigation` 阶段
3. 验证目标条目存在
4. 生成分支摘要（可选）
5. 将会话叶节点移动到目标条目
6. 发射 `session_tree` 事件
7. 回到 `idle` 阶段
8. 返回导航结果

---

## 配置管理

```typescript
getModel(): Model<any>
setModel(model: Model<any>): Promise<void>         // 更新模型并记录到会话
getThinkingLevel(): ThinkingLevel
setThinkingLevel(level: ThinkingLevel): Promise<void>  // 更新推理级别
getSteeringMode(): QueueMode
setSteeringMode(mode: QueueMode): Promise<void>
getFollowUpMode(): QueueMode
setFollowUpMode(mode: QueueMode): Promise<void>
getResources(): AgentHarnessResources<TSkill, TPromptTemplate>
setResources(resources: ...): Promise<void>
getStreamOptions(): AgentHarnessStreamOptions
setStreamOptions(options: ...): Promise<void>
```

所有 setter 方法都通过 `pendingSessionWrites` 记录变更，确保变更在下一个 `save_point` 被持久化。

---

## 生命周期控制

```typescript
abort(): Promise<AbortResult>
waitForIdle(): Promise<void>
```

### abort

1. 中止当前运行（如果有 `finishRun` 回调）
2. 发射 `abort` 事件
3. 等待当前运行完成
4. 发射 `settled` 事件（如果尚有未处理消息）
5. 返回中止时的状态

### waitForIdle

等待 `finishRun` promise 解析，确保当前操作完成。

---

## 完整调用流程

```
prompt("帮我写个文件")
    │
    ▼
executeTurn()
    │
    ├─ 1. createTurnState() — 快照当前配置（模型、工具、资源、流式选项）
    │     ├─ 获取最新会话上下文（模型、推理级别、压缩状态）
    │     ├─ 生成系统提示词
    │     └─ 构建 turn state
    │
    ├─ 2. createLoopConfig() — 构建 AgentLoopConfig
    │     ├─ 注入环境（env）作为 `streamFn`
    │     ├─ 配置工具、before/after 钩子
    │     └─ 配置事件处理器 → handleAgentEvent
    │
    ├─ 3. createStreamFn() — 创建流式函数
    │     ├─ 发射 before_provider_request 事件
    │     ├─ 发射 before_provider_payload 事件
    │     ├─ 调用 provider
    │     └─ 发射 after_provider_response 事件
    │
    ├─ 4. handleAgentEvent — 自动持久化
    │     ├─ message_end → session.appendMessage()
    │     ├─ turn_end → flushPendingSessionWrites()
    │     └─ agent_end → flushPendingSessionWrites() + emit settled
    │
    ├─ 5. runAgentLoop() — 执行核心循环
    │
    └─ 返回本轮产生的消息列表
```
