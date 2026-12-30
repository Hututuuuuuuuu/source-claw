import assert from "node:assert/strict";
import { test } from "node:test";
import {
	addSourceClawNote,
	beginSourceClawLesson,
	createSourceClawState,
	finishSourceClawLesson,
	formatSourceClawStatus,
	parseSourceClawState,
	restoreSourceClawState,
	SOURCE_CLAW_STATE_CUSTOM_TYPE,
	setSourceRoot,
} from "../src/state.ts";

test("a lesson moves from active to completed and survives restore", () => {
	let state = createSourceClawState();
	state = setSourceRoot(state, "D:/source");
	state = beginSourceClawLesson(
		state,
		{ title: "First code path", files: ["src/a.ts", " "], question: "What runs first?" },
		"2026-01-01T00:00:00.000Z",
	);
	assert.equal(state.activeLesson?.id, "lesson-1");
	assert.deepEqual(state.activeLesson?.files, ["src/a.ts"]);
	const whileActive = restoreSourceClawState([
		{ type: "custom", customType: SOURCE_CLAW_STATE_CUSTOM_TYPE, data: state },
	]);
	assert.deepEqual(whileActive, state);

	state = addSourceClawNote(
		state,
		{ text: "Entry points are called first", file: "src/a.ts", line: 12 },
		"2026-01-01T00:02:00.000Z",
	);
	state = finishSourceClawLesson(state, "The entry point runs before setup.", "2026-01-01T00:03:00.000Z");
	assert.equal(state.activeLesson, undefined);
	assert.equal(state.completed.length, 1);
	assert.equal(state.completed[0]?.summary, "The entry point runs before setup.");
	assert.equal(state.notes.length, 1);
	const restored = restoreSourceClawState([
		{ type: "custom", customType: SOURCE_CLAW_STATE_CUSTOM_TYPE, data: state },
	]);
	assert.deepEqual(restored, state);

	state = beginSourceClawLesson(state, { title: "Second", files: ["src/b.ts"], question: "Why?" });
	assert.equal(state.activeLesson?.id, "lesson-2");
});

test("invalid lifecycle operations and malformed snapshots are rejected", () => {
	const empty = createSourceClawState();
	assert.throws(() => beginSourceClawLesson(empty, { title: "T", files: ["a"], question: "Q" }), /Set a source root/);
	assert.throws(() => finishSourceClawLesson(empty, "done"), /no active/);
	const rooted = setSourceRoot(empty, "D:/source");
	assert.throws(() => beginSourceClawLesson(rooted, { title: " ", files: ["a.ts"], question: "Q" }), /needs a title/);
	const active = beginSourceClawLesson(rooted, { title: "T", files: ["a.ts"], question: "Q" });
	assert.throws(() => beginSourceClawLesson(active, { title: "T2", files: ["b.ts"], question: "Q2" }), /still active/);
	assert.equal(parseSourceClawState({ version: 99 }), undefined);
	assert.equal(parseSourceClawState({ version: 1, completed: "no", notes: [] }), undefined);
});

test("restore uses the last valid snapshot for our custom type on the given branch", () => {
	let state = setSourceRoot(createSourceClawState(), "D:/source");
	state = beginSourceClawLesson(state, { title: "Snapshot", files: ["src/a.ts"], question: "Q?" });
	const restored = restoreSourceClawState([
		{ type: "message" },
		{ type: "custom", customType: "other-extension", data: { hello: true } },
		{ type: "custom", customType: SOURCE_CLAW_STATE_CUSTOM_TYPE, data: { version: 1, completed: [] } },
		{ type: "custom", customType: SOURCE_CLAW_STATE_CUSTOM_TYPE, data: state },
		{ type: "custom", customType: SOURCE_CLAW_STATE_CUSTOM_TYPE, data: { version: 2 } },
	]);
	assert.deepEqual(restored, state);
	assert.equal(restoreSourceClawState([]), undefined);
});

test("status formatter explains the next command when empty", () => {
	const emptyText = formatSourceClawStatus(undefined);
	assert.match(emptyText, /\/claw start/);
	let state = setSourceRoot(createSourceClawState(), "D:/source");
	state = beginSourceClawLesson(state, { title: "Read loop", files: ["src/a.ts"], question: "Where?" });
	const text = formatSourceClawStatus(state);
	assert.match(text, /已完成：0 课/);
	assert.match(text, /当前课程：lesson-1 Read loop/);
	assert.match(text, /Where\?/);
});
