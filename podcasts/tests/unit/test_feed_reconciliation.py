from __future__ import annotations

import html
import unittest

from podcast_sync import (
    MAX_FILENAME_STEM_BYTES,
    LedgerEntry,
    PodcastConfig,
    SyncLedger,
    parse_feed_episodes,
    resolve_extension,
    sanitize_filename_component,
    verify_ledger_integrity,
)


EXAMPLE_CONFIG = PodcastConfig(
    slug="example-show",
    album_title="Example Show",
    artist="Example Host",
    feed_url="https://podcast.example.invalid/feed.xml",
)


def build_rss_xml(items: list[dict[str, str]]) -> bytes:
    item_xml = "\n".join(
        f"""
        <item>
          <title>{html.escape(entry['title'])}</title>
          <pubDate>{html.escape(entry['pubDate'])}</pubDate>
          <guid>{html.escape(entry['guid'])}</guid>
          <link>{html.escape(entry['link'])}</link>
          <description>{html.escape(entry['description'])}</description>
          <enclosure url="{html.escape(entry['url'], quote=True)}" type="{html.escape(entry['type'], quote=True)}" length="1024" />
        </item>
        """
        for entry in items
    )
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>Example Show</title>
    <itunes:image href="https://podcast.example.invalid/cover.jpg" />
    {item_xml}
  </channel>
