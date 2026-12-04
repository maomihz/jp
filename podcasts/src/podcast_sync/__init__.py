from __future__ import annotations

import argparse
import asyncio
import hashlib
import html
import json
import os
import re
import shutil
import tempfile
import xml.etree.ElementTree as ET
from collections.abc import Mapping, Sequence
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Final
from urllib.parse import urlsplit

import httpx
from mutagen import MutagenError
from mutagen.id3 import (
    APIC,
    COMM,
    ID3,
    PictureType,
    TALB,
    TCON,
    TDRC,
    TIT2,
    TLAN,
    TPE1,
    TPE2,
    TPOS,
    TRCK,
    TXXX,
    WOAR,
    Encoding,
)
from mutagen.mp3 import MP3
from mutagen.mp4 import MP4, MP4Cover


XML_NAMESPACES: Final[dict[str, str]] = {
    "itunes": "http://www.itunes.com/dtds/podcast-1.0.dtd",
}

MAX_CONCURRENT_DOWNLOADS: Final[int] = 8
MAX_DOWNLOAD_RETRIES: Final[int] = 4
RETRY_BACKOFF_BASE_SECONDS: Final[float] = 1.5
DOWNLOAD_TIMEOUT_SECONDS: Final[float] = 120.0
MAX_FILENAME_STEM_LENGTH: Final[int] = 110
MAX_FILENAME_STEM_BYTES: Final[int] = 200
PNG_MAGIC_BYTES: Final[bytes] = b"\x89PNG\r\n\x1a\n"
RETRYABLE_HTTP_STATUS_CODES: Final[frozenset[int]] = frozenset({408, 429})
SHA256_HEX_PATTERN: Final[re.Pattern[str]] = re.compile(r"^[0-9a-f]{64}$")


@dataclass(frozen=True)
class PodcastConfig:
    slug: str
    album_title: str
    artist: str
    feed_url: str
    language: str = "jpn"
    genre: str = "Podcast"


@dataclass(frozen=True)
class EpisodeRecord:
    track_number: int
    title: str
    pub_date: str
    description: str
    guid: str
    link: str
    enclosure_url: str
    extension: str
    filename: str


@dataclass(frozen=True)
class LedgerEntry:
    guid: str
    track_number: int
    title: str
    pub_date: str
    filename: str
    size_bytes: int
    sha256: str
    verified_at: str


@dataclass
class SyncLedger:
    slug: str
    album_title: str
    artist: str
    cover_mime: str
    cover_filename: str
    episodes: dict[str, LedgerEntry]


@dataclass(frozen=True)
class SyncSummary:
    album: str
    artist: str
    feed_episodes: int
    newly_downloaded: int
    verified_on_disk: int
    remembered_offsite: int
    ledger_total: int
    verification_errors: list[str]


@dataclass(frozen=True)
class _ParsedFeedItem:
    feed_index: int
    pub_timestamp: float | None
    pub_date: str
    title: str
    description: str
    guid: str
    link: str
    enclosure_url: str
    extension: str

    def to_episode_record(self, track_number: int) -> EpisodeRecord:
        safe_title = sanitize_filename_component(self.title)
        return EpisodeRecord(
            track_number=track_number,
            title=self.title,
            pub_date=self.pub_date,
            description=self.description,
            guid=self.guid,
            link=self.link,
            enclosure_url=self.enclosure_url,
            extension=self.extension,
            filename=f"{track_number:03d} - {safe_title}{self.extension}",
        )


PODCAST_CATALOG: Final[tuple[PodcastConfig, ...]] = (
    PodcastConfig(
        slug="everyday-japanese-podcast",
        album_title="Everyday Japanese Podcast",
        artist="Sayuri Saying",
        feed_url="https://anchor.fm/s/25d02b0c/podcast/rss",
    ),
    PodcastConfig(
        slug="seika-japanese-podcast",
        album_title="SeikaのJapanese Podcast",
        artist="Seika",
        feed_url="https://anchor.fm/s/c1e6cc08/podcast/rss",
    ),
)


