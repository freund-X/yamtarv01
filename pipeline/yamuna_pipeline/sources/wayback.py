"""Discover dated Esri World Imagery Wayback sub-meter snapshots for the Delhi Yamuna corridor.

Tiles are never cached or rehosted: this module only builds a lightweight JSON index
(`web/data/wayback.json`) of releases that actually changed over Delhi, enriched with
Esri's public acquisition-date and ground-resolution metadata. The browser streams tiles
directly from `wayback.maptiles.arcgis.com` with Esri attribution.
"""
from __future__ import annotations

import json
import math
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from .. import http
from ..config import WEB_DATA

WAYBACK_CONFIG_URL = "https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json"
WAYBACK_TILEMAP_BASE = "https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tilemap"
WAYBACK_PORTAL_URL = "https://livingatlas.arcgis.com/wayback/"
WAYBACK_ATTRIBUTION = "Esri, Maxar, Earthstar Geographics, GIS User Community (World Imagery Wayback)"

# Reference point over Okhla Barrage / Kalindi Kunj (Delhi Yamuna corridor)
DELHI_ANCHOR_LAT = 28.545
DELHI_ANCHOR_LON = 77.313
DELHI_ANCHOR_ZOOM = 15

_DATE_RE = re.compile(r"(\d{4}-\d{2}-\d{2})")


