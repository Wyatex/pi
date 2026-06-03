# 会话持久化系统

`src/harness/session/` 目录实现了完整的会话管理系统，包括树形会话模型、内存存储、JSONL 文件存储和两种仓库实现。

## 目录

1. [会话模型设计](#会话模型设计)
2. [UUID v7 生成 (uuid.ts)](#uuid-v7-生成-uuidts)
3. [仓库工具函数 (repo-utils.ts)](#仓库工具函数-repo-utilsts)
4. [Session 类 (session.ts)](#session-类-sessionts)
5. [内存存储 (memory-storage.ts)](#内存存储-memory-storagets)
6. [内存仓库 (memory-repo.ts)](#内存仓库-memory-repots)
7. [JSONL 存储 (jsonl-storage.ts)](#jsonl-存储-jsonl-storagets)
8. [JSONL 仓库 (jsonl-repo.ts)](#jsonl-仓库-jsonl-repots)

---

## 会话模型设计

会话数据以**树形结构**组织，而非简单的线性列表：

```
root
├── msg: "写一个计算器"           ← parentId: null
│   ├── msg: "我来创建一个计算器"  ← parentId: root
│   │   ├── msg: "使用 Python"    ← parentId: msg1
│   │   │   ├── msg: "好的"      ← parentId: msg2
│   │   │   └── leaf: → msg2     ← 叶节点
│   │   └── branch_summary       ← 分支摘要
│   └── msg: "用 JavaScript"     ← 分支点
│       └── leaf: → msg5         ← 另一分支
└── session_info: "会话名称"     ← 元数据
```

### 关键概念

- **叶节点 (Leaf)**: 指向当前活跃分支的指针。`getLeafId()` 返回当前叶子 ID
- **路径 (Path)**: 从根到叶子的条目序列，由 `getPathToRoot()` 计算
- **分支 (Branch)**: 从父条目的分支点开始到叶子的路径段
- **分叉 (Fork)**: 从已有会话创建新会话，继承路径到指定条目

---

## UUID v7 生成 (uuid.ts)

```typescript
export function uuidv7(): string
```

生成 UUID v7（基于时间戳 + 随机数的 UUID），格式：`xxxxxxxx-xxxx-7xxx-yxxx-xxxxxxxxxxxx`。

实现细节：
- 前 48 位：Unix 时间戳毫秒（确保时间顺序）
- 后 74 位：加密随机数
- 未尾 6 位：版本和变体位
- 回退：当 `crypto.getRandomValues` 不可用时使用 `Math.random()`

---

## 仓库工具函数 (repo-utils.ts)

```typescript
export function createSessionId(): string       // 创建新会话 ID (UUID v7)
export function createTimestamp(): string        // 创建 ISO 时间戳
export function toSession(storage): Session      // 封装 storage 为 Session 对象
export function getFileSystemResultOrThrow(result, message): T  // 展开 Result 或抛出
export function getEntriesToFork(storage, options): SessionTreeEntry[]  // 获取分叉用的条目
```

### getEntriesToFork

计算从现有会话创建新会话时应继承的条目：
- 如果指定了 `entryId`，验证目标条目是用户消息
- 返回从根到目标条目父节点的路径
- 这些条目将被复制到新会话中

---

## Session 类 (session.ts)

```typescript
export class Session {
  constructor(storage: SessionStorage)
```

Session 是会话操作的**门面类**，底层委托给 `SessionStorage` 实现。

### 消息管理

```typescript
appendMessage(message: AgentMessage): Promise<string>  // 追加消息，返回条目 ID
appendCustomMessage(...): Promise<string>               // 追加自定义消息
```

### 状态管理

```typescript
appendThinkingLevelChange(level: string): Promise<string>          // 记录推理级别变更
appendModelChange(provider: string, modelId: string): Promise<string>  // 记录模型变更
appendActiveToolsChange(toolNames: string[]): Promise<string>       // 记录工具变更
appendLabel(targetId: string, label?: string): Promise<string>     // 添加/移除标签
appendSessionName(name: string): Promise<string>                    // 设置会话名
```

### 树操作

```typescript
getPathToRoot(entryId?: string | null): Promise<SessionTreeEntry[]>  // 获取从根到条目的路径
moveTo(entryId: string | null, summary?): Promise<string | undefined> // 移动叶节点（支持分支）
fork(options?: SessionForkOptions): Promise<Session>                 // 创建分叉会话
```

### buildSessionContext

```typescript
export function buildSessionContext(pathEntries: SessionTreeEntry[]): SessionContext
```

从路径条目构建会话上下文，包含当前有效的：
- `thinkingLevel` — 最后一个 thinking_level_change 条目的值
- `model` — 最后设置的模型
- `activeToolNames` — 最后设置的工具名列表
- `compaction` — 最近的压缩条目
- `messages` — 路径上的对话消息

---

## 内存存储 (memory-storage.ts)

```typescript
interface InMemorySessionStorageOptions {
  metadata?: SessionMetadata;
  entries?: SessionTreeEntry[];
}

class InMemorySessionStorage implements SessionStorage {
  constructor(options?: InMemorySessionStorageOptions);
}
```

纯内存实现，用于测试和临时会话。

### 实现要点

- `createEntryId()`: 使用 `uuidv7()` 生成唯一 ID，检查冲突
- `appendEntry(entry)`: 追加条目，更新 `labelsById` 缓存，更新 `currentLeafId`
- `getPathToRoot(leafId)`: 从叶子节点向上遍历到根
- `findEntries(type)`: 按类型过滤条目
- 标签通过 `labelsById` 缓存加速查询

---

## 内存仓库 (memory-repo.ts)

```typescript
class InMemorySessionRepo implements SessionRepo<SessionMetadata, { id?: string }, void> {
  create(options?: { id?: string }): Promise<Session<SessionMetadata>>
  fork(from, options?): Promise<Session<SessionMetadata>>
  get(id): Promise<Session<SessionMetadata> | undefined>
}
```

简单的内存会话仓库，管理多个内存中的会话。

---

## JSONL 存储 (jsonl-storage.ts)

JSONL 是主力的持久化方案，将会话存储在 `.jsonl` 文件中。

### SessionHeader

```typescript
interface SessionHeader {
  type: "session";
  version: 3;
  id: string;
  timestamp: string;
  cwd: string;
  parentSession?: string;
}
```

### JsonlSessionStorage

```typescript
class JsonlSessionStorage implements SessionStorage {
  constructor(options: { fs: JsonlSessionStorageFileSystem; filePath: string; metadata: JsonlSessionMetadata });
}
```

### 实现要点

**读取 (loadFromFile)**
1. 读取 JSONL 文件的每一行
2. 第一行必须是 `SessionHeader`（验证 version 是否为 3）
3. 后续行是 `SessionTreeEntry` JSON
4. 构建 `byId`、`entries`、`labelsById` 内存索引

**写入 (appendEntry)**
1. 将条目序列化为 JSON 行
2. 追加到文件（使用 `appendFile`）
3. 更新内存索引

**loadJsonlSessionMetadata**
```typescript
export function loadJsonlSessionMetadata(
  fs: Pick<FileSystem, "readTextLines">,
  filePath: string,
): Promise<{ metadata: JsonlSessionMetadata; entries: SessionTreeEntry[] }>
```

读取 JSONL 文件的第一行（header）和剩余行（条目），返回元数据和条目列表。

### 错误处理

- `invalid_session`: header 缺失、版本不对、缺少 ID
- `invalid_entry`: JSON 解析失败、条目字段不完整

---

## JSONL 仓库 (jsonl-repo.ts)

```typescript
class JsonlSessionRepo implements JsonlSessionRepoApi {
  constructor(options: { fs: JsonlSessionRepoFileSystem; sessionsRoot: string });
}
```

### 目录结构

```
<sessionsRoot>/
  └── <encoded-cwd>/
      ├── <session-id>/
      │   └── session.jsonl
      └── <session-id>/
          └── session.jsonl
```

- `encodeCwd(cwd)`: 将路径编码为目录名（替换 `/`、`\`、`:` 为 `-`，加 `--` 前缀）
- 每个会话有独立目录，目录内是 `session.jsonl` 文件

### 方法

```typescript
create(options?: JsonlSessionCreateOptions): Promise<Session<JsonlSessionMetadata>>
fork(from: Session<JsonlSessionMetadata>, options?): Promise<Session<JsonlSessionMetadata>>
get(id: string): Promise<Session<JsonlSessionMetadata> | undefined>
list(options?: JsonlSessionListOptions): Promise<Session<JsonlSessionMetadata>[]>
remove(id: string): Promise<void>
```

### list 实现

`listSessionDirs()` 列出 `<sessionsRoot>/<cwd>/` 下的所有会话目录，读取每个目录中的 `session.jsonl`，解析 header 获取元数据。
