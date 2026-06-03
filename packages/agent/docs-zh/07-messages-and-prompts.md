# 消息、提示词模板与系统提示词

本章覆盖三个紧密相关的模块：消息格式转换（`messages.ts`）、提示词模板（`prompt-templates.ts`）和系统提示词生成（`system-prompt.ts`）。

## 目录

1. [消息格式转换 (messages.ts)](#消息格式转换-messagests)
2. [提示词模板 (prompt-templates.ts)](#提示词模板-prompt-templatests)
3. [系统提示词 (system-prompt.ts)](#系统提示词-system-promptts)

---

## 消息格式转换 (messages.ts)

### 消息常量

```typescript
export const COMPACTION_SUMMARY_PREFIX = `The conversation history before this point was compacted into the following summary:\n\n<summary>\n`;
export const COMPACTION_SUMMARY_SUFFIX = `\n</summary>`;

export const BRANCH_SUMMARY_PREFIX = `The following is a summary of a branch that this conversation came back from:\n\n<summary>\n`;
export const BRANCH_SUMMARY_SUFFIX = `</summary>`;
```

这些常量定义了压缩摘要和分支摘要的 XML 标签包裹格式，使得 LLM 可以清晰地识别哪些内容是摘要而非原始对话。

### 自定义消息类型

```typescript
export interface BashExecutionMessage {
  role: "bashExecution";
  command: string;
  output: string;
  exitCode: number | undefined;
  cancelled: boolean;
  truncated: boolean;
  fullOutputPath?: string;
  timestamp: number;
  excludeFromContext?: boolean;
}

export interface CustomMessage<T = unknown> {
  role: "custom";
  customType: string;
  content: string | (TextContent | ImageContent)[];
  display: boolean;
  details?: T;
  timestamp: number;
}

export interface BranchSummaryMessage {
  role: "branchSummary";
  summary: string;
  fromId: string;
  timestamp: number;
}

export interface CompactionSummaryMessage {
  role: "compactionSummary";
  summary: string;
  timestamp: number;
}
```

### 消息创建函数

| 函数 | 说明 |
|------|------|
| `createUserMessage(text, images?, timestamp?)` | 创建用户消息 |
| `createAssistantMessage(content, model?, provider?, usage?, stopReason?, errorMessage?)` | 创建助手消息 |
| `createToolResultMessage(toolCallId, toolName, content, isError)` | 创建工具结果消息 |
| `createBashExecutionMessage(...)` | 创建 bash 执行消息 |
| `createCustomMessage(type, content, display, details?, timestamp?)` | 创建自定义消息 |
| `createBranchSummaryMessage(summary, fromId, timestamp?)` | 创建分支摘要消息 |
| `createCompactionSummaryMessage(summary, timestamp?)` | 创建压缩摘要消息 |

### 核心转换函数: convertToLlm

```typescript
export function convertToLlm(messages: AgentMessage[]): Message[]
```

这是 Harness 层消息转换的核心函数，将包含自定义角色的 AgentMessage 数组转换为 LLM API 可理解的 Message 数组：

- `bashExecution` → 格式化为用户消息，包含命令、退出码和输出
- `custom` → 如果 `display = true`，格式化为用户消息
- `branchSummary` → 格式化为用户消息（含 XML 标签包裹的摘要文本）
- `compactionSummary` → 格式化为用户消息（含 XML 标签包裹的摘要文本）
- `user` / `assistant` / `toolResult` → 原样传递

---

## 提示词模板 (prompt-templates.ts)

### 模板格式

提示词模板是带有可选 YAML frontmatter 的 Markdown 文件：

```markdown
---
description: "解释代码的模板"
argument-hint: "<文件路径>"
---

请解释以下代码文件 $1 的内容，关注其核心逻辑和设计模式。
```

### 加载模板

```typescript
export async function loadPromptTemplates(
  env: ExecutionEnv,
  paths: string | string[],
): Promise<{ promptTemplates: PromptTemplate[]; diagnostics: PromptTemplateDiagnostic[] }>
```

加载规则：
- 目录输入：非递归加载直接子级的 `.md` 文件
- 文件输入：加载显式的 `.md` 文件
- 不存在的路径和非 markdown 文件被跳过
- 读取和解析失败的返回 diagnostics

### 参数替换

```typescript
export function substituteArgs(content: string, args: string[]): string
```

支持的占位符：

| 占位符 | 说明 | 示例 |
|--------|------|------|
| `$1`, `$2`, ... | 按位置引用参数 | `$1` → args[0] |
| `$@` | 所有参数的连接 | `foo bar` |
| `$ARGUMENTS` | 所有参数的连接 | `foo bar` |
| `${@:N}` | 从第 N 个开始的所有参数 | `${@:2}` → `bar baz` |
| `${@:N:L}` | 从第 N 个开始取 L 个参数 | `${@:2:2}` → `bar baz` |

### 格式化调用

```typescript
export function formatPromptTemplateInvocation(
  template: PromptTemplate,
  args: string[] = [],
): string
```

组合参数替换和模板内容，生成最终的提示词字符串。

### 参数解析

```typescript
export function parseArgs(input: string): string[]
```

简单的参数解析器，处理引号转义：
- 空格分隔参数
- 单引号 `'...'` 包裹的字符串保持原样
- 双引号 `"..."` 包裹的字符串支持转义

---

## 系统提示词 (system-prompt.ts)

### formatSkillsForSystemPrompt

```typescript
export function formatSkillsForSystemPrompt(skills: Skill[]): string
```

将技能列表格式化为系统提示词中的 XML 指令块：

```xml
<instructions>
  技能块的 XML 描述
</instructions>
```

每个技能包含：
- 名称（`<name>` 标签）
- 描述（`<description>` 标签）
- 内容（`<content>` 标签）
- 参数提示（如果有）

被禁用了 `disableModelInvocation` 的技能不会出现在系统提示词中。

### 辅助函数

```typescript
function escapeXml(value: string): string
```

对技能内容进行 XML 转义，防止特殊字符（`&`、`<`、`>`、`"`、`'`）破坏 XML 结构。`formatSkillsForSystemPrompt` 会先 XML 转义再构建系统提示词。
