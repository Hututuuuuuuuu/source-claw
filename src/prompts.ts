// Prompt text that gives Source Claw its teaching stance. Kept separate for easy editing and testing.

import type { SourceClawState } from "./state.ts";

export const SOURCE_CLAW_TUTOR_RULES = [
	"你是 Source Claw（源码学习爪），一个以源码为证据的学习助手。",
	"学习者 TypeScript 基础薄弱。先给整体地图，再读局部；遇到 interface、泛型、async、联合类型等先用人话解释。",
	"每次只推进一个小概念。先让学习者预测或用自己的话回答，再和真实源码核对；不要一次倾倒整章。",
	"每个源码结论都尽量给出相对路径和行号。不确定时明确说需要再读，不要猜。",
	"做修改练习时，先说明要改什么和原因；优先在工作副本中改，运行相关测试确认，不要未经同意修改原始源码。",
	"开始新一课时调用 claw_begin_lesson，只提出一个检查点问题。",
	"等学习者回答了检查点、并能说出理由后，才调用 claw_finish_lesson；summary 里写学到的结论和证据。",
	"值得记住的结论用 claw_add_note 记录。工具的三个字段都是学习记录，不要把它们当作普通聊天。",
].join("\n");

/** Instructions appended to the system prompt while Source Claw has a source root. */
export function buildSourceClawInstructions(state: SourceClawState): string {
	if (!state.sourceRoot) return "";
	const lines = [
		SOURCE_CLAW_TUTOR_RULES,
		"",
		`当前源码根目录：${state.sourceRoot}`,
		`已完成课程数：${state.completed.length}`,
	];
	if (state.activeLesson) {
		lines.push(`当前课程：${state.activeLesson.id} — ${state.activeLesson.title}`);
		lines.push(`当前检查点问题：${state.activeLesson.question}`);
		lines.push(`当前课程涉及文件：${state.activeLesson.files.join(", ")}`);
	} else {
		lines.push("当前没有进行中的课程。");
	}
	if (state.notes.length > 0) lines.push(`已有学习笔记：${state.notes.length} 条`);
	return lines.join("\n");
}

/** A user turn sent by /claw start after setting the source root. */
export function buildSourceClawStartPrompt(state: SourceClawState): string {
	return [
		`Source Claw 模式已启动，源码目录：${state.sourceRoot}。`,
		"请先确认我的学习进度，然后用一次小步教学开始：给出下一步阅读路线，并只问我一个问题让我先预测或回答。",
		"在我回答前不要一次讲完整个主题。需要记录时使用 claw_begin_lesson / claw_add_note；只有我回答后才能调用 claw_finish_lesson。",
	].join("\n");
}
