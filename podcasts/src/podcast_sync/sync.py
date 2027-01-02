from __future__ import annotations

import asyncio
import json
import os
import xml.etree.ElementTree as ET
from collections.abc import Sequence
from datetime import datetime, timezone
from pathlib import Path

import httpx
from mutagen import MutagenError

from podcast_sync.feed import parse_feed_episodes
from podcast_sync.media import (
    embed_episode_metadata,
    validate_audio_container,
    verify_single_episode_file,
)
from podcast_sync.models import (
    DOWNLOAD_TIMEOUT_SECONDS,
    JPEG_MAGIC_BYTES,
    MAX_CONCURRENT_DOWNLOADS,
    MAX_DOWNLOAD_RETRIES,
    PNG_MAGIC_BYTES,
    RETRY_BACKOFF_BASE_SECONDS,
    RETRYABLE_HTTP_STATUS_CODES,
    EpisodeRecord,
    LedgerEntry,
    PodcastConfig,
    SyncLedger,
    SyncSummary,
)
from podcast_sync.storage import (
    atomic_file,
    atomic_write_bytes,
    compute_file_sha256,
    find_existing_episode_file,
    load_ledger,
    save_ledger,
    verify_ledger_integrity,
)


def _is_retryable_http_error(exc: Exception) -> bool:
    if isinstance(exc, (httpx.TransportError, httpx.TimeoutException)):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        status = exc.response.status_code
        return status in RETRYABLE_HTTP_STATUS_CODES or status >= 500
    return False


async def fetch_bytes_with_retry(
    client: httpx.AsyncClient, url: str
) -> tuple[bytes, str]:
    last_error: Exception | None = None
    for attempt in range(MAX_DOWNLOAD_RETRIES):
        try:
            response = await client.get(url, timeout=DOWNLOAD_TIMEOUT_SECONDS)
            response.raise_for_status()
            content_type = response.headers.get("content-type", "")
            return response.content, content_type
        except httpx.HTTPError as exc:
            last_error = exc
            if (
                not _is_retryable_http_error(exc)
                or attempt + 1 >= MAX_DOWNLOAD_RETRIES
            ):
                break
            await asyncio.sleep(RETRY_BACKOFF_BASE_SECONDS * (2**attempt))
    raise RuntimeError(f"Failed to fetch {url}: {last_error}")


async def download_episode(
    client: httpx.AsyncClient,
    semaphore: asyncio.Semaphore,
    episode: EpisodeRecord,
    target_path: Path,
) -> bool:
    if target_path.is_file() and target_path.stat().st_size > 0:
        return False

    target_path.parent.mkdir(parents=True, exist_ok=True)
    last_error: Exception | None = None

    for attempt in range(MAX_DOWNLOAD_RETRIES):
        try:
            async with semaphore:
                async with client.stream(
                    "GET",
                    episode.enclosure_url,
                    timeout=DOWNLOAD_TIMEOUT_SECONDS,
                ) as response:
                    response.raise_for_status()
                    content_length_raw = response.headers.get("content-length")
                    has_content_encoding = bool(
                        response.headers.get("content-encoding")
                    )
                    bytes_written = 0
                    with atomic_file(target_path, suffix=".part") as part_path:
                        with part_path.open("wb") as handle:
                            async for chunk in response.aiter_bytes(
                                chunk_size=65536
                            ):
                                handle.write(chunk)
                                bytes_written += len(chunk)

                        if bytes_written == 0:
                            raise ValueError("Received empty audio stream")
                        if (
                            content_length_raw
                            and not has_content_encoding
                            and content_length_raw.isdigit()
                            and bytes_written != int(content_length_raw)
                        ):
                            raise ValueError(
                                f"Truncated audio stream: got {bytes_written} "
                                f"of {content_length_raw} bytes"
                            )
                        validate_audio_container(part_path, episode.extension)
            return True
        except (httpx.HTTPError, ValueError, MutagenError) as exc:
            last_error = exc
            retryable = isinstance(
                exc, (ValueError, MutagenError)
            ) or _is_retryable_http_error(exc)
            if not retryable or attempt + 1 >= MAX_DOWNLOAD_RETRIES:
                break
            await asyncio.sleep(RETRY_BACKOFF_BASE_SECONDS * (2**attempt))

    raise RuntimeError(
        f"Failed to download track {episode.track_number} ({episode.title}): "
        f"{last_error}"
    )


def _detect_cover_format(cover_bytes: bytes) -> tuple[str, str]:
    if cover_bytes.startswith(PNG_MAGIC_BYTES):
        return "image/png", "cover.png"
    if cover_bytes.startswith(JPEG_MAGIC_BYTES):
        return "image/jpeg", "cover.jpg"
    raise ValueError("Unsupported cover artwork format (expected PNG or JPEG)")


