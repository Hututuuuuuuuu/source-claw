// Persistent, branch-aware learning state for Source Claw. Pure functions only.

export const SOURCE_CLAW_STATE_VERSION = 1 as const;
export const SOURCE_CLAW_STATE_CUSTOM_TYPE = "source-claw-state";

export interface SourceClawLesson {
	id: string;
	title: string;
	files: string[];
	question: string;
	startedAt: string;
}

export interface SourceClawCompletedLesson extends SourceClawLesson {
	summary: string;
	completedAt: string;
}

export interface SourceClawNote {
	text: string;
	file?: string;
	line?: number;
	createdAt: string;
}

export interface SourceClawState {
	version: typeof SOURCE_CLAW_STATE_VERSION;
	sourceRoot?: string;
	activeLesson?: SourceClawLesson;
	completed: SourceClawCompletedLesson[];
	notes: SourceClawNote[];
}

export interface SourceClawLessonInput {
	title: string;
	files: string[];
	question: string;
}

export interface SourceClawNoteInput {
	text: string;
	file?: string;
	line?: number;
}

/** A session entry can carry opaque extension data without entering model context. */
export interface SourceClawJournalEntry {
	type: string;
	customType?: string;
	data?: unknown;
}

export function createSourceClawState(): SourceClawState {
	return { version: SOURCE_CLAW_STATE_VERSION, completed: [], notes: [] };
}

export function setSourceRoot(state: SourceClawState, sourceRoot: string): SourceClawState {
	const trimmed = sourceRoot.trim();
	if (!trimmed) throw new Error("Source root cannot be empty.");
	return { ...state, sourceRoot: trimmed };
}

export function beginSourceClawLesson(
	state: SourceClawState,
	input: SourceClawLessonInput,
	now: string = new Date().toISOString(),
): SourceClawState {
	if (!state.sourceRoot) throw new Error("Set a source root with /claw start <path> first.");
	if (state.activeLesson) {
		throw new Error(`Lesson ${state.activeLesson.id} is still active. Finish it before starting another.`);
	}
	const title = input.title.trim();
	const question = input.question.trim();
	const files = input.files.map((file) => file.trim()).filter(Boolean);
	if (!title || !question || files.length === 0) {
		throw new Error("A lesson needs a title, at least one file, and a checkpoint question.");
	}
	return {
		...state,
		activeLesson: {
			id: `lesson-${state.completed.length + 1}`,
			title,
			files,
			question,
			startedAt: now,
		},
	};
}

export function finishSourceClawLesson(
	state: SourceClawState,
	summary: string,
	now: string = new Date().toISOString(),
): SourceClawState {
	const lesson = state.activeLesson;
	if (!lesson) throw new Error("There is no active Source Claw lesson to finish.");
	const cleanSummary = summary.trim();
	if (!cleanSummary) throw new Error("A lesson summary cannot be empty.");
	const { activeLesson: _finishedLesson, ...rest } = state;
	return {
		...rest,
		completed: [...state.completed, { ...lesson, summary: cleanSummary, completedAt: now }],
	};
}

