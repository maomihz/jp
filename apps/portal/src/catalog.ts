import * as React from "react";
import namiyaManifest from "../../../content/books/namiya-n2/manifest.json";
import mh2ndgManifest from "../../../content/games/mh2ndg/manifest.json";
import type {
	DictionaryEntry,
	LoadedChapterWork,
	WorkManifest,
} from "./ChapterWorkView";

export type WorkCategory = "book" | "game" | "curriculum";

export const WORK_CATEGORIES: readonly WorkCategory[] = [
	"book",
	"game",
	"curriculum",
];

export const WORK_CATEGORY_LABELS: Readonly<Record<WorkCategory, string>> = {
	book: "書籍・読書ガイド",
	game: "ゲーム",
	curriculum: "カリキュラム",
};

interface WorkMetadata {
	readonly id: string;
	readonly category: WorkCategory;
	readonly title: string;
	readonly subtitle: string;
	readonly level: string;
	readonly meta: string;
}

export interface ChapterWorkDefinition extends WorkMetadata {
	readonly kind: "chapter";
	readonly manifest: WorkManifest;
	readonly loadContent: () => Promise<Omit<LoadedChapterWork, "manifest">>;
}

export interface CurriculumWorkDefinition extends WorkMetadata {
	readonly kind: "curriculum";
}

export type WorkDefinition = ChapterWorkDefinition | CurriculumWorkDefinition;

export interface ChapterWorkRegistration {
	readonly manifest: WorkManifest;
	readonly meta?: string;
	readonly loadContent: () => Promise<Omit<LoadedChapterWork, "manifest">>;
}

export function defineChapterWork({
	manifest,
	meta,
	loadContent,
}: ChapterWorkRegistration): ChapterWorkDefinition {
	return {
		kind: "chapter",
		id: manifest.id,
		category: manifest.category,
		title: manifest.title,
		subtitle: manifest.subtitle,
		level: manifest.level,
		meta: meta ?? `全${manifest.chapters.length}章`,
		manifest,
		loadContent,
	};
}

interface ResolvedChapterWork {
	readonly View: React.ComponentType<{ readonly work: LoadedChapterWork }>;
	readonly work: LoadedChapterWork;
}

const LazyCurriculumView = React.lazy(async () => {
	const { CurriculumView } = await import("./CurriculumView");
	return { default: CurriculumView };
});

const resolvedChapterWorkCache = new Map<string, ResolvedChapterWork>();
const pendingChapterWorkCache = new Map<string, Promise<ResolvedChapterWork>>();

function loadChapterWork(
	definition: ChapterWorkDefinition,
): Promise<ResolvedChapterWork> {
	const pending = pendingChapterWorkCache.get(definition.id);
	if (pending) {
		return pending;
	}
	const promise = Promise.all([
		import("./ChapterWorkView"),
		definition.loadContent(),
	])
		.then(([{ ChapterWorkView }, content]) => {
			const resolved: ResolvedChapterWork = {
				View: ChapterWorkView,
				work: { manifest: definition.manifest, ...content },
			};
			resolvedChapterWorkCache.set(definition.id, resolved);
			return resolved;
		})
		.catch((error: unknown) => {
			pendingChapterWorkCache.delete(definition.id);
			throw error;
		});
	pendingChapterWorkCache.set(definition.id, promise);
	return promise;
}

