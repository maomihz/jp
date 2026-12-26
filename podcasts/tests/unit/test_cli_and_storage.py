from __future__ import annotations

import contextlib
import io
import tempfile
import unittest
from pathlib import Path

from podcast_sync import atomic_file, main


class CliAndStorageTest(unittest.TestCase):
    def test_cli_fails_fast_when_output_dir_is_omitted(self) -> None:
        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            with self.assertRaises(SystemExit) as exit_info:
                main([])
        self.assertEqual(exit_info.exception.code, 2)
        self.assertIn("--output-dir", stderr.getvalue())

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
