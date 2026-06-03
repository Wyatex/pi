<p align="center">
  <a href="https://pi.dev">
    <img alt="pi logo" src="https://pi.dev/logo-auto.svg" width="128">
  </a>
</p>
<p align="center">
  <a href="https://discord.com/invite/3cU7Bz4UPx"><img alt="Discord" src="https://img.shields.io/badge/discord-community-5865F2?style=flat-square&logo=discord&logoColor=white" /></a>
  <a href="https://www.npmjs.com/package/@earendil-works/pi-coding-agent"><img alt="npm" src="https://img.shields.io/npm/v/@earendil-works/pi-coding-agent?style=flat-square" /></a>
</p>
<p align="center">
  <a href="https://pi.dev">pi.dev</a> 域名由
  <br /><br />
  <a href="https://exe.dev"><img src="docs/images/exy.png" alt="Exy mascot" width="48" /><br />exe.dev</a> 慷慨捐赠
</p>

> 来自新贡献者的新问题默认会被自动关闭。维护者每天会审查已自动关闭的问题。参见 [CONTRIBUTING.md](../../CONTRIBUTING.md)。

---

Pi 是一个极简的终端编程工具集。无需 fork 和修改 Pi 内部实现，即可将其适配到您的工作流中。通过 TypeScript [扩展](#extensions)、[技能](#skills)、[提示模板](#prompt-templates) 和 [主题](#themes) 来扩展它。将您的扩展、技能、提示模板和主题放入 [Pi 包](#pi-packages) 中，并通过 npm 或 git 与他人分享。

Pi 自带强大的默认配置，但跳过了子代理和计划模式等功能。相反，您可以要求 Pi 构建您想要的功能，或者安装与您的工作流匹配的第三方 Pi 包。

Pi 运行在四种模式下：交互式、打印或 JSON、进程集成的 RPC，以及嵌入到您自己的应用中的 SDK。参见 [openclaw/openclaw](https://github.com/openclaw/openclaw) 了解真实的 SDK 集成示例。

## 分享您的开源编程代理会话

如果您使用 Pi 进行开源工作，请分享您的编程代理会话。

公开的开源会话数据有助于利用真实开发工作流改进模型、提示、工具和评估。

完整说明参见 [X 上的这篇帖子](https://x.com/badlogicgames/status/2037811643774652911)。

要发布会话，请使用 [`badlogic/pi-share-hf`](https://github.com/badlogic/pi-share-hf)。阅读其 README.md 获取设置说明。您只需要一个 Hugging Face 账户、Hugging Face CLI 和 `pi-share-hf`。

您还可以观看 [这个视频](https://x.com/badlogicgames/status/2041151967695634619)，我展示了如何发布我的 `pi-mono` 会话。

我在这里定期发布我自己的 `pi-mono` 工作会话：

- [badlogicgames/pi-mono on Hugging Face](https://huggingface.co/datasets/badlogicgames/pi-mono)

## 目录

- [快速开始](#quick-start)
- [提供者与模型](#providers--models)
- [交互式模式](#interactive-mode)
  - [编辑器](#editor)
  - [命令](#commands)
  - [键盘快捷键](#keyboard-shortcuts)
  - [消息队列](#message-queue)
- [会话](#sessions)
  - [分支](#branching)
  - [压缩](#compaction)
- [设置](#settings)
- [上下文文件](#context-files)
- [自定义](#customization)
  - [提示模板](#prompt-templates)
  - [技能](#skills)
  - [扩展](#extensions)
  - [主题](#themes)
  - [Pi 包](#pi-packages)
- [程序化使用](#programmatic-usage)
- [理念](#philosophy)
- [CLI 参考](#cli-reference)

---

## 快速开始

```bash
curl -fsSL https://pi.dev/install.sh | sh
```

或使用 npm：

```bash
npm install -g @earendil-works/pi-coding-agent
```

使用 API 密钥进行身份验证：

```bash
export ANTHROPIC_API_KEY=sk-ant-...
pi
```

或使用现有订阅：

```bash
pi
/login  # 然后选择提供者
```

然后只需与 Pi 对话。默认情况下，Pi 为模型提供四个工具：`read`、`write`、`edit` 和 `bash`。模型使用这些工具来履行您的请求。通过 [技能](#skills)、[提示模板](#prompt-templates)、[扩展](#extensions) 或 [Pi 包](#pi-packages) 添加功能。

**平台说明：** [Windows](docs/windows.md) | [Termux (Android)](docs/termux.md) | [tmux](docs/tmux.md) | [终端设置](docs/terminal-setup.md) | [Shell 别名](docs/shell-aliases.md)

---

## 提供者与模型

对于每个内置的提供者，Pi 维护一个支持工具能力的模型列表，每次发布都会更新。通过订阅 (`/login`) 或 API 密钥进行身份验证，然后通过 `/model`（或 Ctrl+L）从该提供者中选择任何模型。

**订阅：**
- Anthropic Claude Pro/Max
- OpenAI ChatGPT Plus/Pro (Codex)
- GitHub Copilot

**API 密钥：**
- Anthropic
- OpenAI
- Azure OpenAI
- DeepSeek
- Google Gemini
- Google Vertex
- Amazon Bedrock
- Mistral
- Groq
- Cerebras
- Cloudflare AI Gateway
- Cloudflare Workers AI
- xAI
- OpenRouter
- Vercel AI Gateway
- ZAI
- OpenCode Zen
- OpenCode Go
- Hugging Face
- Fireworks
- Together AI
- Kimi For Coding
- MiniMax
- Xiaomi MiMo
- Xiaomi MiMo Token Plan (China)
- Xiaomi MiMo Token Plan (Amsterdam)
- Xiaomi MiMo Token Plan (Singapore)

详细的设置说明参见 [docs/providers.md](docs/providers.md)。

**自定义提供者与模型：** 如果它们支持支持的 API（OpenAI、Anthropic、Google），可以通过 `~/.pi/agent/models.json` 添加提供者。对于自定义 API 或 OAuth，使用扩展。参见 [docs/models.md](docs/models.md) 和 [docs/custom-provider.md](docs/custom-provider.md)。

---

## 交互式模式

<p align="center"><img src="docs/images/interactive-mode.png" alt="Interactive Mode" width="600"></p>

从上到下的界面：

- **启动标题** - 显示快捷键（全部使用 `/hotkeys`）、加载的 AGENTS.md 文件、提示模板、技能和扩展
- **消息** - 您的消息、助手响应、工具调用和结果、通知、错误和扩展 UI
- **编辑器** - 您输入的地方；边框颜色表示思考级别
- **页脚** - 工作目录、会话名称、总 token/缓存使用量、成本、上下文使用量、当前模型

编辑器可以临时被其他 UI 替换，如内置的 `/settings` 或来自扩展的自定义 UI（例如，一个问答工具可以让用户以结构化格式回答模型问题）。[扩展](#extensions) 也可以替换编辑器，在其上方/下方添加小部件、状态行、自定义页脚或覆盖层。

### 编辑器

| 功能 | 方法 |
|---------|-----|
| 文件引用 | 输入 `@` 模糊搜索项目文件 |
| 路径补全 | Tab 键完成路径 |
| 多行输入 | Shift+Enter（或在 Windows Terminal 上 Ctrl+Enter） |
| 图片 | Ctrl+V 粘贴（Windows 上 Alt+V），或拖拽到终端 |
| Bash 命令 | `!command` 运行并将输出发送给 LLM，`!!command` 运行但不发送 |

标准的编辑快捷键用于删除单词、撤销等。参见 [docs/keybindings.md](docs/keybindings.md)。

### 命令

在编辑器中输入 `/` 来触发命令。[扩展](#extensions) 可以注册自定义命令，[技能](#skills) 可通过 `/skill:name` 调用，[提示模板](#prompt-templates) 通过 `/templatename` 展开。

| 命令 | 描述 |
|---------|-------------|
| `/login`, `/logout` | OAuth 身份验证 |
| `/model` | 切换模型 |
| `/scoped-models` | 启用/禁用 Ctrl+P 循环的模型 |
| `/settings` | 思考级别、主题、消息传递、传输 |
| `/resume` | 从之前的会话中选择 |
| `/new` | 开始新会话 |
| `/name <name>` | 设置会话显示名称 |
| `/session` | 显示会话信息（文件、ID、消息、token、成本） |
| `/tree` | 跳转到会话的任何点并从那里继续 |
| `/fork` | 从之前的用户消息创建新会话 |
| `/clone` | 将当前活动分支复制为新会话 |
| `/compact [prompt]` | 手动压缩上下文，可选自定义指令 |
| `/copy` | 复制最后一个助手消息到剪贴板 |
| `/export [file]` | 导出会话为 HTML 文件 |
| `/share` | 上传为私有 GitHub gist，带可分享的 HTML 链接 |
| `/reload` | 重新加载快捷键、扩展、技能、提示和上下文文件（主题自动热重载） |
| `/hotkeys` | 显示所有键盘快捷键 |
| `/changelog` | 显示版本历史 |
| `/quit` | 退出 Pi |

### 键盘快捷键

完整列表参见 `/hotkeys`。通过 `~/.pi/agent/keybindings.json` 自定义。参见 [docs/keybindings.md](docs/keybindings.md)。

**常用：**

| 键 | 操作 |
|-----|--------|
| Ctrl+C | 清除编辑器 |
| 双击 Ctrl+C | 退出 |
| Escape | 取消/中止 |
| 双击 Escape | 打开 `/tree` |
| Ctrl+L | 打开模型选择器 |
| Ctrl+P / Shift+Ctrl+P | 向前/向后循环 scoped 模型 |
| Shift+Tab | 循环思考级别 |
| Ctrl+O | 折叠/展开工具输出 |
| Ctrl+T | 折叠/展开思考块 |

### 消息队列

在代理工作时提交消息：

- **Enter** 排队一条 *转向* 消息，在当前助手回合执行完其工具调用后交付
- **Alt+Enter** 排队一条 *后续* 消息，仅在代理完成所有工作后交付
- **Escape** 中止并将排队的消息恢复到编辑器
- **Alt+Up** 将排队的消息取回至编辑器

在 Windows Terminal 上，`Alt+Enter` 默认是全屏。在 [docs/terminal-setup.md](docs/terminal-setup.md) 中重新映射它，以便 Pi 可以接收后续快捷键。

在 [settings](docs/settings.md) 中配置交付：`steeringMode` 和 `followUpMode` 可以是 `"one-at-a-time"`（默认，等待响应）或 `"all"`（一次性交付所有排队的）。`transport` 选择提供者传输偏好 (`"sse"`、`"websocket"` 或 `"auto"`)，适用于支持多种传输的提供者。

---

## 会话

会话以 JSONL 文件存储，具有树结构。每个条目都有 `id` 和 `parentId`，支持原地分支而无需创建新文件。参见 [docs/session-format.md](docs/session-format.md) 了解文件格式。

### 管理

会话自动保存到 `~/.pi/agent/sessions/`，按工作目录组织。

```bash
pi -c                  # 继续最近的会话
pi -r                  # 浏览并选择过去的会话
pi --no-session        # 临时模式（不保存）
pi --session <path\|id> # 使用特定会话文件或 ID
pi --fork <path\|id>    # 将特定会话文件或 ID fork 为新会话
```

在交互式模式下使用 `/session` 查看当前会话 ID，然后再用 `--session <id>` 或 `--fork <id>` 重用。

### 分支

**`/tree`** - 原地导航会话树。选择任何之前的点，从那里继续，并在分支间切换。所有历史记录保留在单个文件中。

<p align="center"><img src="docs/images/tree-view.png" alt="Tree View" width="600"></p>

- 通过输入搜索，用 Ctrl+←/Ctrl+→或 Alt+←/Alt+→折叠/展开并在分支间跳转，用 ←/→翻页
- 过滤模式 (Ctrl+O)：默认 → 无工具 → 仅用户 → 标记仅 → 全部
- 按 Shift+L 将条目标记为书签，Shift+T 切换标记时间戳

**`/fork`** - 从活动分支上的之前用户消息创建新会话文件。打开选择器，复制活动路径到该点，并将选定的提示放置在编辑器中进行修改。

**`/clone`** - 将当前活动分支复制为当前位置的新会话文件。新会话保留完整的活动路径历史，并以空编辑器打开。

**`--fork <path\|id>`** - 直接从 CLI fork 现有会话文件或部分会话 UUID。这将完整的源会话复制到当前项目中的新会话文件中。

### 压缩

长会话可能耗尽上下文窗口。压缩会总结旧消息同时保留最近的。

**手动：** `/compact` 或 `/compact <custom instructions>`

**自动：** 默认启用。在上下文溢出时触发（恢复并重试）或接近限制时主动触发。通过 `/settings` 或 `settings.json` 配置。

压缩是有损的。完整历史记录保留在 JSONL 文件中；使用 `/tree` 回顾。通过 [扩展](#extensions) 自定义压缩行为。参见 [docs/compaction.md](docs/compaction.md) 了解内部实现。

---

## 设置

使用 `/settings` 修改常见选项，或直接编辑 JSON 文件：

| 位置 | 范围 |
|----------|-------|
| `~/.pi/agent/settings.json` | 全局（所有项目） |
| `.pi/settings.json` | 项目（覆盖全局） |

所有选项参见 [docs/settings.md](docs/settings.md)。

### 遥测和更新检查

Pi 有两个独立的启动功能：

- **更新检查：** 获取 `https://pi.dev/api/latest-version` 检查是否存在更新的 Pi 版本。使用 `PI_SKIP_VERSION_CHECK=1` 禁用它。仅禁用更新检查只会关闭此检查。
- **安装/更新遥测：** 首次安装或检测到 changelog 的更新后，向 `https://pi.dev/api/report-install` 发送匿名版本 ping。通过在 `settings.json` 中将 `enableInstallTelemetry` 设置为 `false`，或通过设置 `PI_TELEMETRY=0` 退出。这不会禁用更新检查；Pi 仍可能联系 `pi.dev` 获取最新版本，除非禁用了更新检查或启用了离线模式。

使用 `--offline` 或 `PI_OFFLINE=1` 禁用此处描述的所有启动网络操作，包括更新检查、包更新检查和安装/更新遥测。

---

## 上下文文件

Pi 在启动时从以下位置加载 `AGENTS.md`（或 `CLAUDE.md`）：
- `~/.pi/agent/AGENTS.md`（全局）
- 父目录（从 cwd 向上遍历）
- 当前目录

用于项目指令、约定、常用命令。所有匹配的文件都会连接。

使用 `--no-context-files`（或 `-nc`）禁用上下文文件加载。

### 系统提示

用 `.pi/SYSTEM.md`（项目）或 `~/.pi/agent/SYSTEM.md`（全局）替换默认系统提示。通过 `APPEND_SYSTEM.md` 追加而不替换。

---

## 自定义

### 提示模板

可重用的提示作为 Markdown 文件。输入 `/name` 展开。

```markdown
<!-- ~/.pi/agent/prompts/review.md -->
审查此代码的 bug、安全问题和性能问题。
关注：{{focus}}
```

放置在 `~/.pi/agent/prompts/`、`.pi/prompts/` 或 [Pi 包](#pi-packages) 中以与他人分享。参见 [docs/prompt-templates.md](docs/prompt-templates.md)。

### 技能

按需能力包，遵循 [Agent Skills 标准](https://agentskills.io)。通过 `/skill:name` 调用或由代理自动加载。

```markdown
<!-- ~/.pi/agent/skills/my-skill/SKILL.md -->
# My Skill
当用户询问 X 时使用此技能。

## Steps
1. 做这个
2. 然后那个
```

放置在 `~/.pi/agent/skills/`、`~/.agents/skills/`、`.pi/skills/` 或 `.agents/skills/`（从 cwd 向上遍历父目录）或 [Pi 包](#pi-packages) 中以与他人分享。参见 [docs/skills.md](docs/skills.md)。

### 扩展

<p align="center"><img src="docs/images/doom-extension.png" alt="Doom Extension" width="600"></p>

用自定义工具、命令、键盘快捷键、事件处理程序和 UI 组件扩展 Pi 的 TypeScript 模块。

```typescript
export default function (pi: ExtensionAPI) {
  pi.registerTool({ name: "deploy", ... });
  pi.registerCommand("stats", { ... });
  pi.on("tool_call", async (event, ctx) => { ... });
}
```

默认导出也可以是 `async`。Pi 会在启动继续之前等待异步扩展工厂，这对于一次性初始化（如在调用 `pi.registerProvider()` 之前获取远程模型列表）很有用。

**可能实现：**
- 自定义工具（或完全替换内置工具）
- 子代理和计划模式
- 自定义压缩和总结
- 权限门控和路径保护
- 自定义编辑器和 UI 组件
- 状态行、标题、页脚
- Git 检查点和自动提交
- SSH 和沙箱执行
- MCP 服务器集成
- 让 Pi 看起来像 Claude Code
- 等待时玩游戏（是的，Doom 可以运行）
- ...任何你能想到的

放置在 `~/.pi/agent/extensions/`、`.pi/extensions/` 或 [Pi 包](#pi-packages) 中以与他人分享。参见 [docs/extensions.md](docs/extensions.md) 和 [examples/extensions/](examples/extensions/)。

### 主题

内置：`dark`、`light`。主题热重载：修改活动主题文件，Pi 立即应用更改。

放置在 `~/.pi/agent/themes/`、`.pi/themes/` 或 [Pi 包](#pi-packages) 中以与他人分享。参见 [docs/themes.md](docs/themes.md)。

### Pi 包

通过 npm 或 git 打包和共享扩展、技能、提示和主题。在 [npmjs.com](https://www.npmjs.com/search?q=keywords%3Api-package) 或 [Discord](https://discord.com/channels/1456806362351669492/1457744485428629628) 上查找包。

> **安全：** Pi 包具有完整的系统访问权限。扩展执行任意代码，技能可以指示模型执行任何操作（包括运行可执行文件）。在安装第三方包之前审查源代码。

```bash
pi install npm:@foo/pi-tools
pi install npm:@foo/pi-tools@1.2.3      # 固定版本
pi install git:github.com/user/repo
pi install git:github.com/user/repo@v1  # 标签或提交
pi install git:git@github.com:user/repo
pi install git:git@github.com:user/repo@v1  # 标签或提交
pi install https://github.com/user/repo
pi install https://github.com/user/repo@v1      # 标签或提交
pi install ssh://git@github.com/user/repo
pi install ssh://git@github.com/user/repo@v1    # 标签或提交
pi remove npm:@foo/pi-tools
pi uninstall npm:@foo/pi-tools          # remove 的别名
pi list
pi update                               # 更新 Pi 和包（跳过固定包）
pi update --extensions                  # 仅更新包
pi update --self                        # 仅更新 Pi
pi update --self --force                # 即使当前版本也重新安装 Pi
pi update npm:@foo/pi-tools             # 更新一个包
pi config                               # 启用/禁用扩展、技能、提示、主题
```

包安装到 `~/.pi/agent/git/`（git）或全局 npm。使用 `-l` 进行项目本地安装 (`.pi/git/`, `.pi/npm/`)。Git 包默认使用 `npm install --omit=dev` 安装依赖，因此运行时依赖必须列在 `dependencies` 下；当配置了 `npmCommand` 时，git 包使用简单的 `install` 以兼容包装器。如果您使用 Node 版本管理器并希望包安装重用稳定的 npm 上下文，请在 `settings.json` 中设置 `npmCommand`，例如 `["mise", "exec", "node@20", "--", "npm"]`。

通过向 `package.json` 添加 `pi` key 创建包：

```json
{
  "name": "my-pi-package",
  "keywords": ["pi-package"],
  "pi": {
    "extensions": ["./extensions"],
    "skills": ["./skills"],
    "prompts": ["./prompts"],
    "themes": ["./themes"]
  }
}
```

没有 `pi` manifest，Pi 会自动从约定目录 (`extensions/`, `skills/`, `prompts/`, `themes/`) 发现。

参见 [docs/packages.md](docs/packages.md)。

---

## 程序化使用

### SDK

```typescript
import { AuthStorage, createAgentSession, ModelRegistry, SessionManager } from "@earendil-works/pi-coding-agent";

const authStorage = AuthStorage.create();
const modelRegistry = ModelRegistry.create(authStorage);
const { session } = await createAgentSession({
  sessionManager: SessionManager.inMemory(),
  authStorage,
  modelRegistry,
});

await session.prompt("当前目录有哪些文件？");
```

对于高级多会话运行时替换，使用 `createAgentSessionRuntime()` 和 `AgentSessionRuntime`。

参见 [docs/sdk.md](docs/sdk.md) 和 [examples/sdk/](examples/sdk/)。

### RPC 模式

对于非 Node.js 集成，通过 stdin/stdout 使用 RPC 模式：

```bash
pi --mode rpc
```

RPC 模式使用严格的 LF 分隔 JSONL 帧。客户端必须仅按 `\n` 分割记录。不要使用像 Node `readline` 这样的通用行读取器，它们也会在 JSON 负载内的 Unicode 分隔符上分割。

参见 [docs/rpc.md](docs/rpc.md) 了解协议。

---

## 理念

Pi 具有激进的扩展性，因此不必规定您的工作流。其他工具内置的功能可以通过 [扩展](#extensions)、[技能](#skills) 构建，或从第三方 [Pi 包](#pi-packages) 安装。这保持了核心的极简，同时让您塑造 Pi 以适应工作方式。

**无 MCP。** 使用 README 构建 CLI 工具（参见 [技能](#skills)），或构建添加 MCP 支持的扩展。[为什么？](https://mariozechner.at/posts/2025-11-02-what-if-you-dont-need-mcp/)

**无子代理。** 有多种方法可以做到这一点。通过 tmux 启动 Pi 实例，或使用 [扩展](#extensions) 构建自己的，或安装以您喜欢的方式执行的包。

**无弹窗。** 在容器中运行，或使用 [扩展](#extensions) 构建与您的环境和安全要求一致的自定义确认流程。

**无计划模式。** 将计划写入文件，或使用 [扩展](#extensions) 构建，或安装包。

**无内置待办事项。** 它们会混淆模型。使用 TODO.md 文件，或使用 [扩展](#extensions) 构建自己的。

**无后台 Bash。** 使用 tmux。完全可观察性，直接交互。

阅读 [博客文章](https://mariozechner.at/posts/2025-11-30-pi-coding-agent/) 了解完整理由。

---

## CLI 参考

```bash
pi [options] [@files...] [messages...]
```

### 包命令

```bash
pi install <source> [-l]     # 安装包，-l 为项目本地
pi remove <source> [-l]      # 移除包
pi uninstall <source> [-l]   # remove 的别名
pi update [source|self|pi]   # 更新 Pi 和包（跳过固定包）
pi update --extensions       # 仅更新包
pi update --self             # 仅更新 Pi
pi update --self --force     # 即使当前版本也重新安装 Pi
pi update --extension <src>  # 更新一个包
pi list                      # 列出已安装包
pi config                    # 启用/禁用包资源
```

### 模式

| 标志 | 描述 |
|------|-------|
| (默认) | 交互式模式 |
| `-p`, `--print` | 打印响应并退出 |
| `--mode json` | 将所有事件输出为 JSON 行（参见 [docs/json.md](docs/json.md)） |
| `--mode rpc` | 用于进程集成的 RPC 模式（参见 [docs/rpc.md](docs/rpc.md)） |
| `--export <in> [out]` | 导出会话为 HTML |

在打印模式下，Pi 还会读取管道 stdin 并将其合并到初始提示中：

```bash
cat README.md | pi -p "总结这段文本"
```

### 模型选项

| 选项 | 描述 |
|--------|-------|
| `--provider <name>` | 提供者 (anthropic, openai, google 等) |
| `--model <pattern>` | 模型模式或 ID（支持 `provider/id` 和可选的 `:<thinking>`） |
| `--api-key <key>` | API 密钥（覆盖环境变量） |
| `--thinking <level>` | `off`, `minimal`, `low`, `medium`, `high`, `xhigh` |
| `--models <patterns>` | Ctrl+P 循环的逗号分隔模式 |
| `--list-models [search]` | 列出可用模型 |

### 会话选项

| 选项 | 描述 |
|--------|-------|
| `-c`, `--continue` | 继续最近的会话 |
| `-r`, `--resume` | 浏览并选择会话 |
| `--session <path\|id>` | 使用特定会话文件或部分 UUID |
| `--fork <path\|id>` | 将特定会话文件或部分 UUID fork 为新会话 |
| `--session-dir <dir>` | 自定义会话存储目录 |
| `--no-session` | 临时模式（不保存） |

### 工具选项

| 选项 | 描述 |
|--------|-------|
| `--tools <list>`, `-t <list>` | 允许内置、扩展和自定义工具的特定工具名称列表 |
| `--no-builtin-tools`, `-nbt` | 默认禁用内置工具但保持扩展/自定义工具启用 |
| `--no-tools`, `-nt` | 默认禁用所有工具 |

可用的内置工具：`read`, `bash`, `edit`, `write`, `grep`, `find`, `ls`

### 资源选项

| 选项 | 描述 |
|--------|-------|
| `-e`, `--extension <source>` | 从路径、npm 或 git 加载扩展（可重复） |
| `--no-extensions` | 禁用扩展发现 |
| `--skill <path>` | 加载技能（可重复） |
| `--no-skills` | 禁用技能发现 |
| `--prompt-template <path>` | 加载提示模板（可重复） |
| `--no-prompt-templates` | 禁用提示模板发现 |
| `--theme <path>` | 加载主题（可重复） |
| `--no-themes` | 禁用主题发现 |
| `--no-context-files`, `-nc` | 禁用 AGENTS.md 和 CLAUDE.md 上下文文件发现 |

组合 `--no-*` 与显式标志以仅加载所需的内容，忽略 settings.json（例如，`--no-extensions -e ./my-ext.ts`）。

### 其他选项

| 选项 | 描述 |
|--------|-------|
| `--system-prompt <text>` | 替换默认提示（上下文文件和技能仍会追加） |
| `--append-system-prompt <text>` | 追加到系统提示 |
| `--verbose` | 强制详细启动 |
| `-h`, `--help` | 显示帮助 |
| `-v`, `--version` | 显示版本 |

### 文件参数

用 `@` 前缀文件以包含在消息中：

```bash
pi @prompt.md "回答这个问题"
pi -p @screenshot.png "这张图片里有什么？"
pi @code.ts @test.ts "审查这些文件"
```

### 示例

```bash
# 交互式带初始提示
pi "列出 src/中的所有 .ts 文件"

# 非交互式
pi -p "总结这个代码库"

# 带管道 stdin 的非交互式
cat README.md | pi -p "总结这段文本"

# 不同模型
pi --provider openai --model gpt-4o "帮助我重构"

# 带提供者前缀的模型（不需要 --provider）
pi --model openai/gpt-4o "帮助我重构"

# 带思考级别简写的模型
pi --model sonnet:high "解决这个复杂问题"

# 限制模型循环
pi --models "claude-*,gpt-4o"

# 只读模式
pi --tools read,grep,find,ls -p "审查代码"

# 高思考级别
pi --thinking high "解决这个复杂问题"
```

### 环境变量

| 变量 | 描述 |
|----------|-------|
| `PI_CODING_AGENT_DIR` | 覆盖配置目录（默认：`~/.pi/agent`） |
| `PI_CODING_AGENT_SESSION_DIR` | 覆盖会话存储目录（被 `--session-dir` 覆盖） |
| `PI_PACKAGE_DIR` | 覆盖包目录（对 Nix/Guix 有用，其中 store 路径解析不佳） |
| `PI_OFFLINE` | 禁用所有启动网络操作，包括更新检查、包更新检查和安装/更新遥测 |
| `PI_SKIP_VERSION_CHECK` | 跳过 Pi 版本更新检查。这防止了 `pi.dev` latest-version 请求 |
| `PI_TELEMETRY` | 覆盖安装/更新遥测。使用 `1`/`true`/`yes` 启用或 `0`/`false`/`no` 禁用。这不禁用更新检查 |
| `PI_CACHE_RETENTION` | 设置为 `long` 以延长提示缓存（Anthropic: 1h, OpenAI: 24h） |
| `VISUAL`, `EDITOR` | Ctrl+G 的外部编辑器 |

---

## 贡献与开发

参见 [CONTRIBUTING.md](../../CONTRIBUTING.md) 了解指南和 [docs/development.md](docs/development.md) 了解设置、fork 和调试。

---

## License

MIT

## 另见

- [@earendil-works/pi-ai](https://www.npmjs.com/package/@earendil-works/pi-ai): 核心 LLM 工具集
- [@earendil-works/pi-agent-core](https://www.npmjs.com/package/@earendil-works/pi-agent-core): 代理框架
- [@earendil-works/pi-tui](https://www.npmjs.com/package/@earendil-works/pi-tui): 终端 UI 组件