function LoadedChapterWorkView({
	definition,
}: {
	definition: ChapterWorkDefinition;
}) {
	const [resolved, setResolved] = React.useState<
		ResolvedChapterWork | undefined
	>(() => resolvedChapterWorkCache.get(definition.id));
	const [loadFailed, setLoadFailed] = React.useState(false);
	const requestIdRef = React.useRef(0);

	const activeResolved =
		resolved?.work.manifest.id === definition.id ? resolved : undefined;

	const startLoad = React.useCallback(() => {
		const cached = resolvedChapterWorkCache.get(definition.id);
		if (cached) {
			setResolved(cached);
			setLoadFailed(false);
			return;
		}
		requestIdRef.current += 1;
		const requestId = requestIdRef.current;
		setResolved(undefined);
		setLoadFailed(false);
		loadChapterWork(definition).then(
			(loaded) => {
				if (requestIdRef.current === requestId) {
					setResolved(loaded);
				}
			},
			() => {
				if (requestIdRef.current === requestId) {
					setLoadFailed(true);
				}
			},
		);
	}, [definition]);

	React.useEffect(() => {
		startLoad();
		return () => {
			requestIdRef.current += 1;
		};
	}, [startLoad]);

	if (loadFailed) {
		return React.createElement(
			"div",
			{
				className:
					"mx-auto max-w-4xl space-y-3 px-4 py-16 text-center text-sm text-stone-600 dark:text-stone-400",
			},
			React.createElement("p", null, "作品の読み込みに失敗しました。"),
			React.createElement(
				"button",
				{
					type: "button",
					onClick: startLoad,
					className:
						"rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800",
				},
				"再試行",
			),
		);
	}

	if (!activeResolved) {
		return React.createElement(
			"div",
			{
				className:
					"mx-auto max-w-4xl px-4 py-16 text-center text-sm text-stone-500 dark:text-stone-400",
			},
			"読み込み中…",
		);
	}

	return React.createElement(activeResolved.View, {
		work: activeResolved.work,
	});
}

export function WorkView({ work }: { work: WorkDefinition }) {
	if (work.kind === "curriculum") {
		return React.createElement(LazyCurriculumView);
	}
	return React.createElement(LoadedChapterWorkView, { definition: work });
}

const namiyaChapterLoaders = import.meta.glob<string>(
	"../../../content/books/namiya-n2/chapters/*.md",
	{ query: "?raw", import: "default" },
);

const mh2ndgChapterLoaders = import.meta.glob<string>(
	"../../../content/games/mh2ndg/chapters/*.md",
	{ query: "?raw", import: "default" },
);

async function loadChapterMap(
	loaders: Record<string, () => Promise<string>>,
): Promise<Record<string, string>> {
	const entries = await Promise.all(
		Object.entries(loaders).map(async ([rawPath, load]) => {
			const markerIndex = rawPath.lastIndexOf("chapters/");
			const key = markerIndex >= 0 ? rawPath.slice(markerIndex) : rawPath;
			return [key, await load()] as const;
		}),
	);
	return Object.fromEntries(entries);
}

export const WORKS: readonly WorkDefinition[] = [
	defineChapterWork({
		manifest: namiyaManifest as WorkManifest,
		meta: `全${namiyaManifest.chapters.length}章・重要語彙カード`,
		loadContent: async () => {
			const [dictMod, chaptersByFile] = await Promise.all([
				import("../../../content/books/namiya-n2/dictionary.json"),
				loadChapterMap(namiyaChapterLoaders),
			]);
			return {
				dictionary: dictMod.default as Record<string, DictionaryEntry>,
				chaptersByFile,
			};
		},
	}),
	defineChapterWork({
		manifest: mh2ndgManifest as WorkManifest,
		meta: `全${mh2ndgManifest.chapters.length}章・ポップアップ辞書`,
		loadContent: async () => {
			const [dictMod, chaptersByFile] = await Promise.all([
				import("../../../content/games/mh2ndg/dictionary.json"),
				loadChapterMap(mh2ndgChapterLoaders),
			]);
			return {
				dictionary: dictMod.default as Record<string, DictionaryEntry>,
				chaptersByFile,
			};
		},
	}),
	{
		kind: "curriculum",
		id: "n3-grammar",
		category: "curriculum",
		title: "JLPT N3 文法",
		subtitle: "単元別レッスン・確認クイズ・類義表現マトリクス",
		level: "JLPT N3",
		meta: "全12単元・類義表現12表",
	},
];

const WORKS_BY_ID = new Map<string, WorkDefinition>(
	WORKS.map((work) => [work.id, work]),
);

const LEGACY_VIEW_TO_WORK_ID: Readonly<Record<string, string>> = {
	guide: "namiya-n2",
	mh2ndg: "mh2ndg",
	curriculum: "n3-grammar",
};

export function resolveWorkFromSearch(
	search: string,
): WorkDefinition | undefined {
	const params = new URLSearchParams(search);
	const workId = params.get("work");
	if (workId) {
		return WORKS_BY_ID.get(workId);
	}
	const legacyView = params.get("view");
	if (legacyView) {
		const mappedId = LEGACY_VIEW_TO_WORK_ID[legacyView];
		if (mappedId) {
			return WORKS_BY_ID.get(mappedId);
		}
	}
	return undefined;
}
