// Source Claw: a Pi extension that keeps a beginner's source-learning progress.

import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { buildSourceClawInstructions, buildSourceClawStartPrompt } from "./prompts.ts";
import {
	addSourceClawNote,
	beginSourceClawLesson,
	createSourceClawState,
	finishSourceClawLesson,
	formatSourceClawStatus,
	restoreSourceClawState,
	SOURCE_CLAW_STATE_CUSTOM_TYPE,
	type SourceClawState,
	setSourceRoot,
} from "./state.ts";

export const CLAW_HELP = [
	"Source Claw — 源码学习助手",
	"/claw start [源码目录]  设定源码根目录并开始一小步教学（省略目录时用当前工作目录）",
	"/claw status            查看学习进度",
	"/claw help              显示这条帮助",
].join("\n");

function cliPathArg(args: string): string {
	const raw = args.trim();
	const unquoted = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
	return unquoted;
}

export default function sourceClaw(pi: ExtensionAPI): void {
	let state: SourceClawState = createSourceClawState();

	const restore = (ctx: ExtensionContext): void => {
		state = restoreSourceClawState(ctx.sessionManager.getBranch()) ?? createSourceClawState();
	};
	const persist = (next: SourceClawState): void => {
		state = next;
		pi.appendEntry(SOURCE_CLAW_STATE_CUSTOM_TYPE, state);
	};

	pi.on("session_start", async (_event, ctx) => restore(ctx));
	pi.on("session_tree", async (_event, ctx) => restore(ctx));

	pi.on("before_agent_start", async (event) => {
		const instructions = buildSourceClawInstructions(state);
		if (!instructions) return undefined;
		return { systemPrompt: `${event.systemPrompt}\n\n${instructions}` };
	});

	pi.registerCommand("claw", {
		description: "Source Claw 源码学习助手：/claw start [源码目录] | /claw status | /claw help",
		handler: async (args, ctx) => {
			const input = args.trim();
			if (!input || input === "help" || input === "?") {
				ctx.ui.notify(CLAW_HELP, "info");
				return;
			}
			if (input === "status") {
				ctx.ui.notify(formatSourceClawStatus(state), "info");
				return;
			}
			if (input === "start" || input.startsWith("start ")) {
				if (!ctx.isIdle()) {
					ctx.ui.notify("Source Claw：请等当前回答结束后再执行 /claw start。", "warning");
					return;
				}
				const requested = cliPathArg(input.slice("start".length)) || ctx.cwd;
				const sourceRoot = resolve(ctx.cwd, requested);
				if (!existsSync(sourceRoot) || !statSync(sourceRoot).isDirectory()) {
					ctx.ui.notify(`Source Claw：找不到源码目录 ${sourceRoot}`, "warning");
					return;
				}
				persist(setSourceRoot(state, sourceRoot));
				ctx.ui.notify(`Source Claw：源码目录已设为 ${sourceRoot}`, "info");
				pi.sendUserMessage(buildSourceClawStartPrompt(state));
				return;
			}
			ctx.ui.notify(`Source Claw：不认识的子命令。\n${CLAW_HELP}`, "warning");
		},
	});

	pi.registerTool({
		name: "claw_begin_lesson",
		label: "Source Claw: Begin Lesson",
		description:
			"Record the start of one small Source Claw lesson: its title, the source files you will use, and ONE checkpoint question for the learner. Use after choosing the next concept, before asking the learner to predict or answer.",
		promptGuidelines: [
			"Use claw_begin_lesson when starting one small Source Claw lesson for the learner.",
			"Use claw_finish_lesson only after the learner has answered the checkpoint and can explain it.",
		],
		parameters: Type.Object({
			title: Type.String({ description: "Short title of this small lesson" }),
			files: Type.Array(Type.String(), { description: "Source files involved in this lesson" }),
			question: Type.String({ description: "One checkpoint question for the learner to answer" }),
		}),
		async execute(_toolCallId, params) {
			const next = beginSourceClawLesson(state, params);
			persist(next);
			return {
				content: [
					{
						type: "text",
						text: `Started ${next.activeLesson?.id}: ${next.activeLesson?.title}. Ask only this checkpoint: ${next.activeLesson?.question}`,
					},
				],
				details: { lessonId: next.activeLesson?.id },
			};
		},
	});

	pi.registerTool({
		name: "claw_finish_lesson",
		label: "Source Claw: Finish Lesson",
		description:
			"Record that the active Source Claw lesson is complete. Call only after the learner answered its checkpoint question and showed understanding. Summary should state what they learned with source evidence.",
		promptGuidelines: [
			"Use claw_finish_lesson only after the learner answered and demonstrated understanding of the active lesson.",
		],
		parameters: Type.Object({
			summary: Type.String({ description: "What the learner understood and the source evidence" }),
		}),
		async execute(_toolCallId, params) {
			const finished = state.activeLesson;
			const next = finishSourceClawLesson(state, params.summary);
			persist(next);
			return {
				content: [{ type: "text", text: `Completed ${finished?.id}: ${finished?.title}.` }],
				details: { lessonId: finished?.id },
			};
		},
	});

	pi.registerTool({
		name: "claw_add_note",
		label: "Source Claw: Add Note",
		description: "Store one source-learning takeaway for later review. Optionally cite a relative file and line.",
		parameters: Type.Object({
			text: Type.String({ description: "The takeaway to remember" }),
			file: Type.Optional(Type.String({ description: "Source file the note refers to" })),
			line: Type.Optional(Type.Number({ description: "Line number in that file" })),
		}),
		async execute(_toolCallId, params) {
			const next = addSourceClawNote(state, params);
			persist(next);
			return {
				content: [{ type: "text", text: `Saved note #${next.notes.length}.` }],
				details: { noteCount: next.notes.length },
			};
		},
	});
}