async def _fetch_and_cache_channel_assets(
    client: httpx.AsyncClient,
    config: PodcastConfig,
    show_state_dir: Path,
    ledger: SyncLedger,
) -> tuple[list[EpisodeRecord], bytes, str, str, bool]:
    feed_xml, _ = await fetch_bytes_with_retry(client, config.feed_url)
    cover_url, episodes = parse_feed_episodes(
        feed_xml, config, ledger.episodes
    )
    if not episodes:
        raise ValueError(f"RSS feed contains no episodes for {config.slug}")
    if not cover_url:
        raise ValueError(f"Missing channel cover artwork for {config.slug}")

    cover_bytes, _ = await fetch_bytes_with_retry(client, cover_url)
    if not cover_bytes:
        raise ValueError(f"Empty channel cover artwork for {config.slug}")

    cover_mime, cover_filename = _detect_cover_format(cover_bytes)

    # Persist validated feed and artwork only after parsing succeeds.
    atomic_write_bytes(show_state_dir / "feed.xml", feed_xml)
    old_cover_filename = ledger.cover_filename
    atomic_write_bytes(show_state_dir / cover_filename, cover_bytes)
    if (
        old_cover_filename in {"cover.jpg", "cover.png"}
        and old_cover_filename != cover_filename
    ):
        (show_state_dir / old_cover_filename).unlink(missing_ok=True)

    cover_changed = (
        ledger.cover_mime != cover_mime
        or ledger.cover_filename != cover_filename
    )
    ledger.cover_mime = cover_mime
    ledger.cover_filename = cover_filename
    return episodes, cover_bytes, cover_mime, cover_filename, cover_changed


