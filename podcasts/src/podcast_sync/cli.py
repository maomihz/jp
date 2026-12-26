from __future__ import annotations

import argparse
import asyncio
import json
from collections.abc import Sequence
from dataclasses import asdict
from pathlib import Path

from podcast_sync.catalog import load_catalog, select_shows
from podcast_sync.sync import run_all


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Download, tag, and verify podcast albums."
    )
    parser.add_argument(
        "--catalog",
        type=Path,
        required=True,
        help="Path to TOML catalog defining podcast shows.",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        required=True,
        help="Root directory containing podcast album folders.",
    )
    parser.add_argument(
        "--state-dir",
        type=Path,
        default=None,
        help="Root directory for decoupled sync ledgers, feeds, and cover cache.",
    )
    parser.add_argument(
        "--show",
        action="append",
        dest="shows",
        default=None,
        help="Limit sync or verification to one or more show slugs (repeatable).",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Skip downloads and verify embedded metadata against cached state.",
    )
    args = parser.parse_args(argv)
    try:
        catalog = load_catalog(args.catalog)
        selected_catalog = select_shows(catalog, args.shows)
    except ValueError as exc:
        parser.error(str(exc))

    output_dir: Path = args.output_dir
    state_dir = (
        args.state_dir
        if args.state_dir is not None
        else output_dir / "state"
    )
    summaries = asyncio.run(
        run_all(output_dir, state_dir, args.verify_only, catalog=selected_catalog)
    )
    print(
        json.dumps(
            [asdict(summary) for summary in summaries],
            indent=2,
            ensure_ascii=False,
        )
    )
    has_errors = any(summary.verification_errors for summary in summaries)
    return 1 if has_errors else 0
