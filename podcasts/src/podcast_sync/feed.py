from __future__ import annotations

import html
import re
import xml.etree.ElementTree as ET
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit

from podcast_sync.models import (
    MAX_FILENAME_STEM_BYTES,
    MAX_FILENAME_STEM_LENGTH,
    XML_NAMESPACES,
    EpisodeRecord,
    LedgerEntry,
    PodcastConfig,
)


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