async def sync_podcast(
    client: httpx.AsyncClient,
    config: PodcastConfig,
    output_dir: Path,
    state_dir: Path,
) -> SyncSummary:
    show_state_dir = state_dir / config.slug
    ledger_path = show_state_dir / "ledger.json"
    ledger = load_ledger(ledger_path, config)

    pre_errors, _ = verify_ledger_integrity(ledger)
    if pre_errors:
        return SyncSummary(
            album=config.album_title,
            artist=config.artist,
            feed_episodes=0,
            newly_downloaded=0,
            verified_on_disk=0,
            remembered_offsite=0,
            ledger_total=len(ledger.episodes),
            verification_errors=pre_errors,
        )

    old_cover_filename = ledger.cover_filename
    (
        episodes,
        cover_bytes,
        cover_mime,
        cover_filename,
        cover_changed,
    ) = await _fetch_and_cache_channel_assets(
        client, config, show_state_dir, ledger
    )

    album_dir = output_dir / config.album_title
    on_disk_episodes: list[tuple[EpisodeRecord, Path]] = []
    offsite_episodes: list[EpisodeRecord] = []
    missing_episodes: list[EpisodeRecord] = []

    for ep in episodes:
        existing_path = find_existing_episode_file(album_dir, ep, ledger)
        if existing_path is not None:
            if (
                existing_path.stat().st_size == 0
                and ep.guid not in ledger.episodes
            ):
                missing_episodes.append(ep)
            else:
                on_disk_episodes.append((ep, existing_path))
        elif ep.guid in ledger.episodes:
            offsite_episodes.append(ep)
        else:
            missing_episodes.append(ep)

    if missing_episodes or on_disk_episodes:
        album_dir.mkdir(parents=True, exist_ok=True)
        atomic_write_bytes(album_dir / cover_filename, cover_bytes)
        if (
            old_cover_filename in {"cover.jpg", "cover.png"}
            and old_cover_filename != cover_filename
        ):
            (album_dir / old_cover_filename).unlink(missing_ok=True)

    verification_errors: list[str] = []
    downloaded_count = 0
    if missing_episodes:
        semaphore = asyncio.Semaphore(MAX_CONCURRENT_DOWNLOADS)
        download_tasks = [
            download_episode(client, semaphore, ep, album_dir / ep.filename)
            for ep in missing_episodes
        ]
        results = await asyncio.gather(*download_tasks, return_exceptions=True)
        for ep, result in zip(missing_episodes, results, strict=True):
            if isinstance(result, BaseException):
                verification_errors.append(str(result))
                continue
            if result:
                downloaded_count += 1
            on_disk_episodes.append((ep, album_dir / ep.filename))

    verified_on_disk = 0
    ledger_dirty = cover_changed or not ledger_path.is_file()

    try:
        for ep, file_path in sorted(
            on_disk_episodes, key=lambda pair: pair[0].track_number
        ):
            expected_path = album_dir / ep.filename
            existing_entry = ledger.episodes.get(ep.guid)
            current_size = file_path.stat().st_size
            if existing_entry is not None and current_size == 0:
                verification_errors.append(
                    f"{file_path.name}: corrupted 0-byte file "
                    f"(expected {existing_entry.size_bytes} bytes)"
                )
                continue

            failed_fields = verify_single_episode_file(file_path, config, ep)
            if (
                existing_entry is not None
                and not failed_fields
                and file_path == expected_path
                and existing_entry.filename == ep.filename
            ):
                if existing_entry.size_bytes != current_size:
                    verification_errors.append(
                        f"{file_path.name}: size mismatch "
                        f"({current_size} != {existing_entry.size_bytes})"
                    )
                    continue
                verified_on_disk += 1
                continue

            if existing_entry is not None:
                integrity_error = _verify_file_against_ledger(
                    file_path, existing_entry
                )
                if integrity_error is not None:
                    verification_errors.append(integrity_error)
                    continue

            if file_path != expected_path:
                os.replace(file_path, expected_path)
                file_path = expected_path

            if failed_fields:
                try:
                    embed_episode_metadata(
                        file_path, config, ep, cover_bytes, cover_mime
                    )
                except (MutagenError, OSError) as exc:
                    verification_errors.append(
                        f"{file_path.name}: failed to embed metadata ({exc})"
                    )
                    continue
                failed_fields = verify_single_episode_file(file_path, config, ep)
                if failed_fields:
                    verification_errors.append(
                        f"{file_path.name}: failed fields "
                        f"{', '.join(failed_fields)}"
                    )
                    continue
                current_size = file_path.stat().st_size

            ledger.episodes[ep.guid] = LedgerEntry(
                guid=ep.guid,
                track_number=ep.track_number,
                title=ep.title,
                pub_date=ep.pub_date,
                filename=ep.filename,
                size_bytes=current_size,
                sha256=compute_file_sha256(file_path),
                verified_at=datetime.now(timezone.utc).isoformat(),
            )
            ledger_dirty = True
            verified_on_disk += 1
    finally:
        if ledger_dirty:
            save_ledger(ledger_path, ledger)

    feed_guids = {ep.guid for ep in episodes}
    remembered_offsite = len(offsite_episodes)
    for guid, recorded in sorted(
        ledger.episodes.items(), key=lambda pair: pair[1].track_number
    ):
        if guid in feed_guids:
            continue
        file_path = album_dir / recorded.filename
        if not file_path.is_file():
            remembered_offsite += 1
            continue
        current_size = file_path.stat().st_size
        if current_size == 0:
            verification_errors.append(
                f"{file_path.name}: corrupted 0-byte file "
                f"(expected {recorded.size_bytes} bytes)"
            )
            continue
        if current_size != recorded.size_bytes:
            verification_errors.append(
                f"{file_path.name}: size mismatch "
                f"({current_size} != {recorded.size_bytes})"
            )
            continue
        verified_on_disk += 1

    post_errors, _ = verify_ledger_integrity(ledger)
    verification_errors.extend(post_errors)
    return SyncSummary(
        album=config.album_title,
        artist=config.artist,
        feed_episodes=len(episodes),
        newly_downloaded=downloaded_count,
        verified_on_disk=verified_on_disk,
        remembered_offsite=remembered_offsite,
        ledger_total=len(ledger.episodes),
        verification_errors=verification_errors,
    )


def _verify_file_against_ledger(
    file_path: Path, recorded: LedgerEntry
) -> str | None:
    actual_size = file_path.stat().st_size
    if actual_size != recorded.size_bytes:
        return (
            f"{file_path.name}: size mismatch "
            f"({actual_size} != {recorded.size_bytes})"
        )
    if compute_file_sha256(file_path) != recorded.sha256:
        return f"{file_path.name}: sha256 mismatch"
    return None


