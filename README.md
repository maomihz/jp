# Japanese Study & Media Workspace

Unified repository for Japanese language study tools, interactive reading guides, and podcast archival.

## Structure

- `packages/reader/` — `@jp/reader`: self-contained Japanese AST reader, Aozora/brace furigana parser, and React renderer.
- `apps/portal/` — `@jp/portal`: minimal Vite + React + Tailwind v4 reading shell with integrated guides.
- `renshuu-n3-companion/` — Companion curriculum, validator, and multi-format study guide compiler (Web, Markdown, EPUB 3.3) for Renshuu JLPT N3 Grammar.
- `podcasts/` — `japanese-podcast-archiver` (`podcast-sync`) for downloading, tagging, and verifying Japanese podcast episodes. Local media and sync state live under `podcasts/data/` (gitignored).
- `library/` — Reading guides and notes. Local books and extracted text live under `library/data/` (gitignored).
