"""Download raw PDFs for every active source. Raw files are cached in data/raw/<source_id>/."""
from __future__ import annotations

import re
from datetime import date, timedelta
from urllib.parse import unquote, urljoin

from . import http
from .config import DATA, load_sources


def _log(rec: dict, source_id: str) -> dict:
    rec = {"source_id": source_id, **rec}
    http.append_jsonl(DATA / "raw" / "manifest.jsonl", rec)
    return rec


def fetch_index_pdfs(src: dict) -> list[dict]:
    pat = re.compile(src["link_pattern"], re.I)
    out = []
    for index in src["index_urls"]:
        r = http.get(index)
        if r is None or r.status_code != 200:
            out.append(_log({"url": index, "status": "index-unreachable"}, src["id"]))
            continue
        links = sorted({urljoin(index, h) for h in re.findall(r'href=["\']([^"\']+)["\']', r.text)
                        if pat.search(h)})
        for url in links:
            name = unquote(url.rsplit("/", 1)[-1])
            out.append(_log(http.download(url, DATA / "raw" / src["id"], name=name), src["id"]))
    return out


def fetch_known_urls(src: dict) -> list[dict]:
    return [_log(http.download(u, DATA / "raw" / src["id"], name=unquote(u.rsplit("/", 1)[-1])), src["id"])
            for u in src["urls"]]


def fetch_dated_pdfs(src: dict, start: date, end: date) -> list[dict]:
    out, d = [], start
    while d <= end:
        url = src["url_template"].format(dd=f"{d:%d}", mm=f"{d:%m}", yyyy=f"{d:%Y}")
        out.append(_log(http.download(url, DATA / "raw" / src["id"], name=f"{d:%Y-%m-%d}.pdf"), src["id"]))
        d += timedelta(days=1)
    return out


def fetch_all(only: str | None = None, start: date | None = None, end: date | None = None) -> list[dict]:
    end = end or date.today()
    start = start or end - timedelta(days=30)
    recs = []
    for src in load_sources():
        if only and src["id"] != only:
            continue
        kind = src.get("kind")
        if kind == "index_pdfs":
            recs += fetch_index_pdfs(src)
            if src.get("urls"):
                recs += fetch_known_urls(src)
        elif kind == "known_urls":
            recs += fetch_known_urls(src)
        elif kind == "dated_pdfs":
            recs += fetch_dated_pdfs(src, start, end)
    return recs