def verify_podcast(
    config: PodcastConfig, output_dir: Path, state_dir: Path
) -> SyncSummary:
    show_state_dir = state_dir / config.slug
    feed_path = show_state_dir / "feed.xml"
    ledger_path = show_state_dir / "ledger.json"

    missing_state_errors: list[str] = []
    if not feed_path.is_file():
        missing_state_errors.append(f"Missing {feed_path}")
    if not ledger_path.is_file():
        missing_state_errors.append(f"Missing {ledger_path}")
    if missing_state_errors:
        return SyncSummary(
            album=config.album_title,
            artist=config.artist,
            feed_episodes=0,
            newly_downloaded=0,
            verified_on_disk=0,
            remembered_offsite=0,
            ledger_total=0,
            verification_errors=missing_state_errors,
        )

    try:
        ledger = load_ledger(ledger_path, config)
        verification_errors, invalid_guids = verify_ledger_integrity(ledger)
        _, episodes = parse_feed_episodes(
            feed_path.read_bytes(), config, ledger.episodes
        )
    except (
        json.JSONDecodeError,
        KeyError,
        ValueError,
        TypeError,
        AttributeError,
        ET.ParseError,
        OSError,
    ) as exc:
        return SyncSummary(
            album=config.album_title,
            artist=config.artist,
            feed_episodes=0,
            newly_downloaded=0,
            verified_on_disk=0,
            remembered_offsite=0,
            ledger_total=0,
            verification_errors=[f"Failed to read cached state: {exc}"],
        )

    album_dir = output_dir / config.album_title
    verified_on_disk = 0
    remembered_offsite = 0
    feed_guids: set[str] = set()

    if ledger.cover_filename or ledger.cover_mime or ledger.episodes:
        valid_covers = {("image/png", "cover.png"), ("image/jpeg", "cover.jpg")}
        if (ledger.cover_mime, ledger.cover_filename) not in valid_covers:
            verification_errors.append(
                f"Invalid cached cover metadata: {ledger.cover_filename!r} "
                f"({ledger.cover_mime!r})"
            )
        else:
            cover_path = show_state_dir / ledger.cover_filename
            if not cover_path.is_file():
                verification_errors.append(f"Missing cached cover {cover_path}")
            else:
                try:
                    detected_mime, _ = _detect_cover_format(cover_path.read_bytes())
                    if detected_mime != ledger.cover_mime:
                        verification_errors.append(
                            f"Cached cover {cover_path.name}: format mismatch "
                            f"({detected_mime} != {ledger.cover_mime})"
                        )
                except (ValueError, OSError) as exc:
                    verification_errors.append(
                        f"Cached cover {cover_path.name}: {exc}"
                    )

    for ep in episodes:
        feed_guids.add(ep.guid)
        if ep.guid in invalid_guids:
            continue
        file_path = find_existing_episode_file(album_dir, ep, ledger)
        if file_path is not None:
            failed_fields = verify_single_episode_file(file_path, config, ep)
            if failed_fields:
                verification_errors.append(
                    f"{file_path.name}: failed fields {', '.join(failed_fields)}"
                )
                continue

            recorded = ledger.episodes.get(ep.guid)
            if recorded is None:
                verification_errors.append(
                    f"{file_path.name}: missing from ledger"
                )
                continue
            if file_path.name != ep.filename or recorded.filename != ep.filename:
                verification_errors.append(
                    f"{file_path.name}: filename drift "
                    f"(expected {ep.filename}, ledger {recorded.filename})"
                )
                continue

            integrity_error = _verify_file_against_ledger(file_path, recorded)
            if integrity_error is not None:
                verification_errors.append(integrity_error)
                continue

            verified_on_disk += 1
        elif ep.guid in ledger.episodes and ep.guid not in invalid_guids:
            remembered_offsite += 1
        elif ep.guid not in invalid_guids:
            verification_errors.append(
                f"Unsynced episode missing from disk and ledger: {ep.filename}"
            )

    for guid, recorded in sorted(
        ledger.episodes.items(), key=lambda pair: pair[1].track_number
    ):
        if guid in feed_guids or guid in invalid_guids:
            continue
        file_path = album_dir / recorded.filename
        if not file_path.is_file():
            remembered_offsite += 1
            continue
        integrity_error = _verify_file_against_ledger(file_path, recorded)
        if integrity_error is not None:
            verification_errors.append(integrity_error)
            continue
        verified_on_disk += 1

    return SyncSummary(
        album=config.album_title,
        artist=config.artist,
        feed_episodes=len(episodes),
        newly_downloaded=0,
        verified_on_disk=verified_on_disk,
        remembered_offsite=remembered_offsite,
        ledger_total=len(ledger.episodes),
        verification_errors=verification_errors,
    )


async def run_all(
    output_dir: Path,
    state_dir: Path,
    verify_only: bool,
    catalog: Sequence[PodcastConfig],
) -> list[SyncSummary]:
    summaries: list[SyncSummary] = []
    if verify_only:
        for config in catalog:
            summaries.append(verify_podcast(config, output_dir, state_dir))
        return summaries

    async with httpx.AsyncClient(
        follow_redirects=True,
        headers={"User-Agent": "PodcastArchiver/1.0"},
    ) as client:
        for config in catalog:
            try:
                summaries.append(
                    await sync_podcast(client, config, output_dir, state_dir)
                )
            except Exception as exc:
                summaries.append(
                    SyncSummary(
                        album=config.album_title,
                        artist=config.artist,
                        feed_episodes=0,
                        newly_downloaded=0,
                        verified_on_disk=0,
                        remembered_offsite=0,
                        ledger_total=0,
                        verification_errors=[str(exc)],
                    )
                )
    return summaries