</rss>
""".encode("utf-8")


def fake_ledger_entry(
    guid: str,
    track_number: int,
    title: str,
    *,
    filename: str | None = None,
    size_bytes: int = 4170,
    sha256: str = "0" * 64,
    entry_guid: str | None = None,
) -> LedgerEntry:
    return LedgerEntry(
        guid=entry_guid if entry_guid is not None else guid,
        track_number=track_number,
        title=title,
        pub_date="2025-01-01",
        filename=filename if filename is not None else f"{track_number:03d} - {title}.mp3",
        size_bytes=size_bytes,
        sha256=sha256,
        verified_at="2025-01-01T00:00:00+00:00",
    )


class FeedReconciliationTest(unittest.TestCase):
    def test_initial_chronological_assignment_uses_pubdate_and_reverse_feed_order(
        self,
    ) -> None:
        feed_xml = build_rss_xml(
            [
                {
                    "title": "Third Episode",
                    "pubDate": "Wed, 08 Jan 2025 10:00:00 GMT",
                    "guid": "00000000-0000-4000-8000-000000000003",
                    "link": "https://podcast.example.invalid/ep3",
                    "description": "Third",
                    "url": "https://podcast.example.invalid/ep3.mp3",
                    "type": "audio/mpeg",
                },
                {
                    "title": "Second Episode",
                    "pubDate": "Wed, 01 Jan 2025 10:00:00 GMT",
                    "guid": "00000000-0000-4000-8000-000000000002",
                    "link": "https://podcast.example.invalid/ep2",
                    "description": "Second",
                    "url": "https://podcast.example.invalid/ep2.mp3",
                    "type": "audio/mpeg",
                },
                {
                    "title": "First Episode",
                    "pubDate": "Wed, 01 Jan 2025 10:00:00 GMT",
                    "guid": "00000000-0000-4000-8000-000000000001",
                    "link": "https://podcast.example.invalid/ep1",
                    "description": "First",
                    "url": "https://podcast.example.invalid/ep1.mp3",
                    "type": "audio/mpeg",
                },
            ]
        )

        cover_url, episodes = parse_feed_episodes(feed_xml, EXAMPLE_CONFIG, {})

        self.assertEqual(cover_url, "https://podcast.example.invalid/cover.jpg")
        self.assertEqual(
            [(ep.track_number, ep.guid, ep.title) for ep in episodes],
            [
                (1, "00000000-0000-4000-8000-000000000001", "First Episode"),
                (2, "00000000-0000-4000-8000-000000000002", "Second Episode"),
                (3, "00000000-0000-4000-8000-000000000003", "Third Episode"),
            ],
        )

    def test_incremental_update_preserves_existing_tracks_and_appends_new(
        self,
    ) -> None:
        existing = {
            "00000000-0000-4000-8000-000000000001": fake_ledger_entry(
                "00000000-0000-4000-8000-000000000001", 1, "First Episode"
            ),
            "00000000-0000-4000-8000-000000000002": fake_ledger_entry(
                "00000000-0000-4000-8000-000000000002", 2, "Second Episode"
            ),
        }
        feed_xml = build_rss_xml(
            [
                {
                    "title": "Fourth Episode",
                    "pubDate": "Wed, 15 Jan 2025 10:00:00 GMT",
                    "guid": "00000000-0000-4000-8000-000000000004",
                    "link": "https://podcast.example.invalid/ep4",
                    "description": "Fourth",
                    "url": "https://podcast.example.invalid/ep4.mp3",
                    "type": "audio/mpeg",
                },
                {
                    "title": "Third Episode",
                    "pubDate": "Wed, 08 Jan 2025 10:00:00 GMT",
                    "guid": "00000000-0000-4000-8000-000000000003",
                    "link": "https://podcast.example.invalid/ep3",
                    "description": "Third",
                    "url": "https://podcast.example.invalid/ep3.mp3",
                    "type": "audio/mpeg",
                },
                {
                    "title": "Second Episode",
                    "pubDate": "Wed, 01 Jan 2025 10:00:00 GMT",
                    "guid": "00000000-0000-4000-8000-000000000002",
                    "link": "https://podcast.example.invalid/ep2",
                    "description": "Second",
                    "url": "https://podcast.example.invalid/ep2.mp3",
                    "type": "audio/mpeg",
                },
                {
                    "title": "First Episode",
                    "pubDate": "Wed, 01 Jan 2025 10:00:00 GMT",
                    "guid": "00000000-0000-4000-8000-000000000001",
                    "link": "https://podcast.example.invalid/ep1",
                    "description": "First",
                    "url": "https://podcast.example.invalid/ep1.mp3",
                    "type": "audio/mpeg",
                },
            ]
        )

        _, episodes = parse_feed_episodes(feed_xml, EXAMPLE_CONFIG, existing)

        self.assertEqual(
            [(ep.track_number, ep.guid) for ep in episodes],
            [
                (1, "00000000-0000-4000-8000-000000000001"),
                (2, "00000000-0000-4000-8000-000000000002"),
                (3, "00000000-0000-4000-8000-000000000003"),
                (4, "00000000-0000-4000-8000-000000000004"),
            ],
        )

    def test_truncated_upstream_feed_does_not_collide_with_ledger_tracks(
        self,
    ) -> None:
        existing = {
            "00000000-0000-4000-8000-000000000001": fake_ledger_entry(
                "00000000-0000-4000-8000-000000000001", 1, "First Episode"
            ),
            "00000000-0000-4000-8000-000000000002": fake_ledger_entry(
                "00000000-0000-4000-8000-000000000002", 2, "Second Episode"
            ),
            "00000000-0000-4000-8000-000000000003": fake_ledger_entry(
                "00000000-0000-4000-8000-000000000003", 3, "Third Episode"
            ),
        }
        feed_xml = build_rss_xml(
            [
                {
                    "title": "Fourth Episode",
                    "pubDate": "Wed, 15 Jan 2025 10:00:00 GMT",
                    "guid": "00000000-0000-4000-8000-000000000004",
                    "link": "https://podcast.example.invalid/ep4",
                    "description": "Fourth",
                    "url": "https://podcast.example.invalid/ep4.mp3",
                    "type": "audio/mpeg",
                },
                {
                    "title": "Third Episode",
                    "pubDate": "Wed, 08 Jan 2025 10:00:00 GMT",
                    "guid": "00000000-0000-4000-8000-000000000003",
                    "link": "https://podcast.example.invalid/ep3",
                    "description": "Third",
                    "url": "https://podcast.example.invalid/ep3.mp3",
                    "type": "audio/mpeg",
                },
                {
                    "title": "Second Episode",
                    "pubDate": "Wed, 01 Jan 2025 10:00:00 GMT",
                    "guid": "00000000-0000-4000-8000-000000000002",
                    "link": "https://podcast.example.invalid/ep2",
                    "description": "Second",
                    "url": "https://podcast.example.invalid/ep2.mp3",
                    "type": "audio/mpeg",
                },
            ]
        )

        _, episodes = parse_feed_episodes(feed_xml, EXAMPLE_CONFIG, existing)

        self.assertEqual(
            [(ep.track_number, ep.guid) for ep in episodes],
            [
                (2, "00000000-0000-4000-8000-000000000002"),
                (3, "00000000-0000-4000-8000-000000000003"),
                (4, "00000000-0000-4000-8000-000000000004"),
            ],
        )

    def test_cross_timezone_malformed_dates_and_duplicate_guids(self) -> None:
        # 10:00+09:00 is 01:00 UTC, which is earlier than 02:00+00:00.
        feed_xml = build_rss_xml(
            [
                {
                    "title": "Undated Episode",
                    "pubDate": "not-a-valid-date",
                    "guid": "00000000-0000-4000-8000-000000000003",
                    "link": "https://podcast.example.invalid/ep3",
                    "description": "Undated",
                    "url": "https://podcast.example.invalid/ep3.mp3",
                    "type": "audio/mpeg",
                },
                {
                    "title": "Later UTC",
                    "pubDate": "Wed, 01 Jan 2025 02:00:00 +0000",
                    "guid": "00000000-0000-4000-8000-000000000002",
                    "link": "https://podcast.example.invalid/ep2",
                    "description": "Second",
                    "url": "https://podcast.example.invalid/ep2.m4a",
                    "type": 'audio/mp4; codecs="mp4a.40.2"',
                },
                {
                    "title": "Earlier JST",
                    "pubDate": "Wed, 01 Jan 2025 10:00:00 +0900",
                    "guid": "00000000-0000-4000-8000-000000000001",
                    "link": "https://podcast.example.invalid/ep1",
                    "description": "First",
                    "url": "https://podcast.example.invalid/ep1.mp3",
                    "type": "audio/mpeg",
                },
                {
                    "title": "Duplicate Earlier JST",
                    "pubDate": "Wed, 01 Jan 2025 10:00:00 +0900",
                    "guid": "00000000-0000-4000-8000-000000000001",
                    "link": "https://podcast.example.invalid/ep1-dup",
                    "description": "Duplicate",
                    "url": "https://podcast.example.invalid/ep1-dup.mp3",
                    "type": "audio/mpeg",
                },
            ]
        )

        _, episodes = parse_feed_episodes(feed_xml, EXAMPLE_CONFIG, {})
        self.assertEqual(
            [(ep.track_number, ep.guid, ep.extension) for ep in episodes],
            [
                (1, "00000000-0000-4000-8000-000000000001", ".mp3"),
                (2, "00000000-0000-4000-8000-000000000002", ".m4a"),
                (3, "00000000-0000-4000-8000-000000000003", ".mp3"),
            ],
        )

    def test_sanitize_filename_enforces_utf8_byte_limit(self) -> None:
        long_multibyte_title = "あ" * 100
        sanitized = sanitize_filename_component(long_multibyte_title)
        self.assertLessEqual(len(sanitized.encode("utf-8")), MAX_FILENAME_STEM_BYTES)
        self.assertEqual(
            resolve_extension("", "https://podcast.example.invalid/ep.m4a#frag"),
            ".m4a",
        )

    def test_verify_ledger_integrity_detects_corrupt_entries(self) -> None:
        ledger = SyncLedger(
            slug=EXAMPLE_CONFIG.slug,
            album_title=EXAMPLE_CONFIG.album_title,
            artist=EXAMPLE_CONFIG.artist,
            cover_mime="image/jpeg",
            cover_filename="cover.jpg",
            episodes={
                "guid-1": fake_ledger_entry("guid-1", 1, "Ep1"),
                "guid-2": fake_ledger_entry(
                    "guid-2",
                    1,
                    "Ep2",
                    filename="../escape.mp3",
                    size_bytes=0,
                    sha256="not-hex",
                    entry_guid="wrong-guid",
                ),
            },
        )
        errors, invalid_guids = verify_ledger_integrity(ledger)
        self.assertIn("guid-1", invalid_guids)
        self.assertIn("guid-2", invalid_guids)
        self.assertTrue(any("duplicate track_number" in err for err in errors))
        self.assertTrue(any("unsafe filename" in err for err in errors))
        self.assertTrue(any("invalid sha256" in err for err in errors))
        self.assertTrue(any("mismatched entry.guid" in err for err in errors))


if __name__ == "__main__":
    unittest.main()
