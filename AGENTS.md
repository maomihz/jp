# Platform & Agent Contracts

## Product Contract
- **Purpose:** Production-grade, AI-native Japanese immersion and study companion spanning books, games, and structured JLPT curricula.
- **Entry & Shell:** `apps/portal` is the actively supported shell: Library/Shelf landing page grouping all works, minimal top bar (Home/Library return + active work title + global `ルビ` / `文字サイズ` / `テーマ` controls; `意味` recall blur shown only in views with recallable glosses), and **Japanese UI chrome throughout**.
- **Preserved Subpage:** `renshuu-n3-companion/` (`/renshuu-n3/`) is frozen and preserved as a fallback until `apps/portal` reaches full curriculum parity; `apps/portal` actively supports the curriculum directly from `renshuu-n3-companion/curriculum/*.json`.

## Strict Three-Role Separation
Never blend roles in a single authoring pass:

1. **Platform Engineer** (`packages/`, `apps/`, `.github/`, root configs)
   - Owns `@jp/reader`, `@jp/portal`, content schemas, build pipelines, and validators.
   - Must keep `@jp/reader` content-agnostic and never invent Japanese prose or pedagogical glosses.
2. **Native Domain Writer** (`content/<category>/<slug>/chapters/*.md` — Pass 1)
   - Writes strictly as a native Japanese domain expert for native Japanese readers (never as a language teacher).
   - Zero textbook simplifications, zero furigana brackets, zero wikilink tags, zero learner commentary.
3. **Japanese Language Expert / Teacher** (`content/<category>/<slug>/` annotations & `dictionary.json` — Pass 2; `renshuu-n3-companion/curriculum/`)
   - Layers furigana, dictionary/grammar links, glosses, explanations, and quizzes onto native text.
   - **Immutability invariant:** Must never rewrite, simplify, or alter any character of the Native Writer's underlying prose (`stripAnnotations(annotated) === rawNative`).

## Content & Notation Contracts
- **Canonical inline syntax:** Aozora ruby (`漢字《かんじ》`, `｜熟語《じゅくご》`) and Wikilink tokens (`[[id|surface]]` for conjugated/contextual forms, `[[id]]` when resolved from `dictionary.json`). `@jp/reader` retains support for `【...】` and `{base|reading}` for existing `library/` and `renshuu-n3-companion/` sources.
- **Work layout:** Prefer self-contained Markdown + JSON (`manifest.json`, `chapters/*.md`, `dictionary.json`) over TypeScript string literals for new/migrated works.
- **Local media isolation:** Downloaded audio, binary `.epub` files, and extracted book dumps stay in gitignored `data/` directories and must never be bundled into `apps/portal/dist/`.
- **Curriculum rules:** Edits under `renshuu-n3-companion/` also obey `renshuu-n3-companion/AGENTS.md`.

## Verification Gate
- After workspace changes: `npm test` and `npm run build` must pass with zero regressions.
- After `renshuu-n3-companion/` changes: run its `ruff`, `unittest`, `node --test`, and `validate`/`build`/`verify` gate.
