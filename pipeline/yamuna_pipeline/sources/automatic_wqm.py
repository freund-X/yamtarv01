"""Placeholder for automatic (real-time) water quality feeds.

Nothing is connected yet. This module does two things so the second sweep is cheap:

1. discover(): open the listed index pages and collect links whose text or URL mentions
   automatic / real-time / online / continuous monitoring. It never guesses URLs.
2. probe(): for each discovered link, record status, content type, size and a format guess
   (json, csv, xml, pdf, html) so a human can see at a glance whether an API or a CSV exists.

When a feed is confirmed, implement an Adapter below. The viewer already reads
`web/data/automatic_readings.json` (empty today) in the shape of READING_FIELDS.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from html import unescape
from urllib.parse import urljoin

from .. import http
from ..config import DATA, WEB_DATA, load_sources

KEYWORDS = re.compile(r"automatic|real[\s-]*time|online|rtwqms|ocems|olms|continuous|sensor", re.I)
_A = re.compile(r'<a\b[^>]*?href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', re.I | re.S)
_TAG = re.compile(r"<[^>]+>")

READING_FIELDS = {
    "station_id": "registry id from data/curated/stations.json, or a new id added there",
    "ts": "ISO 8601 timestamp with offset, as reported",
    "param": "one of: do, ph, bod, cod, cond, fc, tc, nh4n, tss, temp, turbidity, flow",
    "value": "number",
    "unit": "mg/L, MPN/100mL, uS/cm, cusecs, degC",
    "method": "online-sensor",
    "source_id": "id from sources.yaml",
}


def guess_format(content_type: str | None, head: bytes, url: str) -> str:
    ct = (content_type or "").lower()
    h = head.lstrip()[:200].lower()
    if "json" in ct or h.startswith((b"{", b"[")):
        return "json"
    if "csv" in ct or url.lower().endswith(".csv"):
        return "csv"
    if "xml" in ct or h.startswith(b"<?xml"):
        return "xml"
    if "pdf" in ct or h.startswith(b"%pdf"):
        return "pdf"
    if "html" in ct or h.startswith((b"<!doctype html", b"<html")):
        return "html"
    return "unknown"


def extract_links(html: str, base: str) -> list[dict]:
    out = []
    for href, inner in _A.findall(html):
        text = re.sub(r"\s+", " ", unescape(_TAG.sub(" ", inner))).strip()
        full = urljoin(base, unescape(href))
        if KEYWORDS.search(text) or KEYWORDS.search(full):
            out.append({"text": text, "url": full})
    seen, uniq = set(), []
    for l in out:
        if l["url"] not in seen:
            seen.add(l["url"])
            uniq.append(l)
    return uniq


def probe(url: str) -> dict:
    rec = {"url": url, "checked_at": datetime.now(timezone.utc).isoformat()}
    r = http.get(url, stream=True, timeout=30)
    if r is None:
        rec["status"] = "network-error"
        return rec
    head = next(r.iter_content(2048), b"")
    r.close()
    rec.update(status=r.status_code, final_url=r.url, content_type=r.headers.get("content-type"),
               format=guess_format(r.headers.get("content-type"), head, r.url))
    return rec


def discover(only: str | None = None) -> dict:
    """Crawl the discover_from pages of every placeholder source."""
    result = {"generated_at": datetime.now(timezone.utc).isoformat(), "sources": {}}
    for s in load_sources():
        if s.get("kind") != "placeholder" or (only and s["id"] != only):
            continue
        entry = {"pages": [], "links": []}
        for page in s.get("discover_from", []):
            r = http.get(page)
            page_rec = {"url": page, "status": getattr(r, "status_code", "network-error")}
            entry["pages"].append(page_rec)
            if r is not None and r.status_code == 200:
                for link in extract_links(r.text, page):
                    link["probe"] = probe(link["url"])
                    entry["links"].append(link)
                    http.append_jsonl(DATA / "probe" / "log.jsonl",
                                      {"source_id": s["id"], **link})
        result["sources"][s["id"]] = entry
    return result


class Adapter:
    """Implement one subclass per confirmed feed, then register it in ADAPTERS."""
    source_id = ""

    def fetch_latest(self) -> list[dict]:  # pragma: no cover - interface only
        raise NotImplementedError("No automatic feed is connected yet; see docs/SECOND_SWEEP.md")


ADAPTERS: list[Adapter] = []


def status_summary(discovered: dict | None) -> dict:
    """Small JSON for the viewer: what we know about each placeholder source."""
    out = {}
    for s in load_sources():
        if s.get("kind") != "placeholder":
            continue
        d = (discovered or {}).get("sources", {}).get(s["id"])
        out[s["id"]] = {
            "name": s["name"], "publisher": s.get("publisher"), "notes": s.get("notes"),
            "state": "not connected",
            "last_checked": (discovered or {}).get("generated_at"),
            "candidates": [
                {"text": l["text"], "url": l["url"], "format": l["probe"].get("format"),
                 "status": l["probe"].get("status")} for l in (d or {}).get("links", [])
            ],
            "pages_reached": [p["status"] for p in (d or {}).get("pages", [])],
        }
    return out


def write_status(discovered: dict | None) -> None:
    import json
    WEB_DATA.mkdir(parents=True, exist_ok=True)
    (WEB_DATA / "automatic_wqm_status.json").write_text(
        json.dumps(status_summary(discovered), indent=2, ensure_ascii=False), "utf-8")
    (WEB_DATA / "automatic_readings.json").write_text("[]\n", "utf-8")
