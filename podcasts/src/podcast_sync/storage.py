from __future__ import annotations

import hashlib
import json
import os
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import asdict
from pathlib import Path

from podcast_sync.models import (
    DEFAULT_FILE_MODE,
    SHA256_HEX_PATTERN,
    EpisodeRecord,
    LedgerEntry,
    PodcastConfig,
    SyncLedger,
)


@contextmanager
def atomic_file(target_path: Path, *, suffix: str = ".tmp") -> Iterator[Path]:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    fd, raw_tmp_path = tempfile.mkstemp(
        dir=target_path.parent,
        prefix=f".{target_path.name}.",
        suffix=suffix,
    )
    os.close(fd)
    tmp_path = Path(raw_tmp_path)
    try:
        yield tmp_path
        os.chmod(tmp_path, DEFAULT_FILE_MODE)
        os.replace(tmp_path, target_path)
    except BaseException:
        tmp_path.unlink(missing_ok=True)
        raise


def atomic_write_bytes(path: Path, data: bytes) -> bool:
    if path.is_file() and path.read_bytes() == data:
        return False

    with atomic_file(path, suffix=".tmp") as tmp_path:
        with tmp_path.open("wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
    return True


def compute_file_sha256(file_path: Path) -> str:
    with file_path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def _require_strict_int(value: object, field_name: str, guid: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(
            f"Ledger entry {guid}: {field_name} must be an integer, got {value!r}"
        )
    return value


def load_ledger(ledger_path: Path, config: PodcastConfig) -> SyncLedger:
    if not ledger_path.is_file():
        return SyncLedger(
            slug=config.slug,
            album_title=config.album_title,
            artist=config.artist,
            cover_mime="",
            cover_filename="",
            episodes={},
        )

    payload = json.loads(ledger_path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError(f"Ledger root must be a JSON object: {ledger_path}")

    recorded_slug = payload.get("slug")
    if recorded_slug != config.slug:
        raise ValueError(
            f"Ledger slug mismatch: expected {config.slug!r}, got {recorded_slug!r}"
        )

    cover_mime = payload.get("cover_mime", "")
    cover_filename = payload.get("cover_filename", "")
    if not isinstance(cover_mime, str) or not isinstance(cover_filename, str):
        raise ValueError(
            f"Ledger cover_mime and cover_filename must be strings: {ledger_path}"
        )

    raw_episodes = payload.get("episodes", {})
    if not isinstance(raw_episodes, dict):
        raise ValueError(f"Ledger 'episodes' must be a JSON object: {ledger_path}")

    episodes: dict[str, LedgerEntry] = {}
    for guid, entry in raw_episodes.items():
        if not isinstance(entry, dict):
            raise ValueError(f"Ledger entry {guid}: expected a JSON object")
        episodes[guid] = LedgerEntry(
            guid=entry["guid"],
            track_number=_require_strict_int(
                entry["track_number"], "track_number", guid
            ),
            title=entry["title"],
            pub_date=entry["pub_date"],
            filename=entry["filename"],
            size_bytes=_require_strict_int(
                entry["size_bytes"], "size_bytes", guid
            ),
            sha256=entry["sha256"],
            verified_at=entry["verified_at"],
        )

    return SyncLedger(
        slug=config.slug,
        album_title=payload.get("album_title", config.album_title),
        artist=payload.get("artist", config.artist),
        cover_mime=cover_mime,
        cover_filename=cover_filename,
        episodes=episodes,
    )


def save_ledger(ledger_path: Path, ledger: SyncLedger) -> bool:
    ordered_episodes = {
        guid: asdict(entry)
        for guid, entry in sorted(
            ledger.episodes.items(), key=lambda pair: pair[1].track_number
        )
    }
    payload = {
        "slug": ledger.slug,
        "album_title": ledger.album_title,
        "artist": ledger.artist,
        "cover_mime": ledger.cover_mime,
        "cover_filename": ledger.cover_filename,
        "episodes": ordered_episodes,
    }
    serialized = (
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n"
    ).encode("utf-8")
    return atomic_write_bytes(ledger_path, serialized)


def _is_safe_filename(name: str) -> bool:
    return bool(name) and name not in {".", ".."} and Path(name).name == name


def verify_ledger_integrity(ledger: SyncLedger) -> tuple[list[str], set[str]]:
    errors: list[str] = []
    invalid_guids: set[str] = set()
    seen_tracks: dict[int, str] = {}
    seen_filenames: dict[str, str] = {}

    for guid, entry in ledger.episodes.items():
        if entry.guid != guid:
            errors.append(
                f"Ledger entry {guid}: mismatched entry.guid {entry.guid!r}"
            )
            invalid_guids.add(guid)

        if entry.track_number < 1:
            errors.append(
                f"Ledger entry {guid}: invalid track_number {entry.track_number}"
            )
            invalid_guids.add(guid)
        elif entry.track_number in seen_tracks:
            other = seen_tracks[entry.track_number]
            errors.append(
                f"Ledger duplicate track_number {entry.track_number}: "
                f"{other} and {guid}"
            )
            invalid_guids.update({other, guid})
        else:
            seen_tracks[entry.track_number] = guid

        if not _is_safe_filename(entry.filename):
            errors.append(
                f"Ledger entry {guid}: unsafe filename {entry.filename!r}"
            )
            invalid_guids.add(guid)
        elif entry.filename in seen_filenames:
            other = seen_filenames[entry.filename]
            errors.append(
                f"Ledger duplicate filename {entry.filename!r}: {other} and {guid}"
            )
            invalid_guids.update({other, guid})
        else:
            seen_filenames[entry.filename] = guid

        if entry.size_bytes <= 0:
            errors.append(f"Ledger entry {guid}: non-positive size_bytes")
            invalid_guids.add(guid)
        if not SHA256_HEX_PATTERN.fullmatch(entry.sha256):
            errors.append(f"Ledger entry {guid}: invalid sha256 digest")
            invalid_guids.add(guid)

    return errors, invalid_guids


def find_existing_episode_file(
    album_dir: Path,
    episode: EpisodeRecord,
    ledger: SyncLedger,
) -> Path | None:
    expected_path = album_dir / episode.filename
    if expected_path.is_file():
        return expected_path

    recorded = ledger.episodes.get(episode.guid)
    if recorded is None or not _is_safe_filename(recorded.filename):
        return None
    if Path(recorded.filename).suffix != episode.extension:
        return None

    previous_path = album_dir / recorded.filename
    if previous_path.is_file():
        return previous_path

    return None
