# Source Claw

Source Claw 是一个以**源码学习助手**为核心的 Pi 扩展。它不替你把源码一次讲完，而是把“读一小步 → 先预测 → 用源码验证 → 记下进度”变成可恢复的学习流程。

这个项目从对 [`earendil-works/pi`](https://github.com/earendil-works/pi) 的源码学习实践开始，目标是让 TypeScript 基础较弱的人也能沿着真实执行路径读懂 ai coding agent。

仓库：[github.com/Hututuuuuuuuu/source-claw](https://github.com/Hututuuuuuuuu/source-claw)。

## 现在能做什么

- `/claw start [源码目录]`：设定源码根目录（省略时用当前工作目录），记录一份学习状态快照，并发送一小步 Source Claw 教学提示。
- `/claw status`：显示已完成课程、当前课程、检查点问题和笔记数量。
- `/claw help`：显示命令用法。
- 工具 `claw_begin_lesson`：模型记录当前小课、涉及文件和**一个**检查点问题。
- 工具 `claw_finish_lesson`：模型在学习者回答了检查点之后记录本次结论。
- 工具 `claw_add_note`：记录一条学习笔记，可选引用文件和行号。
- 每次运行开始前，扩展会追加一段稳定的辅导规则与当前进度，让模型先给地图、再读局部，先让学习者预测，再对照真实源码。

## 安装与启动

需要可用的 Pi CLI。本仓库开发时对应 pi commit `d9f5a45b39`。

直接从本地目录加载（`-e` 是临时加载，不写全局设置）：

```powershell
pi -e D:\GitWarehouse\pi-reading\claw
```

源码已发布在 GitHub，可以让 Pi 直接从 Git 来源安装：

```powershell
pi install git:github.com/Hututuuuuuuuu/source-claw
```

然后在 Pi 中：

```text
/claw start D:\GitWarehouse\pi
```

随后按模型的第一个小问题回答。想恢复上下文时输入 `/claw status`。学习状态随当前 Pi 会话的分支保存，不使用独立的全局数据库。

## 学习循环

```text
你输入 /claw start <path>
  → 扩展把状态快照写进 session 的 CustomEntry
  → 发送一小步教学消息（不自动回答，不直接调用模型 API）
  → 模型按 Source Claw 规则先问一个检查点
  → 你用源码证据回答
  → 模型调用 claw_finish_lesson 记录结论，再进入下一小步
```

工具的参数由 TypeBox 校验；工具返回 `content`（给模型看）和 `details`（结构化结果）。教学是否“讲得好”仍依赖模型和系统提示；扩展负责的是流程、状态和可恢复性。

## 状态存在哪里

状态是普通的 TypeScript 数据：

```ts
interface SourceClawState {
	version: 1;
	sourceRoot?: string;
	activeLesson?: { id: string; title: string; files: string[]; question: string; startedAt: string };
	completed: Array<{ id: string; title: string; files: string[]; question: string; summary: string; completedAt: string }>;
	notes: Array<{ text: string; file?: string; line?: number; createdAt: string }>;
}
```

每次改变都用 `pi.appendEntry("source-claw-state", state)` 保存成 `CustomEntry`。这不进入 LLM 对话消息（不会占上下文），但在 `session_start` 和 `session_tree` 时，扩展会从 `ctx.sessionManager.getBranch()` 的末尾读回最后一个有效快照。切到另一条分支时会恢复那条分支当时的进度。

## 目录

```text
src/state.ts      纯状态函数、校验、从分支条目恢复、状态文本
src/prompts.ts    辅导规则与 /claw start 的首条教学消息
src/index.ts      扩展入口：命令、三个工具、生命周期钩子
tests/state.test.ts       Node 内置测试：状态生命周期与校验
tests/extension.test.ts   Node 内置测试：假 ExtensionAPI 下的注册、工具、恢复
package.json             pi.extensions 入口、peerDependencies、脚本
```

## 开发与验证

在 `claw` 目录运行：

```powershell
node --test --test-isolation=none tests/state.test.ts tests/extension.test.ts
```

当前结果：**7 个测试通过**，覆盖状态恢复、持久化回调、学习工具、`/claw start`、忙碌时拒绝开始和帮助命令。

TypeScript 严格检查也已通过；本地开发用 `tsconfig.local.json` 把 `@earendil-works/*` 指向同一份 pi 源码。普通安装不需要这个本地配置。

还通过真实 Pi CLI 的 RPC `get_commands` 验证了：`claw` 以 `source: "extension"` 加载，来源路径是 `src/index.ts`。验证记录见 [VERIFICATION.md](./VERIFICATION.md)。

## 已知边界

- 这是 v0.1：只有开始/状态/帮助、三个学习工具和会话内状态，还没做复习队列、全局进度页或源码贡献索引。
- “先问再讲”的教学风格由系统提示约束，不是硬性的教学法保证。
- 没有调用真实模型做端到端教学评测；当前测试用假 ExtensionAPI，不需要 API key。真实 Pi 加载路径已用 RPC 验证。
- 扩展运行在 Pi 进程里，拥有你的系统权限。只从可信来源加载。

## License

MIT
