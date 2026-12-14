"""Polite HTTP: identify ourselves, retry a little, wait between requests, cache to disk."""
from __future__ import annotations

import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

UA = ("yamuna-atlas/0.1 (open-source river data pipeline; "
      "see the project repository for contact details)")
_last = 0.0
MIN_GAP_S = 1.0


def _wait() -> None:
    global _last
    gap = time.monotonic() - _last
    if gap < MIN_GAP_S:
        time.sleep(MIN_GAP_S - gap)
    _last = time.monotonic()


def get(url: str, *, timeout: int = 30, retries: int = 2, stream: bool = False,
        headers: dict | None = None, **kw) -> requests.Response | None:
    """GET with retries. Returns None on network failure; callers decide what that means."""
    hdrs = {"User-Agent": UA, **(headers or {})}
    for attempt in range(retries + 1):
        _wait()
        try:
            return requests.get(url, headers=hdrs, timeout=timeout,
                                stream=stream, **kw)
        except requests.RequestException:
            time.sleep(2 ** attempt)
    return None


def download(url: str, dest_dir: Path, *, name: str | None = None, force: bool = False) -> dict:
    """Download url into dest_dir. Returns a manifest record (status, path, sha256)."""
    dest_dir.mkdir(parents=True, exist_ok=True)
    name = name or url.rstrip("/").rsplit("/", 1)[-1] or "index"
    path = dest_dir / name
    rec = {"url": url, "path": str(path), "fetched_at": datetime.now(timezone.utc).isoformat()}
    if path.exists() and not force:
        rec.update(status="cached", sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        return rec
    r = get(url)
    if r is None:
        rec.update(status="network-error")
    elif r.status_code != 200:
        rec.update(status=f"http-{r.status_code}")
    else:
        path.write_bytes(r.content)
        rec.update(status="ok", bytes=len(r.content), content_type=r.headers.get("content-type"),
                   sha256=hashlib.sha256(r.content).hexdigest())
    return rec


def append_jsonl(path: Path, record: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")
