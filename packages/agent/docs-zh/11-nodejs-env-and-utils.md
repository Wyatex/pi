# Node.js 执行环境与工具函数

本章介绍三个模块：Node.js 执行环境实现（`env/nodejs.ts`）、Shell 输出处理（`utils/shell-output.ts`）和截断工具（`utils/truncate.ts`）。

## 目录

1. [Node.js 执行环境 (env/nodejs.ts)](#nodejs-执行环境-envnodejsts)
2. [Shell 输出处理 (utils/shell-output.ts)](#shell-输出处理utilsshell-outputts)
3. [截断工具 (utils/truncate.ts)](#截断工具utilstruncatets)

---

## Node.js 执行环境 (env/nodejs.ts)

`NodeExecutionEnv` 是 `ExecutionEnv` 在 Node.js 运行时的完整实现，356+ 行代码覆盖了所有文件系统和 Shell 操作。

### 实现概览

```typescript
export class NodeExecutionEnv implements ExecutionEnv {
  constructor(options?: { cwd?: string; env?: Record<string, string | undefined> });
}
```

### 文件系统操作

| 方法 | 实现 | 说明 |
|------|------|------|
| `cwd()` | `process.cwd()` | 当前工作目录 |
| `absolutePath(path)` | `path.resolve()` | 解析绝对路径 |
| `joinPath(...paths)` | `path.join()` | 路径连接 |
| `fileInfo(path)` | `fs.stat()` | 文件/目录信息 |
| `readTextFile(path)` | `fs.readFile(encoding: "utf-8")` | 读取文本文件 |
| `readTextLines(path)` | `fs.readFile` → `split("\n")` | 逐行读取 |
| `writeFile(path, content)` | `fs.writeFile` | 写入文件 |
| `appendFile(path, content)` | `fs.appendFile` | 追加写入 |
| `listDir(path)` | `fs.readdir()` + `fs.stat()` | 列出目录 |
| `exists(path)` | `fs.access()` | 检查存在性 |
| `createDir(path, options)` | `fs.mkdir()` | 创建目录 |
| `remove(path, options)` | `fs.rm()` | 删除文件/目录 |
| `createTempDir(prefix)` | `fs.mkdtemp()` | 创建临时目录 |
| `createTempFile(options)` | `mkdtemp()` + `path.join()` | 创建临时文件 |
| `cleanup()` | 空操作 | 清理资源 |

### Shell 操作

```typescript
exec(command: string, options?: ExecutionEnvExecOptions): Promise<Result<{ exitCode: number }, ExecutionError>>
```

#### runCommand 实现

```typescript
async function runCommand(
  command: string,
  args: string[],
  timeoutMs: number,
): Promise<{ stdout: string; status: number | null }>
```

使用 `child_process.spawn()` 执行命令：

1. 创建子进程（`spawn(command, args, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true })`）
2. 设置超时定时器（`setTimeout` + `child.kill()`）
3. 收集 stdout 输出
4. 返回 `{ stdout, status }`

#### shellExec

```typescript
async function shellExec(
  command: string,
  timeoutMs: number,
  env?: Record<string, string | undefined>,
  cwd?: string,
): Promise<Result<{ stdout: string; exitCode: number | null }, ExecutionError>>
```

1. 检测操作系统，选择 Shell：
   - Windows: `process.env.COMSPEC || "cmd.exe"`，参数 `["/d", "/s", "/c", command]`
   - 非 Windows: `"/bin/sh"`，参数 `["-c", command]`
2. 设置环境变量（合并当前环境 + 传入的 env）
3. 设置工作目录
4. 调用 `runCommand()`

### 错误处理

`toFileError()` 将 Node.js 系统错误映射为 `FileError`：

| Node.js 错误码 | FileError 码 |
|---------------|-------------|
| `ENOENT` | `not_found` |
| `EACCES` / `EPERM` | `permission_denied` |
| `EISDIR` | `is_directory` |
| `ENOTDIR` | `not_a_directory` |
| `EEXIST` | `already_exists` |
| `ENAMETOOLONG` / `EINVAL` | `invalid_input` |
| 其他 | `unknown` |

`toExecutionError()` 将超时映射为 `ExecutionError`（code: `timeout`），将取消映射为 `ExecutionError`（code: `cancelled`）。

---

## Shell 输出处理 (utils/shell-output.ts)

`src/harness/utils/shell-output.ts` 实现了 Shell 命令输出的完整捕获和处理。

### ShellCaptureOptions / ShellCaptureResult

```typescript
export interface ShellCaptureOptions extends Omit<ExecutionEnvExecOptions, "onStdout" | "onStderr"> {
  onChunk?: (chunk: string) => void;
}

export interface ShellCaptureResult {
  output: string;              // 输出内容（可能被截断）
  exitCode: number | undefined;  // 退出码
  cancelled: boolean;           // 是否被取消
  truncated: boolean;           // 是否被截断
  fullOutputPath?: string;      // 完整输出文件路径（如果被截断）
}
```

### sanitizeBinaryOutput

```typescript
export function sanitizeBinaryOutput(str: string): string
```

过滤字符串中的二进制/控制字符，保留：
- 制表符（0x09）、换行符（0x0a）、回车符（0x0d）
- 移除非打印字符（0x00-0x1f）
- 移除 Unicode 特殊区域字符（0xfff9-0xfffb）

### captureShellCommand

```typescript
export async function captureShellCommand(
  env: ExecutionEnv,
  command: string,
  options?: ShellCaptureOptions,
): Promise<Result<ShellCaptureResult, ExecutionError>>
```

完整执行流程：

1. 创建临时文件用于存储完整输出
2. 设置 stdout/stderr 重定向到文件
3. 执行命令（通过 `env.exec()`）
4. 实时调用 `onChunk` 回调（可选）
5. 执行完成后读取输出文件
6. 对输出进行 `truncateTail()` 截断处理
7. 清理临时文件

---

## 截断工具 (utils/truncate.ts)

`src/harness/utils/truncate.ts` 实现了通用的行级和字节级截断算法，特别优化了对 UTF-8/UTF-16 混合文本的处理。

### TruncationResult

```typescript
export interface TruncationResult {
  content: string;                       // 截断后的内容
  truncated: boolean;                    // 是否发生了截断
  truncatedBy: "lines" | "bytes" | null; // 触发的限制类型
  totalLines: number;                    // 原始总行数
  totalBytes: number;                    // 原始总字节数
  outputLines: number;                   // 输出行数
  outputBytes: number;                   // 输出字节数
  lastLinePartial: boolean;              // 最后一行是否被部分截断
}
```

### DEFAULT_MAX_BYTES

```typescript
export const DEFAULT_MAX_BYTES = 128 * 1024; // 128KB
```

默认的最大输出字节数。

### truncateTail

```typescript
export function truncateTail(
  content: string,
  options?: {
    maxBytes?: number;
    maxLines?: number;
    preserveHeadLines?: number;
  },
): TruncationResult
```

核心截断算法：

1. **行限制优先**: 如果设置了 `maxLines`，从末尾开始删除行直到满足要求
2. **保留头部行**: 如果设置了 `preserveHeadLines`，保留前 N 行不被删除
3. **字节限制**: 如果 `maxLines` 处理后仍然超过 `maxBytes`，进一步截断
4. **逐行截断**: 从最后一行开始，逐行删除直到满足字节限制
5. **最后处理**: 如果最后一行超过字节限制，对最后一行进行行内截断

### UTF-8 安全截断

```typescript
function truncateTailBytes(str: string, maxBytes: number): string
```

从末尾向前遍历，确保不会在 UTF-8 多字节字符的中间截断。正确处理：
- 代理对（surrogate pairs）
- 组合字符（combining characters）

### truncateLine

```typescript
export function truncateLine(line: string, maxBytes: number): TruncationResult
```

对单行进行截断，用于 `truncateTail` 的最终行处理。
