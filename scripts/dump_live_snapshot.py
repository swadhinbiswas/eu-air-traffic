"""Dump the collector's live store to a static snapshot file for Cloudflare Pages.

Writes web/public/live/snapshot so it is served at /live/snapshot by Pages,
letting the dashboard run with no VPS collector (set VITE_LIVE_URL to the
Pages origin).
"""
from __future__ import annotations

import json
import os
from pathlib import Path

from config.settings import PROJECT_ROOT, settings
from services.collector import CollectorService

os.environ.setdefault("MOCK_MODE", "true")


def main() -> None:
    svc = CollectorService()
    for src in svc.sources:
        try:
            svc.poll_once(src, publish=False)
            print(f"ok {src.name}")
        except Exception as exc:  # noqa: BLE001
            print(f"ERR {src.name}: {exc}")
    snap = svc.store.snapshot(max_age_seconds=10**9, slim=True)
    out = PROJECT_ROOT / "web" / "public" / "live" / "snapshot"
    out.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(snap, separators=(",", ":"), default=str)
    out.write_text(text, encoding="utf-8")
    print(f"written {out} ({len(text)} bytes)")


if __name__ == "__main__":
    main()
