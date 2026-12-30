import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import sourceClaw from "../src/index.ts";
import {
	createSourceClawState,
	SOURCE_CLAW_STATE_CUSTOM_TYPE,
	type SourceClawState,
	setSourceRoot,
} from "../src/state.ts";

interface Notification {
	message: string;
	level?: string;
}
interface FakeContext {
	cwd: string;
	ui: { notify(message: string, level?: string): void };
	sessionManager: { getBranch(): unknown[] };
	isIdle(): boolean;
}

type CommandHandler = (args: string, ctx: FakeContext) => Promise<void>;
type EventHandler = (event: unknown, ctx: FakeContext) => unknown;
type ToolHandler = (
	...args: unknown[]
) => Promise<{ content: Array<{ type: string; text?: string }>; isError?: boolean }>;

function createHost(entries: unknown[] = []) {
	const commands = new Map<string, CommandHandler>();
	const tools = new Map<string, ToolHandler>();
	const handlers = new Map<string, EventHandler[]>();
	const notifications: Notification[] = [];
	const sentUserMessages: string[] = [];
	const api = {
		registerCommand(name: string, options: { handler: CommandHandler }) {
			commands.set(name, options.handler);
		},
		registerTool(tool: { name: string; execute: ToolHandler }) {
			tools.set(tool.name, tool.execute.bind(tool));
		},
		on(name: string, handler: EventHandler) {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		appendEntry(customType: string, data: unknown) {
			entries.push({ type: "custom", customType, data });
		},
		sendUserMessage(text: string) {
			sentUserMessages.push(text);
		},
	} as unknown as ExtensionAPI;
	const ctx: FakeContext = {
		cwd: process.cwd(),
		ui: {
			notify(message, level) {
				notifications.push({ message, level });
			},
		},
		sessionManager: { getBranch: () => entries },
		isIdle: () => true,
	};
	sourceClaw(api);
	return { commands, tools, handlers, notifications, sentUserMessages, ctx };
}

async function command(ctx: FakeContext, host: ReturnType<typeof createHost>, args: string): Promise<void> {
	const handler = host.commands.get("claw");
	if (!handler) throw new Error("the /claw command was not registered");
	await handler(args, ctx);
}

test("registers the claw command, tools, and lifecycle handlers", () => {
	const host = createHost();
	assert.ok(host.commands.has("claw"));
	assert.deepEqual([...host.tools.keys()], ["claw_begin_lesson", "claw_finish_lesson", "claw_add_note"]);
	assert.equal(host.handlers.get("session_start")?.length, 1);
	assert.equal(host.handlers.get("session_tree")?.length, 1);
	assert.equal(host.handlers.get("before_agent_start")?.length, 1);
});

test("claw start sets the root, sends the tutor prompt, and tools update persisted state", async (t) => {
	const root = mkdtempSync(join(tmpdir(), "claw-ext-test-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const entries: unknown[] = [];
	const host = createHost(entries);
	await command(host.ctx, host, `start ${root}`);
	assert.equal(host.notifications.at(-1)?.message.includes(root), true);
	assert.equal(host.sentUserMessages.length, 1);
	assert.match(host.sentUserMessages[0] ?? "", /Source Claw 模式已启动/);
	assert.equal((entries.at(-1) as { customType: string }).customType, SOURCE_CLAW_STATE_CUSTOM_TYPE);

	const before = await host.handlers.get("before_agent_start")?.[0]?.({ systemPrompt: "BASE" }, host.ctx);
	assert.match((before as { systemPrompt: string }).systemPrompt, /Source Claw/);

	const begin = host.tools.get("claw_begin_lesson");
	assert.ok(begin);
	const beginResult = await begin("tc1", {
		title: "The first path",
		files: ["src/a.ts"],
		question: "What runs first?",
	});
	assert.match(beginResult.content[0]?.text ?? "", /lesson-1/);
	let persisted = (entries.at(-1) as { data: SourceClawState }).data;
	assert.equal(persisted.activeLesson?.title, "The first path");
	assert.match(
		(
			(await host.handlers.get("before_agent_start")?.[0]?.({ systemPrompt: "BASE" }, host.ctx)) as {
				systemPrompt: string;
			}
		).systemPrompt,
		/What runs first\?/,
	);

	await assert.rejects(begin("tc2", { title: "Too soon", files: ["src/b.ts"], question: "Again?" }), /still active/);

	const note = host.tools.get("claw_add_note");
	assert.ok(note);
	const noteResult = await note("tc3", { text: "Read the entry point first", file: "src/a.ts", line: 3 });
	assert.match(noteResult.content[0]?.text ?? "", /note #1/);
	const finish = host.tools.get("claw_finish_lesson");
	assert.ok(finish);
	const finishResult = await finish("tc4", { summary: "The entry point runs before setup." });
	assert.match(finishResult.content[0]?.text ?? "", /Completed lesson-1/);
	persisted = (entries.at(-1) as { data: SourceClawState }).data;
	assert.equal(persisted.activeLesson, undefined);
	assert.equal(persisted.completed.length, 1);
	assert.equal(persisted.notes.length, 1);

	await command(host.ctx, host, "status");
	assert.match(host.notifications.at(-1)?.message ?? "", /已完成：1 课/);
});

test("session_start restores the state from the active branch and /claw start refuses while busy", async () => {
	const state = setSourceRoot(createSourceClawState(), "D:/source");
	const branch = [{ type: "custom", customType: SOURCE_CLAW_STATE_CUSTOM_TYPE, data: state }];
	const host = createHost([]);
	const sessionStart = host.handlers.get("session_start")?.[0];
	assert.ok(sessionStart);
	await sessionStart(
		{ type: "session_start", reason: "resume" },
		{ ...host.ctx, sessionManager: { getBranch: () => branch } },
	);
	await command(host.ctx, host, "status");
	assert.match(host.notifications.at(-1)?.message ?? "", /D:\/source/);

	await command({ ...host.ctx, isIdle: () => false }, host, "start");
	assert.match(host.notifications.at(-1)?.message ?? "", /请等当前回答结束/);
	assert.equal(host.sentUserMessages.length, 0);

	await command(host.ctx, host, "help");
	assert.match(host.notifications.at(-1)?.message ?? "", /\/claw status/);
});