export function addSourceClawNote(
	state: SourceClawState,
	input: SourceClawNoteInput,
	now: string = new Date().toISOString(),
): SourceClawState {
	const text = input.text.trim();
	if (!text) throw new Error("A note cannot be empty.");
	if (input.line !== undefined && (!Number.isInteger(input.line) || input.line < 1)) {
		throw new Error("A note line must be a positive integer.");
	}
	const note: SourceClawNote = {
		text,
		...(input.file?.trim() ? { file: input.file.trim() } : {}),
		...(input.line === undefined ? {} : { line: input.line }),
		createdAt: now,
	};
	return { ...state, notes: [...state.notes, note] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function parseLesson(value: unknown): SourceClawLesson | undefined {
	if (!isRecord(value)) return undefined;
	if (
		typeof value.id !== "string" ||
		typeof value.title !== "string" ||
		!isStringArray(value.files) ||
		typeof value.question !== "string" ||
		typeof value.startedAt !== "string"
	) {
		return undefined;
	}
	return {
		id: value.id,
		title: value.title,
		files: value.files,
		question: value.question,
		startedAt: value.startedAt,
	};
}

function parseCompletedLesson(value: unknown): SourceClawCompletedLesson | undefined {
	const lesson = parseLesson(value);
	if (!lesson || !isRecord(value)) return undefined;
	if (typeof value.summary !== "string" || typeof value.completedAt !== "string") return undefined;
	return { ...lesson, summary: value.summary, completedAt: value.completedAt };
}

function parseNote(value: unknown): SourceClawNote | undefined {
	if (!isRecord(value) || typeof value.text !== "string" || typeof value.createdAt !== "string") return undefined;
	if (value.file !== undefined && typeof value.file !== "string") return undefined;
	if (
		value.line !== undefined &&
		(typeof value.line !== "number" || !Number.isInteger(value.line) || value.line < 1)
	) {
		return undefined;
	}
	return {
		text: value.text,
		...(value.file === undefined ? {} : { file: value.file }),
		...(value.line === undefined ? {} : { line: value.line }),
		createdAt: value.createdAt,
	};
}

/** Validate data read back from a session file before trusting it. */
export function parseSourceClawState(value: unknown): SourceClawState | undefined {
	if (!isRecord(value) || value.version !== SOURCE_CLAW_STATE_VERSION) return undefined;
	if (value.sourceRoot !== undefined && typeof value.sourceRoot !== "string") return undefined;
	if (!Array.isArray(value.completed) || !Array.isArray(value.notes)) return undefined;
	const completed: SourceClawCompletedLesson[] = [];
	for (const item of value.completed) {
		const lesson = parseCompletedLesson(item);
		if (!lesson) return undefined;
		completed.push(lesson);
	}
	const notes: SourceClawNote[] = [];
	for (const item of value.notes) {
		const note = parseNote(item);
		if (!note) return undefined;
		notes.push(note);
	}
	let activeLesson: SourceClawLesson | undefined;
	if (value.activeLesson !== undefined) {
		activeLesson = parseLesson(value.activeLesson);
		if (!activeLesson) return undefined;
	}
	return {
		version: SOURCE_CLAW_STATE_VERSION,
		...(value.sourceRoot === undefined ? {} : { sourceRoot: value.sourceRoot }),
		...(activeLesson === undefined ? {} : { activeLesson }),
		completed,
		notes,
	};
}

/** Restore the last valid snapshot on the active branch, never an abandoned branch. */
export function restoreSourceClawState(entries: readonly SourceClawJournalEntry[]): SourceClawState | undefined {
	let state: SourceClawState | undefined;
	for (const entry of entries) {
		if (entry.type !== "custom" || entry.customType !== SOURCE_CLAW_STATE_CUSTOM_TYPE) continue;
		state = parseSourceClawState(entry.data) ?? state;
	}
	return state;
}

export function formatSourceClawStatus(state: SourceClawState | undefined): string {
	if (!state?.sourceRoot) {
		return ["Source Claw 还没开始。", "用法：/claw start <源码目录>"].join("\n");
	}
	const lines = ["Source Claw 学习进度", `源码根目录：${state.sourceRoot}`, `已完成：${state.completed.length} 课`];
	if (state.activeLesson) {
		lines.push(`当前课程：${state.activeLesson.id} ${state.activeLesson.title}`);
		lines.push(`检查问题：${state.activeLesson.question}`);
	} else {
		lines.push("当前没有进行中的课程。");
	}
	if (state.completed.length > 0) {
		const last = state.completed[state.completed.length - 1];
		lines.push(`最近完成：${last.id} ${last.title}`);
	}
	lines.push(`学习笔记：${state.notes.length} 条`);
	return lines.join("\n");
}
