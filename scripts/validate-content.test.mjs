import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	checkImmutability,
	stripAnnotations,
	validateChapterMarkdown,
	validateDictionaryData,
	validateDictionaryReachability,
} from "./validate-content.mjs";

const SAMPLE_DICTIONARY = {
	農場: {
		id: "農場",
		kind: "vocab",
		kanji: "農場",
		kana: "のうじょう",
		meaning: "Farm.",
		level: "N3",
		example: "農場で素材を集める。",
	},
	"〜に違いない": {
		id: "〜に違いない",
		kind: "grammar",
		kanji: "〜に違いない",
		kana: "〜にちがいない",
		meaning: "Must be.",
		level: "N3",
		example: "役立つに違いない。",
	},
};

describe("validateChapterMarkdown", () => {
	it("accepts valid ruby, dictionary tokens, and code spans containing literal brackets", () => {
		const markdown = [
			"ポッケ[[農場]]では｜採掘《さいくつ》や採取《さいしゅ》ができる。",
			"強敵[[〜に違いない|に違《ちが》いありません]]。",
			"コード例 `[[unresolved]] 漢字《unclosed` は無視される。",
			"```txt",
			"[[also-ignored]] 漢字《unclosed",
			"```",
		].join("\n");

		const result = validateChapterMarkdown({
			markdown,
			fileLabel: "chapters/01.md",
			dictionary: SAMPLE_DICTIONARY,
		});

		assert.deepEqual(result.errors, []);
		assert.equal(result.tokenCount, 2);
		assert.deepEqual(
			result.referencedTokenIds,
			new Set(["農場", "〜に違いない"]),
		);
	});

	it("reports unknown dictionary tokens, unclosed tokens, mismatched delimiters, legacy ruby, and broken token+ruby combinations", () => {
		const markdown = [
			"不明な語[[存在しない語]]がある。",
			"閉じていない[[農場 がある。",
			"閉じていない漢字《かんじ がある。",
			"余分な｜区切りがある。",
			"不一致の括弧漢字《かんじ}がある。",
			"トークン外ルビ[[農場|農場]]《のうじょう》は不可。",
			"トークン囲み｜[[農場]]《のうじょう》も不可。",
			"旧記法{一人暮|ひとりぐ}らしは不可。",
		].join("\n");

		const result = validateChapterMarkdown({
			markdown,
			fileLabel: "chapters/bad.md",
			dictionary: SAMPLE_DICTIONARY,
		});

		assert.equal(result.errors.length, 9);
		assert.match(
			result.errors[0],
			/chapters\/bad\.md:1: unknown dictionary token id "存在しない語"/,
		);
		assert.match(
			result.errors[1],
			/chapters\/bad\.md:2: malformed or unclosed wikilink token/,
		);
		assert.match(
			result.errors[2],
			/chapters\/bad\.md:3: malformed or unclosed Aozora ruby/,
		);
		assert.match(
			result.errors[3],
			/chapters\/bad\.md:4: stray ruby base delimiter/,
		);
		assert.match(
			result.errors[4],
			/chapters\/bad\.md:5: malformed or unclosed Aozora ruby/,
		);
		assert.match(
			result.errors[5],
			/chapters\/bad\.md:6: malformed or unclosed Aozora ruby/,
		);
		assert.match(
			result.errors[6],
			/chapters\/bad\.md:7: malformed or unclosed Aozora ruby/,
		);
		assert.match(
			result.errors[7],
			/chapters\/bad\.md:7: stray ruby base delimiter/,
		);
		assert.match(
			result.errors[8],
			/chapters\/bad\.md:8: legacy "\{base\|reading\}" ruby is disallowed/,
		);
	});

	it("preserves kanji immediately before {base|reading}", () => {
		assert.equal(stripAnnotations("私{一人暮|ひとりぐ}らし"), "私一人暮らし");
	});
});

describe("validateDictionaryData", () => {
	it("flags mismatched entry ids, invalid kind, missing required fields, and invalid inline syntax", () => {
		const result = validateDictionaryData(
			{
				農場: SAMPLE_DICTIONARY.農場,
				語彙: {
					id: "別ID",
					kind: "invalid",
					kanji: "語彙《ごい",
					kana: "",
					meaning: "{一人暮|ひとりぐ}らし",
					level: "N2",
					example: "[[農場]]へ行く。",
				},
			},
			"dictionary.json",
		);

		assert.equal(result.errors.length, 6);
		assert.match(result.errors[0], /mismatched id "別ID"/);
		assert.match(result.errors[1], /invalid kind "invalid"/);
		assert.match(result.errors[2], /missing non-empty "kana"/);
		assert.match(
			result.errors[3],
			/\.kanji: malformed or unclosed Aozora ruby/,
		);
		assert.match(
			result.errors[4],
			/\.meaning: legacy "\{base\|reading\}" ruby is disallowed/,
		);
		assert.match(
			result.errors[5],
			/\.example: wikilink tokens are not allowed/,
		);
	});
});

describe("validateDictionaryReachability", () => {
	it("flags unlinked dictionary entries in default inline mode", () => {
		const errors = validateDictionaryReachability({
			dictionary: SAMPLE_DICTIONARY,
			referencedTokenIds: new Set(["農場"]),
			fileLabel: "dictionary.json",
		});

		assert.equal(errors.length, 1);
		assert.match(
			errors[0],
			/dictionary entry "〜に違いない" is not linked from any chapter/,
		);
	});

	it("accepts fully linked dictionaries and explicit deck-only dictionaries", () => {
		assert.deepEqual(
			validateDictionaryReachability({
				dictionary: SAMPLE_DICTIONARY,
				referencedTokenIds: new Set(["農場", "〜に違いない"]),
				fileLabel: "dictionary.json",
			}),
			[],
		);
		assert.deepEqual(
			validateDictionaryReachability({
				dictionary: SAMPLE_DICTIONARY,
				referencedTokenIds: new Set(),
				dictionaryMode: "deck",
				fileLabel: "dictionary.json",
			}),
			[],
		);
	});
});

describe("checkImmutability and stripAnnotations", () => {
	it("passes when annotations are layered onto native prose without altering characters", () => {
		const baseMarkdown = "ポッケ農場では採掘ができる。\n役立つに違いない。";
		const annotatedMarkdown =
			"ポッケ[[農場]]では｜採掘《さいくつ》ができる。\n役立つ[[〜に違いない]]。";

		assert.equal(
			stripAnnotations(annotatedMarkdown, {
				resolveTokenSurface: (id) =>
					SAMPLE_DICTIONARY[id]?.kanji.replace(/^〜/, ""),
			}),
			baseMarkdown,
		);

		const mismatch = checkImmutability({
			currentMarkdown: annotatedMarkdown,
			baseMarkdown,
			currentDictionary: SAMPLE_DICTIONARY,
			baseDictionary: null,
			fileLabel: "chapters/01.md",
		});
		assert.equal(mismatch, null);
	});

	it("fails with line diagnostics when underlying native prose is modified", () => {
		const baseMarkdown = "ポッケ農場では採掘ができる。\n役立つに違いない。";
		const alteredMarkdown =
			"ポッケ[[農場]]では採掘《さいくつ》ができます。\n役立つ[[〜に違いない]]。";

		const mismatch = checkImmutability({
			currentMarkdown: alteredMarkdown,
			baseMarkdown,
			currentDictionary: SAMPLE_DICTIONARY,
			baseDictionary: null,
			fileLabel: "chapters/01.md",
		});

		assert.notEqual(mismatch, null);
		assert.match(
			mismatch,
			/chapters\/01\.md:1: stripped prose differs from base revision/,
		);
	});
});
