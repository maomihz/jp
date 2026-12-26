from __future__ import annotations

import re
import tomllib
from collections.abc import Sequence
from pathlib import Path
from typing import Final
from urllib.parse import urlsplit

from podcast_sync.models import PodcastConfig

SLUG_PATTERN: Final[re.Pattern[str]] = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
LANGUAGE_CODE_PATTERN: Final[re.Pattern[str]] = re.compile(r"^[a-z]{3}$")
REQUIRED_SHOW_KEYS: Final[frozenset[str]] = frozenset(
    {"slug", "album_title", "artist", "feed_url"}
)
ALLOWED_SHOW_KEYS: Final[frozenset[str]] = REQUIRED_SHOW_KEYS | frozenset(
    {"language", "genre"}
)


def _require_non_empty_str(entry: dict[str, object], key: str, label: str) -> str:
    value = entry.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{label}: {key!r} must be a non-empty string")
    return value.strip()


def _is_safe_path_component(value: str) -> bool:
    return (
        bool(value)
        and value not in {".", ".."}
        and "\x00" not in value
        and "/" not in value
        and "\\" not in value
        and Path(value).name == value
    )


def _validate_http_url(url: str, label: str) -> str:
    parsed = urlsplit(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError(f"{label}: invalid feed_url {url!r}")
    return url


def load_catalog(catalog_path: Path) -> tuple[PodcastConfig, ...]:
    if not catalog_path.is_file():
        raise ValueError(f"Catalog file not found: {catalog_path}")

    try:
        raw = tomllib.loads(catalog_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, tomllib.TOMLDecodeError) as exc:
        raise ValueError(f"Failed to parse catalog {catalog_path}: {exc}") from exc

    unknown_top = set(raw.keys()) - {"shows"}
    if unknown_top:
        raise ValueError(
            f"Unknown top-level catalog key(s): {', '.join(sorted(unknown_top))}"
        )

    raw_shows = raw.get("shows")
    if not isinstance(raw_shows, list) or not raw_shows:
        raise ValueError("Catalog must define a non-empty [[shows]] list")

    configs: list[PodcastConfig] = []
    seen_slugs: set[str] = set()
    seen_albums: set[str] = set()

    for index, entry in enumerate(raw_shows, start=1):
        label = f"shows[{index}]"
        if not isinstance(entry, dict):
            raise ValueError(f"{label}: entry must be a table")

        unknown_keys = set(entry.keys()) - ALLOWED_SHOW_KEYS
        if unknown_keys:
            raise ValueError(
                f"{label}: unknown key(s): {', '.join(sorted(unknown_keys))}"
            )

        slug = _require_non_empty_str(entry, "slug", label)
        if not SLUG_PATTERN.fullmatch(slug):
            raise ValueError(f"{label}: invalid slug {slug!r}")
        if slug in seen_slugs:
            raise ValueError(f"{label}: duplicate slug {slug!r}")
        seen_slugs.add(slug)

        album_title = _require_non_empty_str(entry, "album_title", label)
        if not _is_safe_path_component(album_title):
            raise ValueError(f"{label}: unsafe album_title {album_title!r}")
        if album_title in seen_albums:
            raise ValueError(f"{label}: duplicate album_title {album_title!r}")
        seen_albums.add(album_title)

        artist = _require_non_empty_str(entry, "artist", label)
        feed_url = _validate_http_url(
            _require_non_empty_str(entry, "feed_url", label), label
        )

        language = (
            _require_non_empty_str(entry, "language", label)
            if "language" in entry
            else "jpn"
        )
        if not LANGUAGE_CODE_PATTERN.fullmatch(language):
            raise ValueError(
                f"{label}: language {language!r} must be a 3-letter ISO 639-2 code"
            )

        genre = (
            _require_non_empty_str(entry, "genre", label)
            if "genre" in entry
            else "Podcast"
        )

        configs.append(
            PodcastConfig(
                slug=slug,
                album_title=album_title,
                artist=artist,
                feed_url=feed_url,
                language=language,
                genre=genre,
            )
        )

    return tuple(configs)


def select_shows(
    catalog: Sequence[PodcastConfig],
    slugs: Sequence[str] | None,
) -> tuple[PodcastConfig, ...]:
    if not slugs:
        return tuple(catalog)

    by_slug = {config.slug: config for config in catalog}
    unknown = list(dict.fromkeys(slug for slug in slugs if slug not in by_slug))
    if unknown:
        valid = ", ".join(by_slug)
        raise ValueError(
            f"Unknown show slug(s): {', '.join(unknown)} (valid: {valid})"
        )

    return tuple(dict.fromkeys(by_slug[slug] for slug in slugs))
