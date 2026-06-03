# Harness 整体架构与类型系统

`src/harness/types.ts` 是 Harness 层的数据基础，定义了 800+ 行的类型体系。Harness 层是构建在核心层之上的生产级框架。

## 目录

1. [错误类型体系](#错误类型体系)
2. [工具类型 (Result)](#工具类型-result)
3. [Skill 与 PromptTemplate](#skill-与-prompttemplate)
4. [执行环境 (ExecutionEnv)](#执行环境-executionenv)
5. [文件系统与 Shell](#文件系统与-shell)
6. [会话树条目 (SessionTreeEntry)](#会话树条目-sessiontreeentry)
7. [会话存储与仓库](#会话存储与仓库)
8. [Harness 事件体系](#harness-事件体系)
9. [AgentHarnessOptions](#agentharnessoptions)

---

## 错误类型体系

Harness 层定义了丰富的错误类型体系，每种错误都有明确的错误码：

### Result 工具类型

```typescript
export type Result<TValue, TError> =
  | { ok: true; value: TValue }
  | { ok: false; error: TError };

export function ok<TValue, TError>(value: TValue): Result<TValue, TError>;
export function err<TValue, TError>(error: TError): Result<TValue, TError>;
```

Rust 风格的 Result 模式，用于可恢复的错误处理。配套工具：

- `getOrThrow(result)` — 成功返回值，失败抛出
- `getOrUndefined(result)` — 返回值或 undefined
- `toError(error)` — 将 unknown 转为 Error

### 具体错误类型

| 错误类 | 错误码 | 说明 |
|--------|--------|------|
| `FileError` | `not_found`, `permission_denied`, `is_directory`, `not_a_directory`, `already_exists`, `invalid_input`, `unknown` | 文件操作错误 |
| `ExecutionError` | `timeout`, `not_found`, `permission_denied`, `cancelled`, `resource_exhausted`, `invalid_input`, `unknown` | Shell/进程执行错误 |
| `CompactionError` | `aborted`, `summarization_failed` | 上下文压缩错误 |
| `BranchSummaryError` | `aborted`, `summarization_failed` | 分支摘要错误 |
| `SessionError` | `not_found`, `already_exists`, `invalid_session`, `invalid_entry`, `invalid_fork_target`, `storage_failure`, `unknown` | 会话操作错误 |
| `AgentHarnessError` | `tool_duplicate`, `tool_not_found`, `active_tool_not_found`, `session_write_failed`, `compaction_failed`, `invalid_state`, `unknown` | Harness 操作错误 |

---

## Skill 与 PromptTemplate

### Skill

```typescript
export interface Skill {
  name: string;
  description: string;
  content: string;
  arguments?: string;
  fileName: string;
  dirPath: string;
  type?: "agent" | "skill";
  disableModelInvocation?: boolean;
  exclude?: string[];
}
```

技能是从文件系统加载的指令集，包含名称、描述、内容（指令模板）、参数提示和组织信息。

### PromptTemplate

```typescript
export interface PromptTemplate {
  name: string;
  description: string;
  content: string;
  argumentHint: string | undefined;
}
```

提示词模板是从 `.md` 文件加载的提示词模板，支持参数替换。与 Skill 的区别是：Skill 有完整的指令文件格式（含忽略规则），PromptTemplate 是简单的 Markdown 文件。

---

## 执行环境 (ExecutionEnv)

```typescript
export interface ExecutionEnv extends FileSystem, Shell {}
```

`ExecutionEnv` 是文件系统和 Shell 的组合接口。所有环境特定的操作都通过这个接口抽象，使得 Harness 可以在不同运行时（Node.js、浏览器、测试环境）中工作。

### AgentHarnessResources

```typescript
export interface AgentHarnessResources<TSkill extends Skill = Skill, TPromptTemplate extends PromptTemplate = PromptTemplate> {
  skills?: TSkill[];
  promptTemplates?: TPromptTemplate[];
  customInstructions?: string;
  systemPromptSections?: string[];
}
```

这是注入到 Harness 中的资源，包含技能、提示词模板、自定义指令和系统提示词附加段。

---

## 文件系统与 Shell

### FileSystem

```typescript
export interface FileSystem {
  cwd(): string | Promise<string>;
  absolutePath(path: string): Promise<Result<string, FileError>>;
  joinPath(...paths: string[]): string;
  fileInfo(path: string): Promise<Result<FileInfo, FileError>>;
  readTextFile(path: string): Promise<Result<string, FileError>>;
  readTextLines(path: string): Promise<Result<string[], FileError>>;
  writeFile(path: string, content: string): Promise<Result<void, FileError>>;
  appendFile(path: string, content: string): Promise<Result<void, FileError>>;
  listDir(path: string): Promise<Result<FileInfo[], FileError>>;
  exists(path: string): Promise<Result<boolean, FileError>>;
  createDir(path: string, options?: { recursive?: boolean }): Promise<Result<void, FileError>>;
  remove(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<Result<void, FileError>>;
  createTempDir(prefix?: string): Promise<Result<string, FileError>>;
  createTempFile(options?: { prefix?: string; suffix?: string }): Promise<Result<string, FileError>>;
  cleanup(): Promise<void>;
}
```

### Shell

```typescript
export interface Shell {
  exec(command: string, options?: ExecutionEnvExecOptions): Promise<Result<{ exitCode: number }, ExecutionError>>;
}

export interface ExecutionEnvExecOptions {
  timeoutMs?: number;
  onStdout?: (chunk: string) => void;
  onStderr?: (chunk: string) => void;
  abortSignal?: AbortSignal;
  env?: Record<string, string | undefined>;
  cwd?: string;
}
```

### FileInfo

```typescript
export interface FileInfo {
  path: string;
  name: string;
  kind: FileKind;  // "file" | "directory" | "symlink"
  size?: number;
}
```

---

## 会话树条目 (SessionTreeEntry)

会话数据被建模为树形结构，每条记录是一个 `SessionTreeEntry`:

```typescript
export type SessionTreeEntry =
  | MessageEntry
  | ThinkingLevelChangeEntry
  | ModelChangeEntry
  | ActiveToolsChangeEntry
  | CompactionEntry
  | BranchSummaryEntry
  | CustomEntry
  | CustomMessageEntry
  | LabelEntry
  | SessionInfoEntry
  | LeafEntry;
```

所有条目共享 `SessionTreeEntryBase`:

```typescript
export interface SessionTreeEntryBase {
  id: string;          // 唯一 ID
  parentId: string | null;  // 父条目 ID（构成树结构）
  timestamp: string;   // ISO 时间戳
}
```

### 条目类型

| 类型 | 说明 |
|------|------|
| `message` | 消息条目（包含 AgentMessage） |
| `thinking_level_change` | 推理级别变更 |
| `model_change` | 模型变更 |
| `active_tools_change` | 活跃工具变更 |
| `compaction` | 上下文压缩事件 |
| `branch_summary` | 分支摘要条目 |
| `custom` | 自定义元数据条目 |
| `custom_message` | 自定义消息 |
| `label` | 标签（标记特定条目） |
| `session_info` | 会话信息（名称等） |
| `leaf` | 叶节点（指向当前活跃分支） |

---

## 会话存储与仓库

### SessionStorage

```typescript
export interface SessionStorage {
  getLeafId(): Promise<string | null>;
  setLeafId(id: string | null): Promise<void>;
  createEntryId(): Promise<string>;
  appendEntry(entry: SessionTreeEntry): Promise<void>;
  getEntry(id: string): Promise<SessionTreeEntry | undefined>;
  findEntries<TType extends SessionTreeEntry["type"]>(type: TType): Promise<...>;
  getLabel(id: string): Promise<string | undefined>;
  getPathToRoot(leafId: string | null): Promise<SessionTreeEntry[]>;
  getEntries(): Promise<SessionTreeEntry[]>;
}
```

### Session

```typescript
export interface Session {
  getLeafId(): Promise<string | null>;
  setLeafId(id: string | null): Promise<void>;
  appendMessage(message: AgentMessage): Promise<string>;
  // 各种 append* 方法...
  getPathToRoot(entryId?: string | null): Promise<SessionTreeEntry[]>;
  fork(options?: SessionForkOptions): Promise<Session>;
  moveTo(entryId: string | null, summary?): Promise<string | undefined>;
}
```

### 仓库

```typescript
export interface SessionRepo<TMeta = SessionMetadata, TCreateOpt = SessionCreateOptions, TForkOpt = SessionForkOptions> {
  create(options?: TCreateOpt): Promise<Session<TMeta>>;
  fork(from: Session, options?: TForkOpt): Promise<Session<TMeta>>;
  get(id: string): Promise<Session<TMeta> | undefined>;
  // 可选：list, remove
}
```

### 会话元数据

```typescript
export interface SessionMetadata {
  id: string;
  createdAt: string;
}

export interface JsonlSessionMetadata extends SessionMetadata {
  path: string;
  cwd: string;
  parentSession?: string;
  parentSessionPath?: string;
}
```

---

## Harness 事件体系

Harness 定义了自己丰富的事件体系，分为自有事件和派生事件：

### AgentHarnessOwnEvent（15+ 种）

| 事件 | 说明 |
|------|------|
| `queue_update` | 消息队列状态变更 |
| `save_point` | 保存点（每轮结束） |
| `abort` | 中止事件 |
| `settled` | 所有操作完成 |
| `before_agent_start` | Agent 开始之前 |
| `context` | 上下文更新 |
| `before_provider_request` | 发送 LLM 请求前 |
| `before_provider_payload` | 修改请求载荷前 |
| `after_provider_response` | LLM 响应后 |
| `tool_call` | 工具调用前（可修改参数） |
| `tool_result` | 工具结果（可修改结果） |
| `session_before_compact` | 压缩前 |
| `session_compact` | 压缩完成 |
| `session_before_tree` | 树操作前 |
| `session_tree` | 树操作完成 |
| `model_update` | 模型变更 |
| `thinking_level_update` | 推理级别变更 |
| `tools_update` | 工具变更 |
| `resources_update` | 资源变更 |

### Hook 事件结果映射

每个可修改的事件类型都有对应的结果类型：

```typescript
export interface AgentHarnessEventResultMap = {
  before_agent_start: BeforeAgentStartResult;
  context: ContextResult;
  before_provider_request: BeforeProviderRequestResult;
  before_provider_payload: BeforeProviderPayloadResult;
  tool_call: ToolCallResult;
  tool_result: ToolResultPatch;
  session_before_compact: SessionBeforeCompactResult;
  session_before_tree: SessionBeforeTreeResult;
  // ... 其余返回 void
};
```

---

## AgentHarnessOptions

```typescript
export interface AgentHarnessOptions<TSkill, TPromptTemplate, TTool> {
  env: ExecutionEnv;                                              // [必填] 执行环境
  session: Session;                                               // [必填] 会话
  tools?: TTool[];                                                // 工具列表
  resources?: AgentHarnessResources<TSkill, TPromptTemplate>;     // 资源
  systemPrompt?: string | ((context: {...}) => string | Promise<string>);  // 系统提示词
  getApiKeyAndHeaders?: (model: Model<any>) => Promise<...>;      // API 密钥
  streamOptions?: AgentHarnessStreamOptions;                      // 流式选项
  model: Model<any>;                                              // [必填] 模型
  thinkingLevel?: ThinkingLevel;                                  // 推理级别
  activeToolNames?: string[];                                     // 活跃工具名
  steeringMode?: QueueMode;                                       // 引导模式
  followUpMode?: QueueMode;                                       // 跟进模式
}
```
