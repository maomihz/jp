from __future__ import annotations

import argparse
import asyncio
import json
from collections.abc import Sequence
from dataclasses import asdict
from pathlib import Path

from podcast_sync.models import PODCAST_CATALOG
from podcast_sync.sync import run_all


def main(argv: Sequence[str] | None = None) -> int:
    catalog_by_slug = {config.slug: config for config in PODCAST_CATALOG}
    parser = argparse.ArgumentParser(
        description="Download, tag, and verify podcast albums."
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
        choices=list(catalog_by_slug),
        default=None,
        help="Limit sync or verification to one or more show slugs (repeatable).",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Skip downloads and verify embedded metadata against cached state.",
    )
    args = parser.parse_args(argv)
    output_dir: Path = args.output_dir
    state_dir = (
        args.state_dir
        if args.state_dir is not None
        else output_dir / "state"
    )
    selected_catalog = (
        tuple(dict.fromkeys(catalog_by_slug[slug] for slug in args.shows))
        if args.shows
        else PODCAST_CATALOG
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
