from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Final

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
DEFAULT_FILE_MODE: Final[int] = 0o644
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
    PodcastConfig(
        slug="yuyu-nihongo-podcast",
        album_title="YUYUの日本語Podcast",
        artist="YUYU",
        feed_url="https://anchor.fm/s/cda85d4/podcast/rss",
    ),
    PodcastConfig(
        slug="4989-american-life",
        album_title="4989 American Life",
        artist="Utaco",
        feed_url="https://feed.podbean.com/americanlife4989/feed.xml",
    ),
    PodcastConfig(
        slug="japanese-with-teppei-and-noriko",
        album_title="Japanese with Teppei and Noriko",
        artist="Teppei & Noriko",
        feed_url="https://teppeinorikojapanese.com/feed/podcast/",
    ),
)