def latlon_to_tile(lat: float, lon: float, zoom: int) -> tuple[int, int]:
    """Convert WGS84 latitude/longitude to slippy-map XYZ tile (x, y) at zoom."""
    n = 1 << int(zoom)
    x = int((lon + 180.0) / 360.0 * n)
    lat_rad = math.radians(lat)
    y = int((1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n)
    x = max(0, min(n - 1, x))
    y = max(0, min(n - 1, y))
    return x, y


def _maplibre_tile_url(item_url: str) -> str:
    """Convert Esri WMTS template placeholders {level}/{row}/{col} to MapLibre {z}/{y}/{x}."""
    return (
        item_url.replace("{level}", "{z}")
        .replace("{row}", "{y}")
        .replace("{col}", "{x}")
    )


def parse_wayback_config(raw: dict) -> list[dict]:
    """Parse Esri waybackconfig.json into normalized release records sorted newest-first."""
    out: list[dict] = []
    for rel_key, entry in (raw or {}).items():
        if not isinstance(entry, dict):
            continue
        try:
            rel_num = int(rel_key)
        except (TypeError, ValueError):
            continue
        title = str(entry.get("itemTitle") or "")
        m = _DATE_RE.search(title)
        if not m:
            continue
        item_url = str(entry.get("itemURL") or "")
        if not item_url:
            continue
        item_id = str(entry.get("itemID") or "")
        out.append({
            "release_num": rel_num,
            "release_date": m.group(1),
            "item_id": item_id,
            "item_title": title,
            "layer_id": entry.get("layerIdentifier"),
            "tile_url": _maplibre_tile_url(item_url),
            "metadata_layer_url": entry.get("metadataLayerUrl"),
            "item_url": f"https://www.arcgis.com/home/item.html?id={item_id}" if item_id else WAYBACK_PORTAL_URL,
        })
    out.sort(key=lambda r: (r["release_date"], r["release_num"]), reverse=True)
    return out


def extract_metadata_attrs(payload: dict) -> dict:
    """Extract acquisition date, ground resolution (m), sensor, and product from an Esri query response."""
    features = (payload or {}).get("features") or []
    if not features:
        return {}
    attrs = features[0].get("attributes") or {}
    out: dict = {}
    src_date = attrs.get("SRC_DATE2")
    if isinstance(src_date, (int, float)) and src_date > 0:
        out["acquisition_date"] = datetime.fromtimestamp(src_date / 1000.0, tz=timezone.utc).strftime("%Y-%m-%d")
    src_res = attrs.get("SRC_RES")
    if isinstance(src_res, (int, float)) and src_res > 0:
        out["resolution_m"] = round(float(src_res), 2)
    if attrs.get("SRC_DESC"):
        out["sensor"] = str(attrs["SRC_DESC"]).strip()
    if attrs.get("NICE_NAME"):
        out["product"] = str(attrs["NICE_NAME"]).strip()
    return out


def dedupe_snapshots(snapshots: list[dict]) -> list[dict]:
    """Keep the newest Esri release for each distinct satellite acquisition date (or tile size if undated)."""
    ordered = sorted(snapshots, key=lambda s: (s.get("release_date") or "", s.get("release_num") or 0), reverse=True)
    kept: list[dict] = []
    seen_acq: set[str] = set()
    seen_size: set[int] = set()
    for snap in ordered:
        acq = snap.get("acquisition_date")
        if acq:
            if acq in seen_acq:
                continue
            seen_acq.add(acq)
            kept.append(snap)
        else:
            sz = snap.get("tile_size")
            if sz is not None and sz in seen_size:
                continue
            if sz is not None:
                seen_size.add(sz)
            kept.append(snap)
    return kept


def fetch_wayback_config() -> list[dict]:
    """Fetch and parse Esri's public keyless waybackconfig.json."""
    r = http.get(WAYBACK_CONFIG_URL, timeout=30)
    if r is None or r.status_code != 200:
        raise RuntimeError("Could not fetch Esri waybackconfig.json")
    return parse_wayback_config(r.json())


def discover_local_releases(
    releases: list[dict],
    lat: float = DELHI_ANCHOR_LAT,
    lon: float = DELHI_ANCHOR_LON,
    zoom: int = DELHI_ANCHOR_ZOOM,
) -> list[dict]:
    """Walk Esri's tilemap endpoint backwards to keep only releases with local changes at (lat, lon)."""
    import requests

    x, y = latlon_to_tile(lat, lon, zoom)
    by_rel = {r["release_num"]: r for r in releases}
    idx_of = {r["release_num"]: i for i, r in enumerate(releases)}

    sess = requests.Session()
    sess.headers["User-Agent"] = http.UA

    cur_i = 0
    found: list[dict] = []
    last_size: int | None = None
    steps = 0

    while cur_i < len(releases) and steps < len(releases):
        steps += 1
        rel = releases[cur_i]["release_num"]
        url = f"{WAYBACK_TILEMAP_BASE}/{rel}/{zoom}/{y}/{x}"
        try:
            resp = sess.get(url, timeout=15)
            resp.raise_for_status()
            doc = resp.json()
        except Exception:
            cur_i += 1
            continue

        data_arr = doc.get("data") or []
        if not data_arr or data_arr[0] == 0:
            cur_i += 1
            continue

        sel = (doc.get("select") or [rel])[0]
        sz = (doc.get("size") or [None])[0]
        if sel not in idx_of:
            cur_i += 1
            continue

        if sz != last_size:
            rec = dict(by_rel[sel])
            rec["tile_size"] = sz
            found.append(rec)
            last_size = sz

        nxt = idx_of[sel] + 1
        cur_i = nxt if nxt > cur_i else cur_i + 1

    return found


def enrich_snapshot_metadata(
    snapshots: list[dict],
    lat: float = DELHI_ANCHOR_LAT,
    lon: float = DELHI_ANCHOR_LON,
    max_workers: int = 8,
) -> list[dict]:
    """Query Esri's public per-release metadata MapServer for exact capture date & resolution."""
    import requests

    def _query_one(snap: dict) -> dict:
        rec = dict(snap)
        meta_base = rec.get("metadata_layer_url")
        if not meta_base:
            return rec
        params = {
            "geometry": f"{lon},{lat}",
            "geometryType": "esriGeometryPoint",
            "inSR": "4326",
            "spatialRel": "esriSpatialRelIntersects",
            "outFields": "SRC_DATE2,SRC_RES,SRC_DESC,NICE_NAME",
            "returnGeometry": "false",
            "f": "json",
        }
        for layer_id in (4, 5, 6, 7):
            try:
                r = requests.get(
                    f"{meta_base}/{layer_id}/query",
                    params=params,
                    headers={"User-Agent": http.UA},
                    timeout=10,
                )
                if r.status_code != 200:
                    continue
                meta = extract_metadata_attrs(r.json())
                if meta:
                    rec.update(meta)
                    break
            except Exception:
                continue
        return rec

    if not snapshots:
        return []
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        return list(pool.map(_query_one, snapshots))


def build_wayback_manifest(
    lat: float = DELHI_ANCHOR_LAT,
    lon: float = DELHI_ANCHOR_LON,
    zoom: int = DELHI_ANCHOR_ZOOM,
) -> dict:
    """Discover, enrich, deduplicate, and write `web/data/wayback.json`."""
    releases = fetch_wayback_config()
    local = discover_local_releases(releases, lat=lat, lon=lon, zoom=zoom)
    enriched = enrich_snapshot_metadata(local, lat=lat, lon=lon)
    distinct = dedupe_snapshots(enriched)

    # Trim internal fields not needed by the browser
    clean_snapshots = []
    for s in distinct:
        clean_snapshots.append({
            "release_num": s["release_num"],
            "release_date": s["release_date"],
            "acquisition_date": s.get("acquisition_date"),
            "resolution_m": s.get("resolution_m"),
            "sensor": s.get("sensor"),
            "product": s.get("product"),
            "layer_id": s.get("layer_id"),
            "item_id": s.get("item_id"),
            "item_url": s.get("item_url"),
            "tile_url": s["tile_url"],
        })

    doc = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source_url": WAYBACK_CONFIG_URL,
        "portal_url": WAYBACK_PORTAL_URL,
        "attribution": WAYBACK_ATTRIBUTION,
        "anchor": {"name": "Okhla Barrage / Delhi Corridor", "lat": lat, "lon": lon, "zoom": zoom},
        "total_esri_releases": len(releases),
        "snapshots": clean_snapshots,
    }

    WEB_DATA.mkdir(parents=True, exist_ok=True)
    (WEB_DATA / "wayback.json").write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    return doc