def atomic_write_bytes(path: Path, data: bytes) -> bool:
    if path.is_file() and path.read_bytes() == data:
        return False

    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            dir=path.parent,
            prefix=f".{path.name}.",
            suffix=".tmp",
            delete=False,
        ) as handle:
            tmp_path = Path(handle.name)
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_path, path)
        return True
    except BaseException:
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise


def strip_html_to_plain_text(raw_html: str) -> str:
    without_tags = re.sub(r"<br\s*/?>", "\n", raw_html, flags=re.IGNORECASE)
    without_tags = re.sub(r"</p\s*>", "\n\n", without_tags, flags=re.IGNORECASE)
    without_tags = re.sub(r"<[^>]+>", "", without_tags)
    unescaped = html.unescape(without_tags)
    normalized_newlines = unescaped.replace("\r\n", "\n").replace("\r", "\n")
    collapsed = re.sub(r"\n{3,}", "\n\n", normalized_newlines)
    return collapsed.strip()


def sanitize_filename_component(raw_title: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", raw_title)
    cleaned = re.sub(r"\s+", " ", cleaned).strip().rstrip(".")
    if len(cleaned) > MAX_FILENAME_STEM_LENGTH:
        cleaned = cleaned[:MAX_FILENAME_STEM_LENGTH].rstrip(" ._-")
    encoded = cleaned.encode("utf-8")
    if len(encoded) > MAX_FILENAME_STEM_BYTES:
        trimmed_chars: list[str] = []
        byte_count = 0
        for ch in cleaned:
            ch_bytes = len(ch.encode("utf-8"))
            if byte_count + ch_bytes > MAX_FILENAME_STEM_BYTES:
                break
            trimmed_chars.append(ch)
            byte_count += ch_bytes
        cleaned = "".join(trimmed_chars).rstrip(" ._-")
    return cleaned or "episode"


def resolve_extension(mime_type: str, enclosure_url: str) -> str:
    normalized_mime = mime_type.split(";", 1)[0].lower().strip()
    if normalized_mime in {"audio/mpeg", "audio/mp3"}:
        return ".mp3"
    if normalized_mime in {"audio/x-m4a", "audio/mp4", "audio/aac"}:
        return ".m4a"
    lower_path = urlsplit(enclosure_url).path.lower()
    if lower_path.endswith(".mp3"):
        return ".mp3"
    if lower_path.endswith(".m4a"):
        return ".m4a"
    raise ValueError(f"Unsupported audio type {mime_type!r} for {enclosure_url}")


def compute_file_sha256(file_path: Path) -> str:
    with file_path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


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
    raw_episodes = payload.get("episodes", {})
    episodes = {
        guid: LedgerEntry(
            guid=entry["guid"],
            track_number=int(entry["track_number"]),
            title=entry["title"],
            pub_date=entry["pub_date"],
            filename=entry["filename"],
            size_bytes=int(entry["size_bytes"]),
            sha256=entry["sha256"],
            verified_at=entry["verified_at"],
        )
        for guid, entry in raw_episodes.items()
    }
    return SyncLedger(
        slug=payload.get("slug", config.slug),
        album_title=payload.get("album_title", config.album_title),
        artist=payload.get("artist", config.artist),
        cover_mime=payload.get("cover_mime", ""),
        cover_filename=payload.get("cover_filename", ""),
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

        if (
            not entry.filename
            or entry.filename in {".", ".."}
            or Path(entry.filename).name != entry.filename
        ):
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


def _parse_pub_date(pub_raw: str) -> tuple[float | None, str]:
    if not pub_raw:
        return None, "1970-01-01"
    try:
        pub_dt = parsedate_to_datetime(pub_raw)
    except (ValueError, TypeError):
        return None, "1970-01-01"
    if pub_dt.tzinfo is None:
        pub_dt_utc = pub_dt.replace(tzinfo=timezone.utc)
    else:
        pub_dt_utc = pub_dt.astimezone(timezone.utc)
    return pub_dt_utc.timestamp(), pub_dt_utc.date().isoformat()


def _parse_rss_item(item: ET.Element, feed_index: int) -> _ParsedFeedItem | None:
    enclosure = item.find("enclosure")
    if enclosure is None:
        return None
    enc_url = (enclosure.attrib.get("url") or "").strip()
    if not enc_url:
        return None
    enc_type = (enclosure.attrib.get("type") or "").strip()
    extension = resolve_extension(enc_type, enc_url)

    title = (item.findtext("title") or "").strip() or f"Episode {feed_index + 1}"
    pub_raw = (item.findtext("pubDate") or "").strip()
    pub_timestamp, pub_iso = _parse_pub_date(pub_raw)
    raw_desc = item.findtext("description") or ""
    description = strip_html_to_plain_text(raw_desc)
    guid = (item.findtext("guid") or "").strip() or enc_url
    link = (item.findtext("link") or "").strip()
    return _ParsedFeedItem(
        feed_index=feed_index,
        pub_timestamp=pub_timestamp,
        pub_date=pub_iso,
        title=title,
        description=description,
        guid=guid,
        link=link,
        enclosure_url=enc_url,
        extension=extension,
    )


def parse_feed_episodes(
    feed_xml: bytes,
    config: PodcastConfig,
    existing_episodes: Mapping[str, LedgerEntry] | None = None,
) -> tuple[str | None, list[EpisodeRecord]]:
    root = ET.fromstring(feed_xml)
    channel = root.find("channel")
    if channel is None:
        raise ValueError(f"Missing <channel> in RSS feed for {config.slug}")

    itunes_img = channel.find("itunes:image", XML_NAMESPACES)
    cover_url = (
        (itunes_img.attrib.get("href") or "").strip()
        if itunes_img is not None
        else ""
    )
    if not cover_url:
        cover_url = (channel.findtext("image/url") or "").strip()

    known_map = existing_episodes or {}
    seen_guids: set[str] = set()
    known_records: list[EpisodeRecord] = []
    unknown_items: list[_ParsedFeedItem] = []

    for feed_index, item in enumerate(channel.findall("item")):
        parsed = _parse_rss_item(item, feed_index)
        if parsed is None or parsed.guid in seen_guids:
            continue
        seen_guids.add(parsed.guid)

        if parsed.guid in known_map:
            known_records.append(
                parsed.to_episode_record(known_map[parsed.guid].track_number)
            )
            continue

        unknown_items.append(parsed)

    unknown_items.sort(
        key=lambda entry: (
            entry.pub_timestamp is None,
            entry.pub_timestamp if entry.pub_timestamp is not None else 0.0,
            -entry.feed_index,
        )
    )
    next_track_number = (
        max((entry.track_number for entry in known_map.values()), default=0) + 1
    )
    unknown_records = [
        entry.to_episode_record(next_track_number + offset)
        for offset, entry in enumerate(unknown_items)
    ]

    all_episodes = sorted(
        [*known_records, *unknown_records],
        key=lambda episode: episode.track_number,
    )
    return cover_url or None, all_episodes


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
        part_path: Path | None = None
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
                    with tempfile.NamedTemporaryFile(
                        mode="wb",
                        dir=target_path.parent,
                        prefix=f".{target_path.name}.",
                        suffix=".part",
                        delete=False,
                    ) as handle:
                        part_path = Path(handle.name)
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
                            f"Truncated audio stream: got {bytes_written} of "
                            f"{content_length_raw} bytes"
                        )

            os.replace(part_path, target_path)
            part_path = None
            return True
        except (httpx.HTTPError, ValueError) as exc:
            last_error = exc
            if part_path is not None and part_path.exists():
                part_path.unlink(missing_ok=True)
            retryable = isinstance(exc, ValueError) or _is_retryable_http_error(
                exc
            )
            if not retryable or attempt + 1 >= MAX_DOWNLOAD_RETRIES:
                break
            await asyncio.sleep(RETRY_BACKOFF_BASE_SECONDS * (2**attempt))
        except BaseException:
            if part_path is not None and part_path.exists():
                part_path.unlink(missing_ok=True)
            raise

    raise RuntimeError(
        f"Failed to download track {episode.track_number} ({episode.title}): "
        f"{last_error}"
    )


def embed_mp3_metadata(
    file_path: Path,
    config: PodcastConfig,
    episode: EpisodeRecord,
    cover_bytes: bytes,
    cover_mime: str,
) -> None:
    tags = ID3()
    tags.add(TIT2(encoding=Encoding.UTF8, text=episode.title))
    tags.add(TPE1(encoding=Encoding.UTF8, text=config.artist))
    tags.add(TPE2(encoding=Encoding.UTF8, text=config.artist))
    tags.add(TALB(encoding=Encoding.UTF8, text=config.album_title))
    tags.add(TRCK(encoding=Encoding.UTF8, text=str(episode.track_number)))
    tags.add(TPOS(encoding=Encoding.UTF8, text="1/1"))
    tags.add(TDRC(encoding=Encoding.UTF8, text=episode.pub_date))
    tags.add(TCON(encoding=Encoding.UTF8, text=config.genre))
    tags.add(TLAN(encoding=Encoding.UTF8, text=config.language))
    if episode.description:
        tags.add(
            COMM(
                encoding=Encoding.UTF8,
                lang=config.language,
                desc="",
                text=episode.description,
            )
        )
    tags.add(
        APIC(
            encoding=Encoding.UTF8,
            mime=cover_mime,
            type=PictureType.COVER_FRONT,
            desc="Cover",
            data=cover_bytes,
        )
    )
    tags.add(TXXX(encoding=Encoding.UTF8, desc="PODCAST_GUID", text=episode.guid))
    if episode.link.isascii() and episode.link:
        tags.add(WOAR(url=episode.link))
    tags.save(file_path, v1=0, v2_version=4)


def embed_m4a_metadata(
    file_path: Path,
    config: PodcastConfig,
    episode: EpisodeRecord,
    cover_bytes: bytes,
    cover_mime: str,
) -> None:
    audio = MP4(file_path)
    audio.clear()
    audio["\xa9nam"] = [episode.title]
    audio["\xa9ART"] = [config.artist]
    audio["aART"] = [config.artist]
    audio["\xa9alb"] = [config.album_title]
    audio["trkn"] = [(episode.track_number, 0)]
    audio["disk"] = [(1, 1)]
    audio["\xa9day"] = [episode.pub_date]
    audio["\xa9gen"] = [config.genre]
    audio["pcst"] = True
    if episode.description:
        audio["\xa9cmt"] = [episode.description]
        audio["ldes"] = [episode.description]
    image_format = (
        MP4Cover.FORMAT_PNG
        if cover_mime == "image/png"
        else MP4Cover.FORMAT_JPEG
    )
    audio["covr"] = [MP4Cover(cover_bytes, imageformat=image_format)]
    audio["----:com.apple.iTunes:LANGUAGE"] = [config.language.encode("utf-8")]
    audio["----:com.apple.iTunes:PODCAST_GUID"] = [episode.guid.encode("utf-8")]
    if episode.link:
        audio["----:com.apple.iTunes:PODCAST_URL"] = [episode.link.encode("utf-8")]
    audio.save()


def embed_episode_metadata(
    file_path: Path,
    config: PodcastConfig,
    episode: EpisodeRecord,
    cover_bytes: bytes,
    cover_mime: str,
) -> None:
    if episode.extension not in {".mp3", ".m4a"}:
        raise ValueError(f"Unsupported extension: {episode.extension}")

    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            dir=file_path.parent,
            prefix=f".{file_path.name}.",
            suffix=f"{episode.extension}.tmp",
            delete=False,
        ) as handle:
            tmp_path = Path(handle.name)
        shutil.copy2(file_path, tmp_path)

        if episode.extension == ".mp3":
            embed_mp3_metadata(tmp_path, config, episode, cover_bytes, cover_mime)
        else:
            embed_m4a_metadata(tmp_path, config, episode, cover_bytes, cover_mime)

        os.replace(tmp_path, file_path)
        tmp_path = None
    finally:
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink(missing_ok=True)


