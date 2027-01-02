from __future__ import annotations

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from podcast_sync import (
    PodcastConfig,
    atomic_file,
    load_catalog,
    load_ledger,
    main,
    select_shows,
)

SAMPLE_CATALOG_TOML = """
[[shows]]
slug = "show-alpha"
album_title = "Show Alpha"
artist = "Host Alpha"
feed_url = "https://podcast.example.invalid/alpha.xml"

[[shows]]
slug = "show-beta"
album_title = "Show Beta"
artist = "Host Beta"
feed_url = "https://podcast.example.invalid/beta.xml"
language = "eng"
genre = "Education"
"""


class CliAndStorageTest(unittest.TestCase):
    def test_load_catalog_parses_valid_toml_and_applies_defaults(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            catalog_path = Path(tmpdir) / "catalog.toml"
            catalog_path.write_text(SAMPLE_CATALOG_TOML, encoding="utf-8")

            catalog = load_catalog(catalog_path)
            self.assertEqual(len(catalog), 2)
            self.assertEqual(catalog[0].slug, "show-alpha")
            self.assertEqual(catalog[0].language, "jpn")
            self.assertEqual(catalog[0].genre, "Podcast")
            self.assertEqual(catalog[1].slug, "show-beta")
            self.assertEqual(catalog[1].language, "eng")
            self.assertEqual(catalog[1].genre, "Education")

    def test_load_catalog_rejects_invalid_entries(self) -> None:
        invalid_cases = [
            ("empty shows", "shows = []\n"),
            ("unknown top key", "extra = 1\n" + SAMPLE_CATALOG_TOML),
            (
                "unknown show key",
                '[[shows]]\nslug = "a"\nalbum_title = "A"\nartist = "H"\n'
                'feed_url = "https://example.invalid/a.xml"\nurl = "typo"\n',
            ),
            (
                "invalid slug",
                '[[shows]]\nslug = "Bad_Slug"\nalbum_title = "A"\nartist = "H"\n'
                'feed_url = "https://example.invalid/a.xml"\n',
            ),
            (
                "duplicate slug",
                '[[shows]]\nslug = "dup"\nalbum_title = "A"\nartist = "H"\n'
                'feed_url = "https://example.invalid/a.xml"\n'
                '[[shows]]\nslug = "dup"\nalbum_title = "B"\nartist = "H"\n'
                'feed_url = "https://example.invalid/b.xml"\n',
            ),
            (
                "unsafe album title",
                '[[shows]]\nslug = "a"\nalbum_title = "../escape"\nartist = "H"\n'
                'feed_url = "https://example.invalid/a.xml"\n',
            ),
            (
                "duplicate album title",
                '[[shows]]\nslug = "a"\nalbum_title = "Same"\nartist = "H"\n'
                'feed_url = "https://example.invalid/a.xml"\n'
                '[[shows]]\nslug = "b"\nalbum_title = "Same"\nartist = "H"\n'
                'feed_url = "https://example.invalid/b.xml"\n',
            ),
            (
                "non-http feed url",
                '[[shows]]\nslug = "a"\nalbum_title = "A"\nartist = "H"\n'
                'feed_url = "ftp://example.invalid/a.xml"\n',
            ),
            (
                "invalid language code",
                '[[shows]]\nslug = "a"\nalbum_title = "A"\nartist = "H"\n'
                'feed_url = "https://example.invalid/a.xml"\nlanguage = "japanese"\n',
            ),
        ]
        with tempfile.TemporaryDirectory() as tmpdir:
            for case_name, content in invalid_cases:
                with self.subTest(case=case_name):
                    path = Path(tmpdir) / "bad.toml"
                    path.write_text(content, encoding="utf-8")
                    with self.assertRaises(ValueError):
                        load_catalog(path)

    def test_select_shows_filters_deduplicates_and_rejects_unknown(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            catalog_path = Path(tmpdir) / "catalog.toml"
            catalog_path.write_text(SAMPLE_CATALOG_TOML, encoding="utf-8")
            catalog = load_catalog(catalog_path)

            self.assertEqual(select_shows(catalog, None), catalog)
            selected = select_shows(catalog, ["show-beta", "show-beta", "show-alpha"])
            self.assertEqual([c.slug for c in selected], ["show-beta", "show-alpha"])
            with self.assertRaisesRegex(ValueError, "Unknown show slug"):
                select_shows(catalog, ["missing-slug"])

    def test_cli_fails_fast_when_required_flags_omitted(self) -> None:
        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            with self.assertRaises(SystemExit) as exit_info:
                main([])
        self.assertEqual(exit_info.exception.code, 2)
        self.assertIn("--catalog", stderr.getvalue())
        self.assertIn("--output-dir", stderr.getvalue())

    def test_cli_rejects_unknown_show_slug(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            catalog_path = Path(tmpdir) / "catalog.toml"
            catalog_path.write_text(SAMPLE_CATALOG_TOML, encoding="utf-8")
            stderr = io.StringIO()
            with contextlib.redirect_stderr(stderr):
                with self.assertRaises(SystemExit) as exit_info:
                    main(
                        [
                            "--catalog",
                            str(catalog_path),
                            "--output-dir",
                            str(Path(tmpdir) / "out"),
                            "--show",
                            "unknown-show",
                        ]
                    )
            self.assertEqual(exit_info.exception.code, 2)
            self.assertIn("Unknown show slug", stderr.getvalue())

    def test_cli_show_filter_runs_only_selected_deduplicated_shows(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            catalog_path = root / "catalog.toml"
            catalog_path.write_text(SAMPLE_CATALOG_TOML, encoding="utf-8")
            output_dir = root / "data"
            state_dir = output_dir / "state" / "show-alpha"
            state_dir.mkdir(parents=True)
            (state_dir / "feed.xml").write_text(
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<rss version="2.0"><channel><title>Show Alpha</title></channel></rss>',
                encoding="utf-8",
            )
            (state_dir / "ledger.json").write_text(
                json.dumps(
                    {
                        "slug": "show-alpha",
                        "album_title": "Show Alpha",
                        "artist": "Host Alpha",
                        "cover_mime": "",
                        "cover_filename": "",
                        "episodes": {},
                    }
                ),
                encoding="utf-8",
            )

            stdout = io.StringIO()
            with contextlib.redirect_stdout(stdout):
                exit_code = main(
                    [
                        "--catalog",
                        str(catalog_path),
                        "--output-dir",
                        str(output_dir),
                        "--verify-only",
                        "--show",
                        "show-alpha",
                        "--show",
                        "show-alpha",
                    ]
                )

            self.assertEqual(exit_code, 0)
            summaries = json.loads(stdout.getvalue())
            self.assertEqual(len(summaries), 1)
            self.assertEqual(summaries[0]["album"], "Show Alpha")
            self.assertEqual(summaries[0]["verification_errors"], [])

    def test_atomic_file_cleans_up_temp_file_on_exception(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            target = Path(tmpdir) / "episode.mp3"
            with self.assertRaisesRegex(RuntimeError, "simulated failure"):
                with atomic_file(target, suffix=".part") as tmp_path:
                    tmp_path.write_bytes(b"partial")
                    raise RuntimeError("simulated failure")

            self.assertFalse(target.exists())
            self.assertEqual(list(Path(tmpdir).iterdir()), [])

    def test_load_ledger_rejects_mismatched_slug_and_non_int_fields(
        self,
    ) -> None:
        config = PodcastConfig(
            slug="show-alpha",
            album_title="Show Alpha Renamed",
            artist="Host Alpha Renamed",
            feed_url="https://podcast.example.invalid/alpha.xml",
        )
        base_entry = {
            "guid": "g1",
            "track_number": 1,
            "title": "Ep 1",
            "pub_date": "2025-01-01",
            "filename": "001 - Ep 1.mp3",
            "size_bytes": 1000,
            "sha256": "0" * 64,
            "verified_at": "2025-01-01T00:00:00+00:00",
        }
        with tempfile.TemporaryDirectory() as tmpdir:
            ledger_path = Path(tmpdir) / "ledger.json"

            # Display-field drift (album_title / artist) with matching slug is allowed.
            ledger_path.write_text(
                json.dumps(
                    {
                        "slug": "show-alpha",
                        "album_title": "Old Album Title",
                        "artist": "Old Artist",
                        "episodes": {"g1": base_entry},
                    }
                ),
                encoding="utf-8",
            )
            loaded = load_ledger(ledger_path, config)
            self.assertEqual(loaded.slug, "show-alpha")
            self.assertEqual(len(loaded.episodes), 1)

            invalid_payloads = [
                ("missing slug", {"episodes": {}}),
                ("null slug", {"slug": None, "episodes": {}}),
                ("mismatched slug", {"slug": "other-show", "episodes": {}}),
                (
                    "non-string cover_filename",
                    {"slug": "show-alpha", "cover_filename": ["bad"], "episodes": {}},
                ),
                ("non-dict root", []),
                ("non-dict episodes", {"slug": "show-alpha", "episodes": []}),
                (
                    "float track_number",
                    {
                        "slug": "show-alpha",
                        "episodes": {"g1": {**base_entry, "track_number": 1.9}},
                    },
                ),
                (
                    "bool track_number",
                    {
                        "slug": "show-alpha",
                        "episodes": {"g1": {**base_entry, "track_number": True}},
                    },
                ),
                (
                    "string size_bytes",
                    {
                        "slug": "show-alpha",
                        "episodes": {"g1": {**base_entry, "size_bytes": "1000"}},
                    },
                ),
            ]
            for name, payload in invalid_payloads:
                with self.subTest(case=name):
                    ledger_path.write_text(json.dumps(payload), encoding="utf-8")
                    with self.assertRaises(ValueError):
                        load_ledger(ledger_path, config)


if __name__ == "__main__":
    unittest.main()
