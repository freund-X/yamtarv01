"""Merge seed, parsed and manual data into the JSON files the viewer reads (web/data/)."""
from __future__ import annotations

import csv
import json
import shutil
from datetime import datetime, timezone

from .config import DATA, WEB_DATA, load_sources
from .stations import REPO

FIELDS = ["do", "ph", "bod", "cod", "cond", "fc", "tc", "nh4n", "po4"]


def _num(v):
    if v in (None, ""):
        return None
    try:
        return float(v)
    except ValueError:
        return None


def _reading(station_id, month, source_id, verification, method, values, flags=None, source_url=None,
             note=None, problems=None):
    rec = {"station_id": station_id, "month": month, "source_id": source_id,
           "verification": verification, "method": method,
           **{k: _num(values.get(k)) for k in FIELDS},
           "flags": {k: v for k, v in (flags or {}).items() if v}}
    if source_url:
        rec["source_url"] = source_url
    if note:
        rec["note"] = note
    if problems:
        rec["problems"] = problems
    return rec


def load_seed() -> list[dict]:
    out = []
    for path in sorted((DATA / "seed").glob("*.csv")):
        with path.open(newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                if "month" not in r:
                    continue
                src = r.get("source_id", path.stem)
                out.append(_reading(r["station_id"], r["month"], src, r.get("verification") or "single-read",
                                    "grab-sample", r, {"do": r.get("do_flag")},
                                    source_url=_source_url(src)))
    return out


def _source_url(source_id: str) -> str | None:
    for s in load_sources():
        if s["id"] == source_id:
            if s.get("url"):
                return s["url"]
            if s.get("index_urls"):
                return s["index_urls"][0]
    return None


def load_parsed() -> tuple[list[dict], list[dict], list[dict]]:
    readings, review, flows = [], [], []
    for path in sorted((DATA / "parsed").glob("*/*.json")):
        doc = json.loads(path.read_text("utf-8"))
        src_url = doc.get("source_url") or _source_url(doc["source_id"])
        if "error" in doc:
            review.append({"file": f"{doc['source_id']}/{doc['file']}", "problem": doc["error"]})
            continue
        if "bulletin" in doc:
            bul = {"source_id": doc["source_id"], "file": doc["file"], "verification": "parsed-ok",
                   **doc["bulletin"]}
            if src_url:
                bul["source_url"] = src_url
            flows.append(bul)
            continue
        for r in doc.get("rows", []):
            if not r.get("station_id") or not r.get("month"):
                review.append({"file": f"{doc['source_id']}/{doc['file']}", "raw": r.get("raw"),
                               "problem": "; ".join(r.get("problems") or ["no station or month"])})
                continue
            ver = "needs-review" if r.get("needs_review") else "parsed-ok"
            readings.append(_reading(r["station_id"], r["month"], doc["source_id"], ver, "grab-sample",
                                     r.get("values", {}), r.get("flags"), source_url=src_url,
                                     problems=r.get("problems")))
            if r.get("needs_review"):
                review.append({"file": f"{doc['source_id']}/{doc['file']}", "source_id": doc["source_id"],
                               "station_id": r["station_id"], "month": r["month"], "raw": r.get("raw"),
                               "problem": "; ".join(r.get("problems") or [])})
    return readings, review, flows


def load_manual() -> list[dict]:
    out = []
    for path in sorted((DATA / "manual").glob("*.csv")):
        with path.open(newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                flags = {k: r.get(f"{k}_flag") for k in FIELDS if r.get(f"{k}_flag")}
                out.append(_reading(r["station_id"], r["month"], r.get("source_id") or "manual", "human",
                                    "grab-sample", r, flags,
                                    source_url=r.get("source_url") or None, note=r.get("note") or None))
    return out


_PRIORITY = {"human": 4, "parsed-ok": 3, "two-reads": 2, "single-read": 1, "needs-review": 0}


def merge(seed: list[dict], parsed: list[dict], manual: list[dict]) -> list[dict]:
    """Same station, month and source: manual beats parsed-ok beats seed; needs-review never overwrites a usable row."""
    merged: dict[tuple, dict] = {}
    for layer in (seed, parsed, manual):
        for r in layer:
            key = (r["station_id"], r["month"], r["source_id"])
            prev = merged.get(key)
            if prev is None or _PRIORITY.get(r["verification"], 1) >= _PRIORITY.get(prev["verification"], 1):
                merged[key] = r
    return sorted(merged.values(), key=lambda r: (r["station_id"], r["month"], r["source_id"]))


def merge_flows(seed_flows: list[dict], parsed_flows: list[dict]) -> list[dict]:
    """Deduplicate flow bulletins by (date, source_id); parsed PDFs override seed excerpts."""
    merged: dict[tuple, dict] = {}
    for layer in (seed_flows, parsed_flows):
        for f in layer:
            key = (f.get("date"), f.get("source_id"))
            merged[key] = f
    return sorted(merged.values(), key=lambda f: (f.get("date") or "", f.get("source_id") or ""))


def build() -> dict:
    WEB_DATA.mkdir(parents=True, exist_ok=True)
    parsed, review, parsed_flows = load_parsed()
    manual = load_manual()
    resolved = {(r["station_id"], r["month"], r["source_id"]) for r in manual}
    review = [item for item in review
              if (item.get("station_id"), item.get("month"), item.get("source_id")) not in resolved]
    readings = merge(load_seed(), parsed, manual)
    seed_flows = []
    for path in sorted((DATA / "seed").glob("*.flow.json")):
        seed_flows += json.loads(path.read_text("utf-8"))
    flows = merge_flows(seed_flows, parsed_flows)

    for name in ("stations", "structures", "river_profile", "satellite_layers", "gaps", "hotspots", "visual_evidence", "ritual_waste"):
        src = REPO / "data" / "curated" / f"{name}.json"
        if not src.exists():
            continue
        if name == "satellite_layers" and (WEB_DATA / "satellite_layers.json").exists() \
                and any(l.get("verified") for l in json.loads((WEB_DATA / "satellite_layers.json").read_text("utf-8"))) \
                and not any(l.get("verified") for l in json.loads(src.read_text("utf-8"))):
            continue  # keep a capabilities-verified file written by `yamuna gibs`
        shutil.copyfile(src, WEB_DATA / f"{name}.json")
    for geo in sorted((REPO / "data" / "curated").glob("*.geojson")):
        shutil.copyfile(geo, WEB_DATA / geo.name)

    usable = [r for r in readings if r["verification"] != "needs-review"]
    latest = max((r["month"] for r in usable), default=None)
    latest_any = max((r["month"] for r in readings), default=None)
    counts = {}
    for r in readings:
        counts[r["source_id"]] = counts.get(r["source_id"], 0) + 1

    sources = []
    for s in load_sources():
        sources.append({k: s.get(k) for k in ("id", "name", "publisher", "url", "status", "cadence", "notes")}
                       | {"readings": counts.get(s["id"], 0)})
    meta = {"generated_at": datetime.now(timezone.utc).isoformat(),
            "latest_usable_month": latest, "latest_any_month": latest_any,
            "readings": len(readings), "needs_review": len(review), "flow_bulletins": len(flows)}
    for name, obj in (("readings", readings), ("flow", flows), ("sources", sources), ("meta", meta)):
        (WEB_DATA / f"{name}.json").write_text(json.dumps(obj, indent=1, ensure_ascii=False), "utf-8")
    (DATA / "review_queue.json").write_text(json.dumps(review, indent=1, ensure_ascii=False), "utf-8")
    if not (WEB_DATA / "automatic_wqm_status.json").exists():
        from .sources import automatic_wqm
        automatic_wqm.write_status(None)
    return meta