def verify_single_episode_file(
    file_path: Path, config: PodcastConfig, episode: EpisodeRecord
) -> list[str]:
    try:
        if episode.extension == ".mp3":
            audio = MP3(file_path)
            tags = audio.tags
            if tags is None:
                return ["missing ID3 tags"]
            apics = tags.getall("APIC")
            cover_ok = (
                len(apics) == 1
                and apics[0].type == PictureType.COVER_FRONT
                and apics[0].mime in {"image/jpeg", "image/png"}
                and len(apics[0].data) > 0
            )
            comm_frame = tags.get(f"COMM::{config.language}")
            description_ok = (
                (str(comm_frame) == episode.description)
                if episode.description
                else (len(tags.getall("COMM")) == 0)
            )
            woar_urls = [frame.url for frame in tags.getall("WOAR")]
            url_ok = (
                (woar_urls == [episode.link])
                if (episode.link and episode.link.isascii())
                else (len(woar_urls) == 0)
            )
            checks = {
                "id3_version": tags.version == (2, 4, 0),
                "title": str(tags.get("TIT2", "")) == episode.title,
                "artist": str(tags.get("TPE1", "")) == config.artist,
                "album_artist": str(tags.get("TPE2", "")) == config.artist,
                "album": str(tags.get("TALB", "")) == config.album_title,
                "track": str(tags.get("TRCK", "")) == str(episode.track_number),
                "disc": str(tags.get("TPOS", "")) == "1/1",
                "date": str(tags.get("TDRC", "")) == episode.pub_date,
                "genre": str(tags.get("TCON", "")) == config.genre,
                "language": str(tags.get("TLAN", "")) == config.language,
                "description": description_ok,
                "cover": cover_ok,
                "guid": str(tags.get("TXXX:PODCAST_GUID", "")) == episode.guid,
                "url": url_ok,
            }
        elif episode.extension == ".m4a":
            audio_mp4 = MP4(file_path)
            tags_mp4 = audio_mp4.tags or {}
            covers = tags_mp4.get("covr", [])
            cover_ok = len(covers) == 1 and len(covers[0]) > 0
            description_ok = (
                (
                    tags_mp4.get("\xa9cmt") == [episode.description]
                    and tags_mp4.get("ldes") == [episode.description]
                )
                if episode.description
                else ("\xa9cmt" not in tags_mp4 and "ldes" not in tags_mp4)
            )
            url_ok = (
                (
                    tags_mp4.get("----:com.apple.iTunes:PODCAST_URL")
                    == [episode.link.encode("utf-8")]
                )
                if episode.link
                else ("----:com.apple.iTunes:PODCAST_URL" not in tags_mp4)
            )
            checks = {
                "title": tags_mp4.get("\xa9nam") == [episode.title],
                "artist": tags_mp4.get("\xa9ART") == [config.artist],
                "album_artist": tags_mp4.get("aART") == [config.artist],
                "album": tags_mp4.get("\xa9alb") == [config.album_title],
                "track": tags_mp4.get("trkn") == [(episode.track_number, 0)],
                "disc": tags_mp4.get("disk") == [(1, 1)],
                "date": tags_mp4.get("\xa9day") == [episode.pub_date],
                "genre": tags_mp4.get("\xa9gen") == [config.genre],
                "podcast": tags_mp4.get("pcst") is True,
                "description": description_ok,
                "cover": cover_ok,
                "language": tags_mp4.get("----:com.apple.iTunes:LANGUAGE")
                == [config.language.encode("utf-8")],
                "guid": tags_mp4.get("----:com.apple.iTunes:PODCAST_GUID")
                == [episode.guid.encode("utf-8")],
                "url": url_ok,
            }
        else:
            return [f"unsupported extension ({episode.extension})"]
    except MutagenError as exc:
        return [f"unreadable container ({exc})"]

    return [field for field, ok in checks.items() if not ok]


