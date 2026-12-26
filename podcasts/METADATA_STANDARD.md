# Podcast Metadata & Organization Standard

This document defines the archival layout, embedded tag mapping, and storage-decoupled synchronization model for podcast collections.

## Directory Layout

Sync state is stored separately from media storage so episode files or entire album directories can be moved elsewhere without triggering re-downloads or losing track ordering.

### Sync State (`--state-dir`, default: `<output-dir>/state/`)

Each show maintains a `<state-dir>/<slug>/` directory containing:

- `ledger.json` — Atomically updated ledger recording each verified episode `<guid>`, its permanent chronological track number, filename, byte size, and SHA-256 digest.
- `feed.xml` — Cached RSS snapshot used for offline verification and incremental reconciliation.
- `cover.<ext>` — Saved snapshot of the channel artwork (`jpg` or `png`).

### Media Storage (`--output-dir`, required)

When an album has files on disk or newly fetched episodes, it is stored under `<output-dir>/<Album Title>/`:

- `NNN - <Title>.<ext>` — Audio files prefixed with zero-padded chronological track numbers (minimum 3 digits, `001` = earliest episode).
- `cover.<ext>` — Channel cover artwork stored alongside the audio files.

If all verified episodes for a show have been moved elsewhere, subsequent sync and verification runs remember them from `ledger.json` without re-downloading media or recreating empty album directories.

## Source & Audio Quality Policy

- **Native Enclosures**: Audio files are downloaded directly from the RSS `<enclosure>` stream in their original format and bitrate without re-encoding.
- **Container Integrity**: Original `.mp3` and `.m4a` bitstreams remain untouched; metadata is written atomically into container headers (`ID3v2.4` for `.mp3`, MP4/iTunes `ilst` atoms for `.m4a`).
- **Clean-Slate Tagging**: Pre-existing encoder or studio export tags are stripped before writing canonical tags.

## Single-Album & Ordering Invariants

1. **Uniform Album Identity**: Every episode in a show shares identical `album`, `album_artist`, and `disc` (`1/1`) values.
2. **No Season Splitting**: Season and series grouping tags (`tvsn`, `MVNM`, etc.) are omitted so players keep the entire show in one album.
3. **Monotonic Track Numbering**: Previously synced `<guid>` entries permanently retain their assigned track number from `ledger.json` regardless of upstream RSS truncation. New `<guid>` entries are sorted chronologically by publication date (using reverse feed order as tie-breaker) and appended sequentially starting after the highest recorded track (`1` for the first episode).
4. **Open-Ended Track Tags**: Embedded track numbers omit `total_tracks` (`TRCK = "i"`, `trkn = (i, 0)`) so files moved off-disk never become stale when future episodes publish.

## Reconciliation & Verification Policy

- **Cover-Art Rotation**: When channel artwork changes upstream, `cover.<ext>` is refreshed and new (or re-tagged) episodes embed the updated image. Previously verified on-disk episodes retain their existing embedded artwork without churn.
- **Upstream Episode Edits**: If an episode's RSS `<title>`, `<description>`, or `<link>` changes while its file is on disk, sync re-tags the file (renaming it if `<title>` changed) and updates `ledger.json` while preserving its permanent track number.
- **Dropped-from-RSS Episodes**: Previously synced episodes removed from the upstream RSS feed remain in `ledger.json` and on disk. Sync checks their on-disk byte size (and counts missing files as offsite), while `--verify-only` verifies both byte size and SHA-256 digest against `ledger.json`.

## Catalog & Onboarding Invariants

`verification_errors: []` proves tag and byte integrity against the feed—not that the feed itself is complete or well-ordered.

- **Sanity-check feed boundaries on onboarding**: Inspect the earliest and latest parsed episodes (track `001` title/date vs. total count) for truncated RSS windows (e.g., host caps at 100 items making `001` a mid-series episode) and upstream date or duplicate anomalies (e.g., `1970-01-01` fallback dates sorting ahead of episode 1).
- **Surface anomalies before locking in track numbers**: Because track numbers in `ledger.json` are permanent and append-only, backfilling older episodes later cannot reorder existing tracks. If a feed is truncated or malformed, report the gap and any native archival source (or record accepted upstream quirks inline in `catalog.toml`) instead of silently proceeding.
- **Keep quirk notes current**: When upstream feed behavior changes (e.g., broken dates fixed, duplicates removed, or feed window expanded), update or remove stale inline comments in `catalog.toml` and docs so they reflect live reality.

## Canonical Tag Mapping

| Canonical Field | Value Rule | MP3 (`ID3v2.4`, UTF-8) | M4A (MP4 / iTunes Atom) |
| :--- | :--- | :--- | :--- |
| Title | RSS `<title>` | `TIT2` | `©nam` |
| Artist | Canonical host name | `TPE1` | `©ART` |
| Album Artist | Canonical host name | `TPE2` | `aART` |
| Album | Canonical show name | `TALB` | `©alb` |
| Track Number | Monotonic chronological `i` (`1` = first episode, no total) | `TRCK` (`"i"`) | `trkn` (`(i, 0)`) |
| Disc Number | `1/1` | `TPOS` (`"1/1"`) | `disk` (`(1, 1)`) |
| Release Date | RSS `<pubDate>` normalized to UTC `YYYY-MM-DD` (fallback `1970-01-01`) | `TDRC` | `©day` |
| Genre | Configured `<genre>` (default `Podcast`) | `TCON` | `©gen` |
| Language | ISO 639-2 `<lang>` | `TLAN` | `----:com.apple.iTunes:LANGUAGE` |
| Description | Plain-text RSS `<description>` (HTML stripped) | `COMM` (`lang=<lang>`, `desc=""`) | `©cmt`, `ldes` |
| Cover Art | Channel artwork (`image/jpeg` or `image/png`) | `APIC` (Front Cover, type `3`) | `covr` (`MP4Cover`) |
| Podcast Flag | Enabled | — | `pcst` (`True`) |
| Episode GUID | RSS `<guid>` (fallback `<enclosure>` URL) | `TXXX:PODCAST_GUID` | `----:com.apple.iTunes:PODCAST_GUID` |
| Episode URL | RSS `<link>` (ASCII-only in ID3 `WOAR`) | `WOAR` | `----:com.apple.iTunes:PODCAST_URL` |

## CLI Usage

Shows are declared in a TOML catalog (for example, `podcasts/catalog.toml`) with `[[shows]]` entries specifying `slug`, `album_title`, `artist`, `feed_url`, and optional `language` (default `"jpn"`) / `genre` (default `"Podcast"`).

Sync new episodes into the local data directory:

```bash
uv run --project podcasts podcast-sync --catalog podcasts/catalog.toml --output-dir podcasts/data
```

Sync into a separate output directory while preserving shared sync state:

```bash
uv run --project podcasts podcast-sync --catalog podcasts/catalog.toml --output-dir /path/to/output --state-dir podcasts/data/state
```

Verify on-disk metadata, SHA-256 digests, and ledger integrity offline:

```bash
uv run --project podcasts podcast-sync --catalog podcasts/catalog.toml --output-dir podcasts/data --verify-only
```

Limit sync or verification to specific shows (repeatable):

```bash
uv run --project podcasts podcast-sync --catalog podcasts/catalog.toml --output-dir podcasts/data --show seika-japanese-podcast --verify-only
```
