# Platform & Agent Contracts

## Product Contract
- **Purpose:** Production-grade, AI-native Japanese immersion and study companion spanning books, games, and structured JLPT curricula.
- **Entry & Shell:** `apps/portal` is the actively supported shell: Library/Shelf landing page grouping all works, minimal top bar (Home/Library return + active work title + global `ルビ` / `意味` / `文字サイズ` / `テーマ` controls), and **Japanese UI chrome throughout**.
- **URL State:** Active work (`?work=`) and reading position (`?chapter=`, `?lesson=`, `?matrix=`) persist across reloads via query parameters.
- **Preserved Subpage:** `renshuu-n3-companion/` (`/renshuu-n3/`) is frozen and preserved as a fallback until `apps/portal` reaches full curriculum parity (lesson stars/progress & filters, persisted quiz answers, lesson contrast tables & example structure notes, and lesson/matrix cross-links); `apps/portal` actively supports the curriculum directly from `renshuu-n3-companion/curriculum/*.json`.

## Strict Three-Role Separation
Never blend roles in a single authoring pass:

1. **Platform Engineer** (`packages/`, `apps/`, `scripts/`, `.github/`, root configs)
   - Owns `@jp/reader`, `@jp/portal`, content schemas, build pipelines, and validators.
   - Must keep `@jp/reader` content-agnostic and never invent Japanese prose or pedagogical glosses.
2. **Native Domain Writer** (`content/<category>/<slug>/chapters/*.md` — Pass 1)
   - Writes strictly as a native Japanese domain expert for native Japanese readers (never as a language teacher).
   - Zero textbook simplifications, zero furigana brackets, zero wikilink tags, zero learner commentary.
   - Prioritize natural native prose over pedagogical coverage; never force JLPT grammar patterns into prose to hit coverage.
3. **Japanese Language Expert / Teacher** (`content/<category>/<slug>/` annotations & `dictionary.json` — Pass 2; `renshuu-n3-companion/curriculum/`)
   - Layers furigana, dictionary/grammar links, glosses, explanations, and quizzes onto native text.
   - **Immutability invariant:** Must never rewrite, simplify, or alter any character of the Native Writer's underlying prose (`stripAnnotations(annotated) === rawNative`), enforced via `npm run validate:content -- --check-immutability <pass-1-ref>`.
   - Link every `dictionary.json` entry from chapter text (`[[id]]`), unless the work explicitly declares its dictionary as a standalone reference deck; never force awkward token-to-pattern mappings for coverage.
   - Quiz `context_en` prompts supply situational or pragmatic cues without leaking the target answer's English translation.

## Content & Notation Contracts
- **Canonical inline syntax (`content/`):** Aozora ruby only (`漢字《かんじ》`, `｜熟語《じゅくご》`) and bare Wikilink tokens (`[[id]]`, or `[[id|surface]]` for conjugated/contextual forms). Japanese lenticular brackets (`【…】`) are plain punctuation. `@jp/reader` retains `{base|reading}` exclusively for legacy `renshuu-n3-companion/` JSON (rejected in `content/` by `validate:content`).
- **Work layout & schema:** All books, games, and reading guides live in self-contained `content/<category>/<slug>/` directories (never TypeScript string literals) containing:
  - `manifest.json`: `{ id, category: "book"|"game"|"curriculum", title, subtitle, level, badge?, dictionaryMode?: "inline"|"deck", chapters: [{ id, title, subtitle?, summary?, file }] }`
  - `chapters/*.md`: strict 1:1 `chapters/<name>.md` mapping with `manifest.json` (no unreferenced `.md` files).
  - `dictionary.json` (optional; required when chapters use `[[...]]` tokens): object keyed by **canonical Japanese headword** (`id`, e.g., `"アイテムボックス"`, `"〜ざるを得ない"` — no romaji, no hiragana-only keys) with `{ id, kind: "vocab"|"grammar", kanji, kana, level, meaning, pos?, note?, example? }`. Token classification (`vocab` vs `grammar`) lives solely in `dictionary.json`, never in inline prefixes.
- **Language policy (`content/`):** `manifest.json` metadata (`title`, `subtitle`, `badge`, chapter `title`/`summary`) and `dictionary.json` tags (`level`, `pos`) are **Japanese**. `dictionary.json` glosses (`meaning`, `note`) are Japanese for N2/N1 works and English (or Japanese) for N3/mixed works, kept consistent within each work.
- **Provenance & spoilers (`content/`):** Quotations or examples drawn from a source work must carry a provenance reference (e.g., chapter/scene) or be marked as paraphrases/composed examples; narrative companion works must declare their spoiler stance (e.g., spoiler-free vs. full-spoiler) in metadata or intro.
- **Edition attestation (`content/`):** Game and media companion terms, readings, mechanics, and localized glosses must be attested for the target title/edition; never import later-generation renames or mechanics—describe generically or omit when unattested.
- **Portal registration:** Register works explicitly in `apps/portal/src/catalog.ts` via `defineChapterWork(...)` (importing `manifest.json` directly while lazy-loading `chapters/*.md` and `dictionary.json`). No implicit filesystem globbing — registration stays compile-time checked and code-split.
- **Local media isolation:** Downloaded audio, binary `.epub` files, and extracted book dumps stay in gitignored `data/` directories and must never be bundled into `apps/portal/dist/`.
- **Curriculum rules:** Edits under `renshuu-n3-companion/` also obey `renshuu-n3-companion/AGENTS.md`.

## Verification Gate
- After workspace or content changes: `npm run lint`, `npm run validate:content`, `npm test`, and `npm run build` must pass with zero regressions. For full local portal builds including `/renshuu-n3/`, run `python3 -m renshuu_n3 build` in `renshuu-n3-companion/` before `npm run build` (matching CI; bare `npm run build` omits `/renshuu-n3/`).
- After Teacher Pass 2 annotation commits: run `npm run validate:content -- --check-immutability <pass-1-ref>`.
- After `renshuu-n3-companion/` changes: run its `ruff`, `unittest`, `node --test`, and `validate`/`build`/`verify` gate.
- After `podcasts/` changes: run `uv run python -m unittest discover -s tests -v` in `podcasts/`.
