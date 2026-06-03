# 上下文压缩与分支摘要

`src/harness/compaction/` 目录包含三个模块：`compaction.ts`（核心压缩引擎）、`branch-summarization.ts`（分支摘要）、`utils.ts`（文件操作追踪工具）。

## 目录

1. [概述](#概述)
2. [压缩引擎 (compaction.ts)](#压缩引擎-compactionts)
3. [分支摘要 (branch-summarization.ts)](#分支摘要-branch-summarizationts)
4. [工具函数 (utils.ts)](#工具函数-utilsts)

---

## 概述

上下文压缩和分支摘要解决同一个问题：当 Agent 的对话历史过长时，如何在不丢失关键信息的情况下减少 token 消耗。

**上下文压缩**: 将早期对话的完整内容压缩为一段摘要，替换原始消息。
**分支摘要**: 当 Agent 从会话树的一个分支跳转到另一个分支时，将离开的分支内容压缩为摘要。

---

## 压缩引擎 (compaction.ts)

### CompactionDetails

```typescript
export interface CompactionDetails {
  compactedEntries: number;   // 被压缩的条目数
  entriesAfter: number;       // 压缩后的剩余条目数
  tokensBefore: number;       // 压缩前的 token 数
  tokensAfter: number;        // 压缩后的 token 数
}
```

### 文件操作追踪

```typescript
function extractFileOperations(entries: SessionTreeEntry[]): FileOperations
```

在压缩之前，遍历所有待压缩的条目，提取助手消息中工具调用涉及的文件操作（读取、写入、编辑）。这些文件信息会被传递给 LLM 以生成更准确的摘要。

### 消息提取

```typescript
function getMessageFromEntry(entry: SessionTreeEntry): AgentMessage | undefined
function getMessageFromEntryForCompaction(entry: SessionTreeEntry): AgentMessage | undefined
```

`getMessageFromEntry`: 从会话树条目中提取 AgentMessage。处理 `message`、`branch_summary`、`compaction` 等类型。

`getMessageFromEntryForCompaction`: 与上述类似，但确保 `.md` 文件内容在压缩时不会丢失。它会将 `read`、`write`、`edit` 操作对应的文件路径信息注入到消息内容中。

### Token 估算

```typescript
export function calculateContextTokens(usage: Usage): number
```

从 LLM 返回的 `usage` 统计中计算上下文 token 数：`inputTokens + cacheReadTokens + cacheCreationTokens`。

```typescript
export function estimateContextTokens(messages: AgentMessage[]): ContextUsageEstimate
```

基于字符数量估算消息列表的 token 消耗。每种角色（user、assistant、toolResult）有各自的字符/token 比例系数。这是当 LLM 没有返回精确 token 统计时的备用方案。

```typescript
export function shouldCompact(contextTokens: number, contextWindow: number): boolean
```

当 `contextTokens >= contextWindow * 0.8`（80%）时，触发压缩。

### 压缩执行

```typescript
export async function compactEntries<T>(
  options: CompactEntriesOptions<T>,
): Promise<CompactionResult<T>>
```

完整压缩流程：

1. 从会话中获取待压缩的条目（`getEntriesToCompact`）
2. 提取文件操作历史
3. 计算压缩前的 token 数
4. 调用 `summarizeTurnPrefix()` 使用 LLM 生成摘要
5. 创建压缩摘要消息和压缩条目
6. 计算压缩后的 token 数
7. 返回压缩结果

### 条目选择

```typescript
export function getEntriesToCompact(
  entries: SessionTreeEntry[],
  preferredCompactionCount?: number,
): { entries: SessionTreeEntry[]; summaryEntries: SessionTreeEntry[] }
```

选择要压缩的条目。算法：
1. 从最早的条目开始
2. 跳过已经压缩过的条目（`type: "compaction"`）
3. 跳过 `branch_summary` 条目
4. 直到 `summaryEntries` 达到 `preferredCompactionCount`（默认 50）

### summarizeTurnPrefix

```typescript
async function summarizeTurnPrefix(
  model: Model<any>,
  messages: AgentMessage[],
  fileOps: FileOperations,
  options?: { ... },
): Promise<Result<string, CompactionError>>
```

使用 LLM 生成摘要的底层函数：

1. 构建摘要系统提示词（`SUMMARIZATION_SYSTEM_PROMPT`）
2. 将消息和文件操作转换为 LLM 输入
3. 调用 `completeSimple()` 请求 LLM
4. 处理中止和错误情况
5. 返回摘要文本

### SUMMARIZATION_SYSTEM_PROMPT

```typescript
export const SUMMARIZATION_SYSTEM_PROMPT = `...`;
```

一个精心设计的系统提示词，指示 LLM 如何生成高质量摘要，包含：
- 保留关键决策和理由
- 记录用户指令和偏好
- 记录代码变更和文件创建
- 记录重要错误和解决方案
- 保留相关分支和压缩信息
- 使用清晰、结构化的语言

---

## 分支摘要 (branch-summarization.ts)

### 数据类型

```typescript
export interface BranchSummaryDetails {
  readFiles: string[];
  modifiedFiles: string[];
}

export interface BranchPreparation {
  messages: AgentMessage[];
  fileOps: FileOperations;
  totalTokens: number;
}

export interface CollectEntriesResult {
  entries: SessionTreeEntry[];
  commonAncestorId: string | null;
}

export interface GenerateBranchSummaryOptions {
  model: Model<any>;
  apiKey: string;
  headers?: Record<string, string>;
  signal: AbortSignal;
  customInstructions?: string;
  replaceDefaultPrompt?: boolean;
  maxTokens?: number;
}
```

### collectEntriesForBranchSummary

```typescript
export function collectEntriesForBranchSummary(
  leafPath: SessionTreeEntry[],
  targetEntryId: string | null,
): CollectEntriesResult
```

收集需要摘要化的分支条目：

1. 找到目标条目 ID 在路径中的位置
2. 从第一个消息条目开始到叶子位置提取分支条目
3. 找到最深公共祖先的 ID

### prepareBranchEntries

```typescript
export function prepareBranchEntries(entries: SessionTreeEntry[]): BranchPreparation
```

将分支条目处理为 LLM 可读的格式：

1. 提取消息
2. 提取文件操作
3. 计算 token 数
4. 返回准备结果

### generateBranchSummary

```typescript
export async function generateBranchSummary(
  entries: SessionTreeEntry[],
  options: GenerateBranchSummaryOptions,
): Promise<Result<BranchSummaryResult, BranchSummaryError>>
```

核心分支摘要生成函数：

1. 提取消息和文件操作
2. 构建摘要提示词
3. 调用 LLM 生成摘要
4. 添加分支摘要前言和文件操作摘要
5. 返回结果

**摘要提示词构建**：`buildBranchSummaryPrompt()` 将对话序列化成文本，包含用户消息、助手响应、工具调用和工具结果，并记录文件变更和用户指令。

---

## 工具函数 (utils.ts)

### FileOperations

```typescript
export interface FileOperations {
  read: Set<string>;      // 读取的文件
  written: Set<string>;   // 写入/创建的文件
  edited: Set<string>;    // 编辑的文件
}
```

追踪分支或压缩范围内所有被操作的文件。

### 关键函数

| 函数 | 说明 |
|------|------|
| `createFileOps()` | 创建空的 FileOperations 实例 |
| `extractFileOpsFromMessage(message, fileOps)` | 从助手消息中提取文件操作 |
| `computeFileLists(fileOps)` | 计算最终的文件变更列表 |
| `formatFileOperations(readFiles, modifiedFiles)` | 格式化文件操作摘要 |
| `serializeConversation(entries)` | 将对话序列化为可读文本 |
| `truncateForSummary(text, maxChars)` | 为摘要截断长文本 |