def find_existing_episode_file(
    album_dir: Path,
    episode: EpisodeRecord,
    ledger: SyncLedger,
) -> Path | None:
    expected_path = album_dir / episode.filename
    if expected_path.is_file():
        return expected_path

    recorded = ledger.episodes.get(episode.guid)
    if recorded is None or not recorded.filename:
        return None
    if Path(recorded.filename).suffix != episode.extension:
        return None

    previous_path = album_dir / recorded.filename
    if previous_path.is_file():
        return previous_path

    return None


def _detect_cover_format(cover_bytes: bytes, content_type: str) -> tuple[str, str]:
    is_png = cover_bytes.startswith(PNG_MAGIC_BYTES) or (
        "png" in content_type.lower()
    )
    if is_png:
        return "image/png", "cover.png"
    return "image/jpeg", "cover.jpg"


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
    if not cover_url:
        raise ValueError(f"Missing channel cover artwork for {config.slug}")

    cover_bytes, cover_ct = await fetch_bytes_with_retry(client, cover_url)
    if not cover_bytes:
        raise ValueError(f"Empty channel cover artwork for {config.slug}")

    cover_mime, cover_filename = _detect_cover_format(cover_bytes, cover_ct)

    # Persist validated feed and artwork only after parsing succeeds.
    atomic_write_bytes(show_state_dir / "feed.xml", feed_xml)
    old_cover_filename = ledger.cover_filename
    atomic_write_bytes(show_state_dir / cover_filename, cover_bytes)
    if old_cover_filename and old_cover_filename != cover_filename:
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
        if old_cover_filename and old_cover_filename != cover_filename:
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
            if file_path != expected_path:
                os.replace(file_path, expected_path)
                file_path = expected_path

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

    post_errors, _ = verify_ledger_integrity(ledger)
    verification_errors.extend(post_errors)
    return SyncSummary(
        album=config.album_title,
        artist=config.artist,
        feed_episodes=len(episodes),
        newly_downloaded=downloaded_count,
        verified_on_disk=verified_on_disk,
        remembered_offsite=len(offsite_episodes),
        ledger_total=len(ledger.episodes),
        verification_errors=verification_errors,
    )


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
    except (json.JSONDecodeError, KeyError, ValueError, ET.ParseError, OSError) as exc:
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

    for ep in episodes:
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

            actual_size = file_path.stat().st_size
            actual_sha = compute_file_sha256(file_path)
            if actual_size != recorded.size_bytes:
                verification_errors.append(
                    f"{file_path.name}: size mismatch "
                    f"({actual_size} != {recorded.size_bytes})"
                )
                continue
            if actual_sha != recorded.sha256:
                verification_errors.append(
                    f"{file_path.name}: sha256 mismatch"
                )
                continue

            verified_on_disk += 1
        elif ep.guid in ledger.episodes and ep.guid not in invalid_guids:
            remembered_offsite += 1
        elif ep.guid not in invalid_guids:
            verification_errors.append(
                f"Unsynced episode missing from disk and ledger: {ep.filename}"
            )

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
    catalog: tuple[PodcastConfig, ...] = PODCAST_CATALOG,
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


def resolve_default_output_dir() -> Path:
    cwd = Path.cwd()
    nested_podcasts = cwd / "podcasts"
    if (nested_podcasts / "pyproject.toml").is_file():
        return nested_podcasts
    return cwd


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Download, tag, and verify podcast albums."
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Root directory containing podcast album folders.",
    )
    parser.add_argument(
        "--state-dir",
        type=Path,
        default=None,
        help="Root directory for decoupled sync ledgers, feeds, and cover cache.",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Skip downloads and verify embedded metadata against cached state.",
    )
    args = parser.parse_args(argv)
    output_dir = (
        args.output_dir
        if args.output_dir is not None
        else resolve_default_output_dir()
    )
    state_dir = (
        args.state_dir
        if args.state_dir is not None
        else output_dir / "state"
    )
    summaries = asyncio.run(run_all(output_dir, state_dir, args.verify_only))
    print(
        json.dumps(
            [asdict(summary) for summary in summaries],
            indent=2,
            ensure_ascii=False,
        )
    )
    has_errors = any(summary.verification_errors for summary in summaries)
    return 1 if has_errors else 0
