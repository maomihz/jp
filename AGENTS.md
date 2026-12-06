# Platform & Agent Contracts

## Product Contract
- **Purpose:** Production-grade, AI-native Japanese immersion and study companion spanning books, games, and structured JLPT curricula.
- **Entry & Shell:** `apps/portal` is the actively supported shell: Library/Shelf landing page grouping all works, minimal top bar (Home/Library return + active work title + global `ルビ` / `文字サイズ` / `テーマ` controls; `意味` recall blur shown only in views with recallable glosses), and **Japanese UI chrome throughout**.
- **URL State:** Active work (`?work=`) and reading position (`?chapter=`, `?lesson=`, `?matrix=`) persist across reloads via query parameters.
- **Preserved Subpage:** `renshuu-n3-companion/` (`/renshuu-n3/`) is frozen and preserved as a fallback until `apps/portal` reaches full curriculum parity; `apps/portal` actively supports the curriculum directly from `renshuu-n3-companion/curriculum/*.json`.

## Strict Three-Role Separation
Never blend roles in a single authoring pass:

1. **Platform Engineer** (`packages/`, `apps/`, `scripts/`, `.github/`, root configs)
   - Owns `@jp/reader`, `@jp/portal`, content schemas, build pipelines, and validators.
   - Must keep `@jp/reader` content-agnostic and never invent Japanese prose or pedagogical glosses.
2. **Native Domain Writer** (`content/<category>/<slug>/chapters/*.md` — Pass 1)
   - Writes strictly as a native Japanese domain expert for native Japanese readers (never as a language teacher).
   - Zero textbook simplifications, zero furigana brackets, zero wikilink tags, zero learner commentary.
3. **Japanese Language Expert / Teacher** (`content/<category>/<slug>/` annotations & `dictionary.json` — Pass 2; `renshuu-n3-companion/curriculum/`)
   - Layers furigana, dictionary/grammar links, glosses, explanations, and quizzes onto native text.
   - **Immutability invariant:** Must never rewrite, simplify, or alter any character of the Native Writer's underlying prose (`stripAnnotations(annotated) === rawNative`), enforced via `npm run validate:content -- --check-immutability <pass-1-ref>`.

## Content & Notation Contracts
- **Canonical inline syntax:** Aozora ruby (`漢字《かんじ》`, `｜熟語《じゅくご》`) and Wikilink tokens (`[[id|surface]]` for conjugated/contextual forms, `[[id]]` when resolved from `dictionary.json`). `@jp/reader` retains support for `【...】` and `{base|reading}` for existing `library/` and `renshuu-n3-companion/` sources.
- **Work layout & schema:** Self-contained `content/<category>/<slug>/` directories (never TypeScript string literals) containing:
  - `manifest.json`: `{ id, category: "book"|"game"|"curriculum", title, subtitle, level, badge?, chapters: [{ id, title, subtitle?, summary?, file }] }`
  - `chapters/*.md`: one Markdown file per entry in `manifest.json` (no unreferenced `.md` files).
  - `dictionary.json` (optional; required when chapters contain `[[...]]` tokens): object keyed by `id` with `{ id, kanji, kana, meaning, level, example }`.
- **Portal registration:** Register works explicitly in `apps/portal/src/catalog.ts` via `defineChapterWork(...)` (importing `manifest.json` directly while lazy-loading `chapters/*.md` and `dictionary.json`) or `createLazyGuideWork(...)` (single-file reading guides under `library/`). No implicit filesystem globbing — registration stays compile-time checked and code-split.
- **Local media isolation:** Downloaded audio, binary `.epub` files, and extracted book dumps stay in gitignored `data/` directories and must never be bundled into `apps/portal/dist/`.
- **Curriculum rules:** Edits under `renshuu-n3-companion/` also obey `renshuu-n3-companion/AGENTS.md`.

## Verification Gate
- After workspace or content changes: `npm run validate:content`, `npm test`, and `npm run build` must pass with zero regressions.
- After Teacher Pass 2 annotation commits: run `npm run validate:content -- --check-immutability <pass-1-ref>`.
- After `renshuu-n3-companion/` changes: run its `ruff`, `unittest`, `node --test`, and `validate`/`build`/`verify` gate.
