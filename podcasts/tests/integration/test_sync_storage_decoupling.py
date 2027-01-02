from __future__ import annotations

import asyncio
import html
import json
import shutil
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from mutagen.id3 import PictureType
from mutagen.mp3 import MP3
from mutagen.mp4 import MP4

from podcast_sync import PodcastConfig, sync_podcast, verify_podcast


EXAMPLE_CONFIG = PodcastConfig(
    slug="example-show",
    album_title="Example Show",
    artist="Example Host",
    feed_url="https://podcast.example.invalid/feed.xml",
)

MINIMAL_MP3_BYTES = (b"\xff\xfb\x90\x64" + b"\x00" * 413) * 10
MINIMAL_JPEG_BYTES = b"\xff\xd8\xff\xd9"


def make_rss_xml(items: list[dict[str, str]]) -> bytes:
    item_xml = "\n".join(
        f"""
        <item>
          <title>{html.escape(entry['title'])}</title>
          <pubDate>{html.escape(entry['pubDate'])}</pubDate>
          <guid>{html.escape(entry['guid'])}</guid>
          <link>{html.escape(entry['link'])}</link>
          <description>{html.escape(entry['description'])}</description>
          <enclosure url="{html.escape(entry['url'], quote=True)}" type="{html.escape(entry['type'], quote=True)}" length="{html.escape(entry['length'], quote=True)}" />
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


class SyncStorageDecouplingTest(unittest.TestCase):
    m4a_fixture_bytes: bytes

    @classmethod
    def setUpClass(cls) -> None:
        if shutil.which("ffmpeg") is None:
            raise unittest.SkipTest("ffmpeg binary required for M4A integration test")
        with tempfile.TemporaryDirectory() as tmpdir:
            m4a_path = Path(tmpdir) / "fixture.m4a"
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-v",
                    "error",
                    "-f",
                    "lavfi",
                    "-i",
                    "anullsrc=r=44100:cl=mono",
                    "-t",
                    "0.05",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "64k",
                    str(m4a_path),
                ],
                check=True,
            )
            cls.m4a_fixture_bytes = m4a_path.read_bytes()

    def test_sync_remembers_moved_episodes_is_idempotent_and_detects_corruption(
        self,
    ) -> None:
        ep1 = {
            "title": "Alpha Episode",
            "pubDate": "Wed, 01 Jan 2025 10:00:00 GMT",
            "guid": "00000000-0000-4000-8000-000000000001",
            "link": "https://podcast.example.invalid/ep1",
            "description": "<p>First episode notes.</p>",
            "url": "https://podcast.example.invalid/media/ep1.mp3",
            "type": "audio/mpeg",
            "length": str(len(MINIMAL_MP3_BYTES)),
        }
        ep2 = {
            "title": "Beta Episode",
            "pubDate": "Wed, 08 Jan 2025 10:00:00 GMT",
            "guid": "00000000-0000-4000-8000-000000000002",
            "link": "https://podcast.example.invalid/ep2",
            "description": "<p>Second episode notes.</p>",
            "url": "https://podcast.example.invalid/media/ep2.m4a",
            "type": "audio/x-m4a",
            "length": str(len(self.m4a_fixture_bytes)),
        }
        ep3 = {
            "title": "Gamma Episode",
            "pubDate": "Wed, 15 Jan 2025 10:00:00 GMT",
            "guid": "00000000-0000-4000-8000-000000000003",
            "link": "https://podcast.example.invalid/ep3",
            "description": "<p>Third episode notes.</p>",
            "url": "https://podcast.example.invalid/media/ep3.mp3",
            "type": "audio/mpeg",
            "length": str(len(MINIMAL_MP3_BYTES)),
        }

        current_feed_xml = make_rss_xml([ep2, ep1])
        request_counts: dict[str, int] = {}

        def handler(request: httpx.Request) -> httpx.Response:
            url = str(request.url)
            request_counts[url] = request_counts.get(url, 0) + 1
            if url == EXAMPLE_CONFIG.feed_url:
                return httpx.Response(
                    200,
                    content=current_feed_xml,
                    headers={"content-type": "application/xml"},
                )
            if url == "https://podcast.example.invalid/cover.jpg":
                return httpx.Response(
                    200,
                    content=MINIMAL_JPEG_BYTES,
                    headers={"content-type": "image/jpeg"},
                )
            if url in {ep1["url"], ep3["url"]}:
                return httpx.Response(
                    200,
                    content=MINIMAL_MP3_BYTES,
                    headers={"content-type": "audio/mpeg"},
                )
            if url == ep2["url"]:
                return httpx.Response(
                    200,
                    content=self.m4a_fixture_bytes,
                    headers={"content-type": "audio/x-m4a"},
                )
            return httpx.Response(404)

        transport = httpx.MockTransport(handler)

        async def run_sync(output_dir: Path, state_dir: Path):
            async with httpx.AsyncClient(transport=transport) as client:
                return await sync_podcast(
                    client, EXAMPLE_CONFIG, output_dir, state_dir
                )

        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            output_dir = root / "library"
            state_dir = root / "state"
            archive_dir = root / "external_player_archive"

            # Phase 1: Initial sync downloads ep1 (MP3) and ep2 (M4A).
            summary_1 = asyncio.run(run_sync(output_dir, state_dir))
            self.assertEqual(summary_1.newly_downloaded, 2)
            self.assertEqual(summary_1.verified_on_disk, 2)
            self.assertEqual(summary_1.remembered_offsite, 0)
            self.assertEqual(summary_1.ledger_total, 2)
            self.assertEqual(summary_1.verification_errors, [])

            album_dir = output_dir / EXAMPLE_CONFIG.album_title
            ep1_path = album_dir / "001 - Alpha Episode.mp3"
            ep2_path = album_dir / "002 - Beta Episode.m4a"
            self.assertTrue(ep1_path.exists())
            self.assertTrue(ep2_path.exists())
            for created_path in (
                ep1_path,
                ep2_path,
                album_dir / "cover.jpg",
                state_dir / EXAMPLE_CONFIG.slug / "ledger.json",
                state_dir / EXAMPLE_CONFIG.slug / "feed.xml",
                state_dir / EXAMPLE_CONFIG.slug / "cover.jpg",
            ):
                self.assertEqual(
                    stat.S_IMODE(created_path.stat().st_mode),
                    0o644,
                    f"Expected 0o644 permissions on {created_path.name}",
                )

            # Verify full canonical MP3 tags.
            mp3_tags = MP3(ep1_path).tags
            assert mp3_tags is not None
            self.assertEqual(mp3_tags.version, (2, 4, 0))
            self.assertEqual(str(mp3_tags["TIT2"]), "Alpha Episode")
            self.assertEqual(str(mp3_tags["TPE1"]), EXAMPLE_CONFIG.artist)
            self.assertEqual(str(mp3_tags["TPE2"]), EXAMPLE_CONFIG.artist)
            self.assertEqual(str(mp3_tags["TALB"]), EXAMPLE_CONFIG.album_title)
            self.assertEqual(str(mp3_tags["TRCK"]), "1")
            self.assertEqual(str(mp3_tags["TPOS"]), "1/1")
            self.assertEqual(str(mp3_tags["TDRC"]), "2025-01-01")
            self.assertEqual(str(mp3_tags["TCON"]), "Podcast")
            self.assertEqual(str(mp3_tags["TLAN"]), "jpn")
            self.assertEqual(str(mp3_tags["COMM::jpn"]), "First episode notes.")
            self.assertEqual(str(mp3_tags["TXXX:PODCAST_GUID"]), ep1["guid"])
            self.assertEqual([f.url for f in mp3_tags.getall("WOAR")], [ep1["link"]])
            apics = mp3_tags.getall("APIC")
            self.assertEqual(len(apics), 1)
            self.assertEqual(apics[0].type, PictureType.COVER_FRONT)
            self.assertEqual(apics[0].data, MINIMAL_JPEG_BYTES)

            # Verify full canonical M4A tags.
            mp4_tags = MP4(ep2_path).tags
            assert mp4_tags is not None
            self.assertEqual(mp4_tags["\xa9nam"], ["Beta Episode"])
            self.assertEqual(mp4_tags["\xa9ART"], [EXAMPLE_CONFIG.artist])
            self.assertEqual(mp4_tags["aART"], [EXAMPLE_CONFIG.artist])
            self.assertEqual(mp4_tags["\xa9alb"], [EXAMPLE_CONFIG.album_title])
            self.assertEqual(mp4_tags["trkn"], [(2, 0)])
            self.assertEqual(mp4_tags["disk"], [(1, 1)])
            self.assertEqual(mp4_tags["\xa9day"], ["2025-01-08"])
            self.assertEqual(mp4_tags["\xa9gen"], ["Podcast"])
            self.assertIs(mp4_tags["pcst"], True)
            self.assertEqual(mp4_tags["\xa9cmt"], ["Second episode notes."])
            self.assertEqual(mp4_tags["ldes"], ["Second episode notes."])
            self.assertEqual(mp4_tags["----:com.apple.iTunes:LANGUAGE"], [b"jpn"])
            self.assertEqual(
                mp4_tags["----:com.apple.iTunes:PODCAST_GUID"],
                [ep2["guid"].encode("utf-8")],
            )
            self.assertEqual(
                mp4_tags["----:com.apple.iTunes:PODCAST_URL"],
                [ep2["link"].encode("utf-8")],
            )
            self.assertEqual(bytes(mp4_tags["covr"][0]), MINIMAL_JPEG_BYTES)

            # Phase 1b: Immediate re-sync is strictly idempotent (zero file mtime churn).
            show_state_dir = state_dir / EXAMPLE_CONFIG.slug
            ledger_path = show_state_dir / "ledger.json"
            feed_path = show_state_dir / "feed.xml"
            cover_state_path = show_state_dir / "cover.jpg"
            mtimes_before = {
                path: path.stat().st_mtime_ns
                for path in (ep1_path, ep2_path, ledger_path, feed_path, cover_state_path)
            }
            request_counts.clear()
            summary_noop = asyncio.run(run_sync(output_dir, state_dir))
            self.assertEqual(summary_noop.newly_downloaded, 0)
            self.assertEqual(summary_noop.verified_on_disk, 2)
            self.assertEqual(summary_noop.verification_errors, [])
            self.assertEqual(request_counts.get(ep1["url"], 0), 0)
            self.assertEqual(request_counts.get(ep2["url"], 0), 0)
            for path, old_mtime in mtimes_before.items():
                self.assertEqual(path.stat().st_mtime_ns, old_mtime)

            # Phase 2: Move entire album elsewhere, publish ep3, and re-sync.
            moved_album_dir = archive_dir / EXAMPLE_CONFIG.album_title
            shutil.move(str(album_dir), str(moved_album_dir))
            self.assertFalse(album_dir.exists())

            current_feed_xml = make_rss_xml([ep3, ep2, ep1])
            request_counts.clear()

            summary_2 = asyncio.run(run_sync(output_dir, state_dir))
            self.assertEqual(request_counts.get(ep1["url"], 0), 0)
            self.assertEqual(request_counts.get(ep2["url"], 0), 0)
            self.assertEqual(request_counts.get(ep3["url"], 0), 1)
            self.assertEqual(summary_2.newly_downloaded, 1)
            self.assertEqual(summary_2.verified_on_disk, 1)
            self.assertEqual(summary_2.remembered_offsite, 2)
            self.assertEqual(summary_2.ledger_total, 3)
            self.assertEqual(summary_2.verification_errors, [])

            ep3_path = album_dir / "003 - Gamma Episode.mp3"
            self.assertTrue(ep3_path.exists())
            self.assertFalse(ep1_path.exists())
            self.assertFalse(ep2_path.exists())
            ep3_tags = MP3(ep3_path).tags
            assert ep3_tags is not None
            self.assertEqual(str(ep3_tags["TRCK"]), "3")

            # Phase 3: Move ep3 away too; verify-only succeeds without creating album_dir.
            shutil.rmtree(album_dir)
            self.assertFalse(album_dir.exists())

            verify_offsite = verify_podcast(EXAMPLE_CONFIG, output_dir, state_dir)
            self.assertEqual(verify_offsite.remembered_offsite, 3)
            self.assertEqual(verify_offsite.verified_on_disk, 0)
            self.assertEqual(verify_offsite.verification_errors, [])
            self.assertFalse(album_dir.exists())

            # Phase 4a: Same-size payload bit-flip triggers sha256 mismatch.
            album_dir.mkdir(parents=True)
            tagged_ep1 = bytearray((moved_album_dir / ep1_path.name).read_bytes())
            tagged_ep1[-1] ^= 0xFF
            ep1_path.write_bytes(bytes(tagged_ep1))
            verify_bitflip = verify_podcast(EXAMPLE_CONFIG, output_dir, state_dir)
            self.assertEqual(verify_bitflip.verified_on_disk, 0)
            self.assertTrue(
                any("sha256 mismatch" in err for err in verify_bitflip.verification_errors)
            )

            # Phase 4b: Appended bytes trigger size mismatch in BOTH verify and sync (no re-blessing).
            ep1_path.write_bytes((moved_album_dir / ep1_path.name).read_bytes() + b"\x00")
            verify_resized = verify_podcast(EXAMPLE_CONFIG, output_dir, state_dir)
            self.assertTrue(
                any("size mismatch" in err for err in verify_resized.verification_errors)
            )
            sync_resized = asyncio.run(run_sync(output_dir, state_dir))
            self.assertTrue(
                any("size mismatch" in err for err in sync_resized.verification_errors)
            )

            # Phase 4c: 0-byte file for a ledgered episode is flagged, not treated as offsite.
            ep1_path.write_bytes(b"")
            verify_zero = verify_podcast(EXAMPLE_CONFIG, output_dir, state_dir)
            self.assertTrue(verify_zero.verification_errors)
            sync_zero = asyncio.run(run_sync(output_dir, state_dir))
            self.assertTrue(
                any("0-byte" in err for err in sync_zero.verification_errors)
            )

            # Phase 5: Missing ledger.json fails verify_podcast even when tagged files exist.
            ep1_path.unlink()
            ledger_backup = ledger_path.read_text(encoding="utf-8")
            ledger_path.unlink()
            verify_no_ledger = verify_podcast(EXAMPLE_CONFIG, output_dir, state_dir)
            self.assertTrue(
                any("Missing" in err for err in verify_no_ledger.verification_errors)
            )
            ledger_path.write_text(ledger_backup, encoding="utf-8")

            # Phase 6: Permanent 404 fails fast (1 attempt) without aborting other episodes.
            ep4_404 = {
                "title": "Missing Episode",
                "pubDate": "Wed, 22 Jan 2025 10:00:00 GMT",
                "guid": "00000000-0000-4000-8000-000000000004",
                "link": "https://podcast.example.invalid/ep4",
                "description": "Missing",
                "url": "https://podcast.example.invalid/media/does-not-exist.mp3",
                "type": "audio/mpeg",
                "length": "1024",
            }
            current_feed_xml = make_rss_xml([ep4_404, ep3, ep2, ep1])
            request_counts.clear()
            summary_404 = asyncio.run(run_sync(output_dir, state_dir))
            self.assertEqual(request_counts.get(ep4_404["url"], 0), 1)
            self.assertTrue(summary_404.verification_errors)
            self.assertEqual(summary_404.ledger_total, 3)

            # Verify ledger JSON stays valid and excludes failed 404 episode.
            ledger_data = json.loads(ledger_path.read_text(encoding="utf-8"))
            self.assertNotIn(ep4_404["guid"], ledger_data["episodes"])

    def test_verify_checks_ledger_only_episodes_dropped_from_feed(self) -> None:
        ep1 = {
            "title": "Archived Episode",
            "pubDate": "Wed, 01 Jan 2025 10:00:00 GMT",
            "guid": "00000000-0000-4000-8000-000000000101",
            "link": "https://podcast.example.invalid/archived",
            "description": "Will be dropped from upstream RSS.",
            "url": "https://podcast.example.invalid/media/archived.mp3",
            "type": "audio/mpeg",
            "length": str(len(MINIMAL_MP3_BYTES)),
        }
        ep2 = {
            "title": "Current Episode",
            "pubDate": "Wed, 08 Jan 2025 10:00:00 GMT",
            "guid": "00000000-0000-4000-8000-000000000102",
            "link": "https://podcast.example.invalid/current",
            "description": "Remains in RSS.",
            "url": "https://podcast.example.invalid/media/current.mp3",
            "type": "audio/mpeg",
            "length": str(len(MINIMAL_MP3_BYTES)),
        }
        current_feed_xml = make_rss_xml([ep2, ep1])

        def handler(request: httpx.Request) -> httpx.Response:
            url = str(request.url)
            if url == EXAMPLE_CONFIG.feed_url:
                return httpx.Response(200, content=current_feed_xml)
            if url == "https://podcast.example.invalid/cover.jpg":
                return httpx.Response(
                    200,
                    content=MINIMAL_JPEG_BYTES,
                    headers={"content-type": "image/jpeg"},
                )
            if url in {ep1["url"], ep2["url"]}:
                return httpx.Response(
                    200,
                    content=MINIMAL_MP3_BYTES,
                    headers={"content-type": "audio/mpeg"},
                )
            return httpx.Response(404)

        transport = httpx.MockTransport(handler)

        async def run_sync(output_dir: Path, state_dir: Path):
            async with httpx.AsyncClient(transport=transport) as client:
                return await sync_podcast(
                    client, EXAMPLE_CONFIG, output_dir, state_dir
                )

        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            output_dir = root / "library"
            state_dir = root / "state"

            asyncio.run(run_sync(output_dir, state_dir))
            # Upstream RSS drops ep1; re-sync updates cached feed.xml and counts
            # the dropped-from-feed episode consistently with verify_podcast.
            current_feed_xml = make_rss_xml([ep2])
            sync_summary = asyncio.run(run_sync(output_dir, state_dir))
            self.assertEqual(sync_summary.feed_episodes, 1)
            self.assertEqual(sync_summary.verified_on_disk, 2)
            self.assertEqual(sync_summary.remembered_offsite, 0)
            self.assertEqual(sync_summary.ledger_total, 2)
            self.assertEqual(sync_summary.verification_errors, [])

            album_dir = output_dir / EXAMPLE_CONFIG.album_title
            ep1_path = album_dir / "001 - Archived Episode.mp3"
            self.assertTrue(ep1_path.is_file())

            # Intact ledger-only file on disk is verified.
            ok_summary = verify_podcast(EXAMPLE_CONFIG, output_dir, state_dir)
            self.assertEqual(ok_summary.feed_episodes, 1)
            self.assertEqual(ok_summary.verified_on_disk, 2)
            self.assertEqual(ok_summary.remembered_offsite, 0)
            self.assertEqual(ok_summary.ledger_total, 2)
            self.assertEqual(ok_summary.verification_errors, [])

            # Bit-flip on ledger-only file is caught by verify_podcast.
            corrupted = bytearray(ep1_path.read_bytes())
            corrupted[-1] ^= 0xFF
            ep1_path.write_bytes(bytes(corrupted))
            corrupt_summary = verify_podcast(EXAMPLE_CONFIG, output_dir, state_dir)
            self.assertEqual(corrupt_summary.verified_on_disk, 1)
            self.assertTrue(
                any("sha256 mismatch" in err for err in corrupt_summary.verification_errors)
            )

            # Truncated/resized ledger-only file is caught by sync_podcast too.
            ep1_path.write_bytes(b"")
            sync_zero = asyncio.run(run_sync(output_dir, state_dir))
            self.assertEqual(sync_zero.verified_on_disk, 1)
            self.assertTrue(
                any("0-byte" in err for err in sync_zero.verification_errors)
            )

            # Removing ledger-only file counts it as remembered_offsite in both modes.
            ep1_path.unlink()
            sync_offsite = asyncio.run(run_sync(output_dir, state_dir))
            self.assertEqual(sync_offsite.verified_on_disk, 1)
            self.assertEqual(sync_offsite.remembered_offsite, 1)
            self.assertEqual(sync_offsite.verification_errors, [])

            offsite_summary = verify_podcast(EXAMPLE_CONFIG, output_dir, state_dir)
            self.assertEqual(offsite_summary.verified_on_disk, 1)
            self.assertEqual(offsite_summary.remembered_offsite, 1)
            self.assertEqual(offsite_summary.verification_errors, [])

    def test_ingress_validation_rejects_bad_audio_cover_and_empty_feed(
        self,
    ) -> None:
        ep1 = {
            "title": "Valid Episode",
            "pubDate": "Wed, 01 Jan 2025 10:00:00 GMT",
            "guid": "00000000-0000-4000-8000-000000000201",
            "link": "https://podcast.example.invalid/ep201",
            "description": "Notes",
            "url": "https://podcast.example.invalid/media/ep201.mp3",
            "type": "audio/mpeg",
            "length": str(len(MINIMAL_MP3_BYTES)),
        }
        current_feed_xml = make_rss_xml([ep1])
        current_cover_bytes = MINIMAL_JPEG_BYTES
        current_audio_bytes = b"<html>temporary error page</html>"

        def handler(request: httpx.Request) -> httpx.Response:
            url = str(request.url)
            if url == EXAMPLE_CONFIG.feed_url:
                return httpx.Response(200, content=current_feed_xml)
            if url == "https://podcast.example.invalid/cover.jpg":
                return httpx.Response(
                    200,
                    content=current_cover_bytes,
                    headers={"content-type": "image/jpeg"},
                )
            if url == ep1["url"]:
                return httpx.Response(
                    200,
                    content=current_audio_bytes,
                    headers={"content-type": "audio/mpeg"},
                )
            return httpx.Response(404)

        transport = httpx.MockTransport(handler)

        async def run_sync(output_dir: Path, state_dir: Path):
            async with httpx.AsyncClient(transport=transport) as client:
                return await sync_podcast(
                    client, EXAMPLE_CONFIG, output_dir, state_dir
                )

        with (
            tempfile.TemporaryDirectory() as tmpdir,
            patch("podcast_sync.sync.RETRY_BACKOFF_BASE_SECONDS", 0.0),
        ):
            root = Path(tmpdir)
            output_dir = root / "library"
            state_dir = root / "state"
            album_dir = output_dir / EXAMPLE_CONFIG.album_title
            ep1_path = album_dir / "001 - Valid Episode.mp3"

            # Non-audio HTTP 200 payload is rejected before committing and does not wedge.
            bad_audio = asyncio.run(run_sync(output_dir, state_dir))
            self.assertTrue(bad_audio.verification_errors)
            self.assertFalse(ep1_path.exists())
            self.assertEqual(bad_audio.ledger_total, 0)

            # Pre-placed non-audio .mp3 is rejected without mutating its bytes on disk.
            garbage_bytes = b"not-an-mp3-payload"
            album_dir.mkdir(parents=True, exist_ok=True)
            ep1_path.write_bytes(garbage_bytes)
            preplaced_bad = asyncio.run(run_sync(output_dir, state_dir))
            self.assertTrue(preplaced_bad.verification_errors)
            self.assertEqual(ep1_path.read_bytes(), garbage_bytes)
            ep1_path.unlink()

            # Serving valid audio on the next sync succeeds cleanly.
            current_audio_bytes = MINIMAL_MP3_BYTES
            recovered = asyncio.run(run_sync(output_dir, state_dir))
            self.assertEqual(recovered.verification_errors, [])
            self.assertEqual(recovered.verified_on_disk, 1)
            self.assertTrue(ep1_path.is_file())

            # Non-PNG/JPEG cover bytes are rejected before overwriting cached state.
            cached_feed_before = (
                state_dir / EXAMPLE_CONFIG.slug / "feed.xml"
            ).read_bytes()
            current_cover_bytes = b"RIFF\x00\x00\x00\x00WEBP"
            with self.assertRaisesRegex(ValueError, "Unsupported cover artwork"):
                asyncio.run(run_sync(output_dir, state_dir))
            current_cover_bytes = MINIMAL_JPEG_BYTES

            # Empty RSS feed is rejected and preserves last-good cached feed.xml.
            current_feed_xml = make_rss_xml([])
            with self.assertRaisesRegex(ValueError, "contains no episodes"):
                asyncio.run(run_sync(output_dir, state_dir))
            self.assertEqual(
                (state_dir / EXAMPLE_CONFIG.slug / "feed.xml").read_bytes(),
                cached_feed_before,
            )
            verified_after_empty = verify_podcast(
                EXAMPLE_CONFIG, output_dir, state_dir
            )
            self.assertEqual(verified_after_empty.verification_errors, [])
            self.assertEqual(verified_after_empty.verified_on_disk, 1)

    def test_sync_refuses_to_rebless_corrupted_file_on_metadata_edit_and_verify_checks_cover(
        self,
    ) -> None:
        ep1 = {
            "title": "Original Title",
            "pubDate": "Wed, 01 Jan 2025 10:00:00 GMT",
            "guid": "00000000-0000-4000-8000-000000000301",
            "link": "https://podcast.example.invalid/ep301",
            "description": "Initial description",
            "url": "https://podcast.example.invalid/media/ep301.mp3",
            "type": "audio/mpeg",
            "length": str(len(MINIMAL_MP3_BYTES)),
        }
        current_feed_xml = make_rss_xml([ep1])

        def handler(request: httpx.Request) -> httpx.Response:
            url = str(request.url)
            if url == EXAMPLE_CONFIG.feed_url:
                return httpx.Response(200, content=current_feed_xml)
            if url == "https://podcast.example.invalid/cover.jpg":
                return httpx.Response(
                    200,
                    content=MINIMAL_JPEG_BYTES,
                    headers={"content-type": "image/jpeg"},
                )
            if url == ep1["url"]:
                return httpx.Response(
                    200,
                    content=MINIMAL_MP3_BYTES,
                    headers={"content-type": "audio/mpeg"},
                )
            return httpx.Response(404)

        transport = httpx.MockTransport(handler)

        async def run_sync(output_dir: Path, state_dir: Path):
            async with httpx.AsyncClient(transport=transport) as client:
                return await sync_podcast(
                    client, EXAMPLE_CONFIG, output_dir, state_dir
                )

        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            output_dir = root / "library"
            state_dir = root / "state"
            album_dir = output_dir / EXAMPLE_CONFIG.album_title
            ledger_path = state_dir / EXAMPLE_CONFIG.slug / "ledger.json"
            cover_path = state_dir / EXAMPLE_CONFIG.slug / "cover.jpg"

            asyncio.run(run_sync(output_dir, state_dir))
            orig_path = album_dir / "001 - Original Title.mp3"
            orig_bytes = orig_path.read_bytes()
            orig_ledger = json.loads(ledger_path.read_text(encoding="utf-8"))
            orig_sha = orig_ledger["episodes"][ep1["guid"]]["sha256"]

            # Corrupt 1 audio byte AND edit RSS title + description: must NOT re-bless or rename.
            corrupted = bytearray(orig_bytes)
            corrupted[-1] ^= 0xFF
            orig_path.write_bytes(bytes(corrupted))
            ep1_edited = {
                **ep1,
                "title": "Renamed Title",
                "description": "Updated description",
            }
            current_feed_xml = make_rss_xml([ep1_edited])

            corrupt_sync = asyncio.run(run_sync(output_dir, state_dir))
            self.assertTrue(
                any("sha256 mismatch" in err for err in corrupt_sync.verification_errors)
            )
            self.assertTrue(orig_path.is_file())
            self.assertFalse((album_dir / "001 - Renamed Title.mp3").exists())
            after_ledger = json.loads(ledger_path.read_text(encoding="utf-8"))
            self.assertEqual(
                after_ledger["episodes"][ep1["guid"]]["sha256"], orig_sha
            )

            # Positive control: restore intact file; title + description edit renames & re-tags cleanly.
            orig_path.write_bytes(orig_bytes)
            clean_sync = asyncio.run(run_sync(output_dir, state_dir))
            self.assertEqual(clean_sync.verification_errors, [])
            self.assertEqual(clean_sync.verified_on_disk, 1)
            self.assertTrue((album_dir / "001 - Renamed Title.mp3").is_file())
            self.assertFalse(orig_path.exists())

            # Corrupted or missing cached cover is flagged by verify_podcast().
            cover_path.write_bytes(b"not-a-jpeg")
            bad_cover = verify_podcast(EXAMPLE_CONFIG, output_dir, state_dir)
            self.assertTrue(
                any("Cached cover" in err for err in bad_cover.verification_errors)
            )
            cover_path.unlink()
            missing_cover = verify_podcast(EXAMPLE_CONFIG, output_dir, state_dir)
            self.assertTrue(
                any("Missing cached cover" in err for err in missing_cover.verification_errors)
            )


if __name__ == "__main__":
    unittest.main()
