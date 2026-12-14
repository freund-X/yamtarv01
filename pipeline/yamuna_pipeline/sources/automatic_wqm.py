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
    feed_url = ""

    def fetch_latest(self) -> list[dict]:  # pragma: no cover - interface only
        raise NotImplementedError("No automatic feed is connected yet; see docs/SECOND_SWEEP.md")


# Real CPCB / Namami Gange RTWQMS stations along the Yamuna & its Hindon tributary
# verified against https://rtwqmsdb1.cpcb.gov.in/data/internet/layers/10/index.json (2026-12-14).
CPCB_YAMUNA_STATIONS = {
    "HR56": ("mohana_sonipat", "D/s of Mohana, Sonipat (Yamuna, 19 km u/s of Delhi)"),
    "UT57": ("hindon_rajnagar", "River Hindon, Rajnagar Extension (Ghaziabad)"),
    "UT60": ("mathura_gokul", "Yamuna u/s of Gokul Barrage, Mathura"),
    "UT69": ("auraiya_marhapur", "Yamuna at Marhapur, Auraiya"),
    "UT70": ("fatehpur_mawai", "Yamuna at Mawai Dham, Fatehpur"),
    "UT68": ("fatehpur_asothar", "Yamuna at Korra Kanak, Fatehpur"),
    "UT63": ("prayagraj_sangam", "River Yamuna u/s of Sangam, Prayagraj"),
}

CPCB_PARAM_MAP = {
    "Biochemical Oxygen Demand": ("bod", "mg/L"),
    "Chemical Oxygen Demand": ("cod", "mg/L"),
    "Oxygen, dissolved": ("do", "mg/L"),
    "pH": ("ph", ""),
    "Conductivity": ("cond", "uS/cm"),
    "Water Temperature": ("temp", "degC"),
    "Water Turbidity": ("turbidity", "NTU"),
    "Nitrate": ("no3", "mg/L"),
    "Chloride": ("cl", "mg/L"),
    "Total Organic Carbon": ("toc", "mg/L"),
    "River Stage": ("stage", "m"),
    "Depth": ("depth", "m"),
}


class CpcbRtwqmsAdapter(Adapter):
    """Live hourly sensor telemetry from CPCB's public RTWQMS JSON layer."""
    source_id = "cpcb_automatic_wqm"
    feed_url = "https://rtwqmsdb1.cpcb.gov.in/data/internet/layers/10/index.json"
    portal_url = "https://rtwqmsdb1.cpcb.gov.in/"

    @classmethod
    def parse_payload(cls, rows: list[dict]) -> list[dict]:
        out: list[dict] = []
        for r in rows:
            sno = r.get("station_no")
            if sno not in CPCB_YAMUNA_STATIONS:
                continue
            pname = r.get("stationparameter_longname")
            if pname not in CPCB_PARAM_MAP:
                continue
            val = r.get("ts_value")
            ts = r.get("timestamp")
            if val is None or not ts:
                continue
            try:
                fval = float(val)
            except (TypeError, ValueError):
                continue
            sid, label = CPCB_YAMUNA_STATIONS[sno]
            param, unit = CPCB_PARAM_MAP[pname]
            out.append({
                "station_id": sid,
                "station_no": sno,
                "station_name": label,
                "raw_station_name": (r.get("station_name") or "").strip(),
                "lat": r.get("station_latitude"),
                "lon": r.get("station_longitude"),
                "ts": ts,
                "param": param,
                "value": round(fval, 3),
                "unit": unit or (r.get("ts_unitsymbol") or "").replace("---", ""),
                "method": "online-sensor",
                "source_id": cls.source_id,
                "source_url": cls.portal_url,
            })
        return sorted(out, key=lambda x: (x["station_id"], x["param"], x["ts"]))

    def fetch_latest(self) -> list[dict]:
        r = http.get(self.feed_url, timeout=45, headers={"User-Agent": http.UA, "Accept": "application/json"})
        if r is None or r.status_code != 200:
            return []
        try:
            payload = r.json()
        except ValueError:
            return []
        return self.parse_payload(payload) if isinstance(payload, list) else []


ADAPTERS: list[Adapter] = [CpcbRtwqmsAdapter()]


def fetch_automatic() -> list[dict]:
    """Fetch latest continuous readings from every registered live Adapter."""
    out: list[dict] = []
    for ad in ADAPTERS:
        try:
            out.extend(ad.fetch_latest())
        except Exception:
            continue
    return out


def status_summary(discovered: dict | None, auto_readings: list[dict] | None = None) -> dict:
    """Small JSON for the viewer: status of every placeholder or automatic source."""
    out = {}
    counts: dict[str, set[str]] = {}
    latest_ts: dict[str, str] = {}
    for r in auto_readings or []:
        sid = r.get("source_id")
        if not sid:
            continue
        counts.setdefault(sid, set()).add(r.get("station_id", ""))
        ts = r.get("ts", "")
        if ts > latest_ts.get(sid, ""):
            latest_ts[sid] = ts

    for s in load_sources():
        if s.get("kind") not in ("placeholder", "automatic"):
            continue
        d = (discovered or {}).get("sources", {}).get(s["id"])
        connected = s.get("kind") == "automatic"
        stn_count = len(counts.get(s["id"], set()))
        state = (f"connected ({stn_count} basin stations)" if stn_count else "connected") if connected else "not connected"
        out[s["id"]] = {
            "name": s["name"], "publisher": s.get("publisher"), "notes": s.get("notes"),
            "url": s.get("url"),
            "state": state,
            "connected": connected,
            "stations_connected": stn_count,
            "latest_ts": latest_ts.get(s["id"]),
            "last_checked": latest_ts.get(s["id"]) or (discovered or {}).get("generated_at"),
            "candidates": [
                {"text": l["text"], "url": l["url"], "format": l["probe"].get("format"),
                 "status": l["probe"].get("status")} for l in (d or {}).get("links", [])
            ],
            "pages_reached": [p["status"] for p in (d or {}).get("pages", [])],
        }
    return out


def write_status(discovered: dict | None, auto_readings: list[dict] | None = None) -> None:
    import json
    WEB_DATA.mkdir(parents=True, exist_ok=True)
    if auto_readings is None and (WEB_DATA / "automatic_readings.json").exists():
        try:
            auto_readings = json.loads((WEB_DATA / "automatic_readings.json").read_text("utf-8"))
        except Exception:
            auto_readings = []
    (WEB_DATA / "automatic_wqm_status.json").write_text(
        json.dumps(status_summary(discovered, auto_readings), indent=2, ensure_ascii=False), "utf-8")
    if auto_readings is not None:
        (WEB_DATA / "automatic_readings.json").write_text(
            json.dumps(auto_readings, indent=1, ensure_ascii=False) + "\n", "utf-8")
    elif not (WEB_DATA / "automatic_readings.json").exists():
        (WEB_DATA / "automatic_readings.json").write_text("[]\n", "utf-8")
