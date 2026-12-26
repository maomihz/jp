from __future__ import annotations

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from podcast_sync import PODCAST_CATALOG, atomic_file, main


class CliAndStorageTest(unittest.TestCase):
    def test_cli_fails_fast_when_output_dir_is_omitted(self) -> None:
        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            with self.assertRaises(SystemExit) as exit_info:
                main([])
        self.assertEqual(exit_info.exception.code, 2)
        self.assertIn("--output-dir", stderr.getvalue())

    def test_cli_rejects_unknown_show_slug(self) -> None:
        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            with self.assertRaises(SystemExit) as exit_info:
                main(["--output-dir", "/tmp/unused", "--show", "unknown-show"])
        self.assertEqual(exit_info.exception.code, 2)
        self.assertIn("invalid choice", stderr.getvalue())

    def test_cli_show_filter_runs_only_selected_deduplicated_shows(self) -> None:
        target = PODCAST_CATALOG[0]
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            output_dir = root / "data"
            state_dir = output_dir / "state" / target.slug
            state_dir.mkdir(parents=True)
            (state_dir / "feed.xml").write_text(
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<rss version="2.0"><channel><title>Test</title></channel></rss>',
                encoding="utf-8",
            )
            (state_dir / "ledger.json").write_text(
                json.dumps(
                    {
                        "slug": target.slug,
                        "album_title": target.album_title,
                        "artist": target.artist,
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
                        "--output-dir",
                        str(output_dir),
                        "--verify-only",
                        "--show",
                        target.slug,
                        "--show",
                        target.slug,
                    ]
                )

            self.assertEqual(exit_code, 0)
            summaries = json.loads(stdout.getvalue())
            self.assertEqual(len(summaries), 1)
            self.assertEqual(summaries[0]["album"], target.album_title)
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


if __name__ == "__main__":
    unittest.main()
