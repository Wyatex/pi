# 技能系统

`src/harness/skills.ts` 实现了从文件系统加载和管理技能的完整系统。技能是为 AI Agent 提供领域知识或能力的指令文件。

## 目录

1. [Skill 格式](#skill-格式)
2. [加载技能 (loadSkills)](#加载技能-loadskills)
3. [带来源的加载 (loadSourcedSkills)](#带来源的加载-loadsourcedskills)
4. [忽略规则](#忽略规则)
5. [技能格式化](#技能格式化)
6. [工具函数](#工具函数)

---

## Skill 格式

### 文件规范

技能由两部分组成：

1. **主文件**: `SKILL.md` — 包含技能的指令内容，可选 YAML frontmatter
2. **关联文件**: 同一目录下的其他文件（代码示例、配置、模板等）

### Frontmatter

```yaml
---
name: "my-skill"
description: "执行特定任务的技能"
arguments: "<参数描述>"
type: "skill"
# 可选字段:
disableModelInvocation: false
exclude:
  - "*.log"
  - "dist/"
---
```

| 字段 | 说明 | 默认值 |
|------|------|--------|
| `name` | 技能名称 | 文件名 |
| `description` | 技能描述 | 必填 |
| `arguments` | 参数提示 | 无 |
| `type` | 类型（"skill" 或 "agent"） | `"skill"` |
| `disableModelInvocation` | 禁止模型调用 | `false` |
| `exclude` | 排除的文件模式 | `[]` |

### 加载规则

```
skills/
├── my-skill/
│   ├── SKILL.md         ← 主文件（解析 frontmatter）
│   ├── example.js       ← 关联文件（被加载到内存）
│   ├── template.txt     ← 关联文件
│   └── node_modules/    ← 被忽略（gitignore 规则）
└── another-skill/
    └── SKILL.md         ← 简单的单文件技能
```

---

## 加载技能 (loadSkills)

```typescript
export async function loadSkills(
  env: ExecutionEnv,
  paths: string | string[],
): Promise<{ skills: Skill[]; diagnostics: SkillDiagnostic[] }>
```

### 加载流程

1. 遍历每个路径
2. 调用 `env.fileInfo()` 检查路径存在性
3. 如果是文件且以 `.md` 结尾 → 加载单文件技能
4. 如果是目录 → 调用 `loadSkillsFromDirInternal()` 递归加载

### loadSkillsFromDirInternal

```typescript
async function loadSkillsFromDirInternal(
  env: ExecutionEnv,
  dir: string,
  rootDir: string,
  ignoreMatcher: IgnoreMatcher | null,
  diagnostics: SkillDiagnostic[],
): Promise<Skill[]>
```

递归目录加载的核心逻辑：

1. 列出目录内容
2. 对每个条目：
   - 如果是 `SKILL.md` 文件 → 创建新技能条目
     - 解析 frontmatter
   - 如果是目录 → 递归进入子目录
   - 如果是关联文件 → 读取内容追加到当前技能
3. 返回找到的所有技能

### SkillDiagnostic

```typescript
export type SkillDiagnosticCode =
  | "file_info_failed"
  | "list_failed"
  | "read_failed"
  | "parse_failed"
  | "invalid_skill"
  | "missing_skill_description"
  | "duplicate_skill_name";

export interface SkillDiagnostic {
  type: "warning";
  code: SkillDiagnosticCode;
  message: string;
  path: string;
  fileName?: string;
}
```

---

## 带来源的加载 (loadSourcedSkills)

```typescript
export async function loadSourcedSkills<TSource, TSkill extends Skill>(
  env: ExecutionEnv,
  paths: Map<TSource, string | string[]> | Array<{ source: TSource; paths: string | string[] }>,
): Promise<{ skills: TSkill[]; diagnostics: SkillDiagnostic[] }>
```

与 `loadSkills` 的区别在于，每个技能都附加了来源信息（`source` 字段）。这允许在 UI 中显示技能的来源路径，或者在多个来源间做去重。

---

## 忽略规则

```typescript
async function addIgnoreRules(
  env: ExecutionEnv,
  ig: IgnoreMatcher,
  dir: string,
  rootDir: string,
  diagnostics: SkillDiagnostic[],
): Promise<void>
```

技能系统使用 `.gitignore` 风格的忽略规则：

1. 查找技能目录中的 `.skillignore` 文件
2. 如果没有，查找 `.gitignore` 文件
3. 将忽略规则应用到 `ignore`（IgnoreMatcher）实例
4. 这确保了 `node_modules`、构建输出等不会进入技能内容

---

## 技能格式化

### formatSkillInvocation

```typescript
export function formatSkillInvocation(skill: Skill, additionalInstructions?: string): string
```

将技能格式化为提示词字符串，格式：

```
技能: <技能名称>

## 描述
<技能描述>

## 指令
<技能内容>

## 资源
<关联文件列表及内容>

<额外指令>
```

### formatSkillsForSystemPrompt（system-prompt.ts）

```typescript
export function formatSkillsForSystemPrompt(skills: Skill[]): string
```

过滤掉 `disableModelInvocation` 的技能，将剩余技能格式化为系统提示词中的 `<instructions>` XML 块。

---

## 工具函数

### 解析 Frontmatter

```typescript
function parseFrontmatter<T extends Record<string, unknown>>(
  content: string,
  path: string,
  diagnostics: SkillDiagnostic[],
): { frontmatter: T; body: string }
```

解析 YAML frontmatter（`---` 分隔的区块），提取元数据和正文。

### 路径工具

| 函数 | 说明 |
|------|------|
| `joinEnvPath(base, child)` | 跨平台路径连接 |
| `dirnameEnvPath(path)` | 获取目录名 |
| `basenameEnvPath(path)` | 获取文件名 |
| `relativeEnvPath(root, path)` | 计算相对路径 |

### 描述验证

```typescript
function validateDescription(description: string | undefined): string
```

确保描述不为空，缺失时生成默认描述 `"(no description)"`。
