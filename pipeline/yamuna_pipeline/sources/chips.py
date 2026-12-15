"""Crop 10 m Sentinel-2 L2A hotspot chips from Earth Search COGs via HTTP range reads."""
from __future__ import annotations

import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .. import http
from ..config import DATA, WEB_DATA
from . import satellite

# Verified DPCC monthly Delhi-stretch sampling dates (Mar, Jun, Sep 2026)
DPCC_ANCHORS: list[tuple[str, str]] = [
    ("2026-03", "2026-03-09"),
    ("2026-06", "2026-06-03"),
    ("2026-09", "2026-09-07"),
]

SCL_CLOUD_CLASSES = (3, 8, 9, 10)  # cloud shadow, medium/high cloud, thin cirrus
SCL_NODATA_CLASSES = (0, 1)         # no data, saturated / defective


def bbox_to_quad(bbox: list[float]) -> list[list[float]]:
    """Return MapLibre image-source clockwise corner quad [NW, NE, SE, SW] in WGS84."""
    west, south, east, north = [float(x) for x in bbox]
    return [[west, north], [east, north], [east, south], [west, south]]


def scl_cloud_stats(scl_arr, extra_nodata_mask=None) -> dict[str, float]:
    """Compute local cloud/shadow % and nodata % from a Sentinel-2 SCL array."""
    import numpy as np

    scl = np.asarray(scl_arr)
    if scl.size == 0:
        return {"local_cloud_pct": 100.0, "nodata_pct": 100.0}

    nodata_mask = np.isin(scl, SCL_NODATA_CLASSES)
    if extra_nodata_mask is not None:
        nodata_mask = nodata_mask | np.asarray(extra_nodata_mask, dtype=bool)
    nodata_pct = float(nodata_mask.mean() * 100.0)

    valid = ~nodata_mask
    if not np.any(valid):
        return {"local_cloud_pct": 100.0, "nodata_pct": round(nodata_pct, 2)}

    cloudy = np.isin(scl, SCL_CLOUD_CLASSES) & valid
    local_cloud_pct = float(cloudy.sum() / valid.sum() * 100.0)
    return {
        "local_cloud_pct": round(local_cloud_pct, 2),
        "nodata_pct": round(nodata_pct, 2),
    }


def enhance_rgb(rgb, low_pct: float = 2.0, high_pct: float = 98.0):
    """Apply gentle percentile stretch + mild gamma for water/plume/foam readability."""
    import numpy as np

    arr = np.asarray(rgb, dtype=np.uint8)
    if arr.ndim != 3 or arr.shape[2] != 3:
        raise ValueError(f"Expected HxWx3 RGB array, got {arr.shape}")

    valid = arr.sum(axis=2) > 0
    if not np.any(valid):
        return arr.copy()

    out = np.zeros_like(arr, dtype=np.uint8)
    for ch in range(3):
        vals = arr[:, :, ch][valid].astype(np.float32)
        lo, hi = np.percentile(vals, [low_pct, high_pct])
        if hi <= lo + 1.0:
            out[:, :, ch] = arr[:, :, ch]
            continue
        scaled = (arr[:, :, ch].astype(np.float32) - lo) / (hi - lo)
        scaled = np.clip(scaled, 0.0, 1.0)
        # Mild gamma lift helps dark anoxic river reaches without inventing false colors
        scaled = np.power(scaled, 0.92)
        out[:, :, ch] = np.where(valid, np.round(scaled * 255.0).astype(np.uint8), 0)
    return out


def search_stac_window(
    bbox: list[float],
    center_date: str,
    window_days: int = 10,
    max_cloud: float = 40.0,
    limit: int = 30,
) -> list[dict]:
    """Query Earth Search STAC for Sentinel-2 L2A scenes over bbox within ±window_days."""
    import requests

    center = datetime.fromisoformat(center_date).replace(tzinfo=timezone.utc)
    start = center - timedelta(days=window_days)
    end = center + timedelta(days=window_days, hours=23, minutes=59, seconds=59)
    body = {
        "collections": ["sentinel-2-l2a"],
        "bbox": bbox,
        "limit": limit,
        "datetime": f"{start:%Y-%m-%dT%H:%M:%SZ}/{end:%Y-%m-%dT%H:%M:%SZ}",
        "query": {"eo:cloud_cover": {"lt": max_cloud}},
        "sortby": [{"field": "properties.datetime", "direction": "desc"}],
    }
    try:
        r = requests.post(satellite.STAC_SEARCH, json=body, headers={"User-Agent": http.UA}, timeout=60)
        r.raise_for_status()
    except requests.RequestException as e:
        raise RuntimeError(f"STAC window search failed for {center_date}: {e}") from e
    return satellite.scenes_from_stac(r.json())


def crop_hotspot_chip(
    tci_href: str,
    scl_href: str | None,
    bbox: list[float],
    target_res_m: float = 10.0,
    max_dim: int = 640,
):
    """Window-read TCI + SCL COGs warped to EPSG:3857 matching MapLibre image quads."""
    import numpy as np
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import from_bounds
    from rasterio.vrt import WarpedVRT
    from rasterio.warp import transform_bounds

    west, south, east, north = [float(x) for x in bbox]
    mid_lat = (south + north) / 2.0
    merc_res = target_res_m / max(0.2, math.cos(math.radians(mid_lat)))

    env_opts = {
        "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
        "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".tif",
        "AWS_NO_SIGN_REQUEST": "YES",
    }

    with rasterio.Env(**env_opts):
        xmin, ymin, xmax, ymax = transform_bounds("EPSG:4326", "EPSG:3857", west, south, east, north, densify_pts=21)
        width = max(16, int(round((xmax - xmin) / merc_res)))
        height = max(16, int(round((ymax - ymin) / merc_res)))
        if max(width, height) > max_dim:
            scale = max_dim / max(width, height)
            width = max(16, int(round(width * scale)))
            height = max(16, int(round(height * scale)))

        dst_transform = from_bounds(xmin, ymin, xmax, ymax, width, height)

        with rasterio.open(tci_href) as tci_src:
            with WarpedVRT(
                tci_src,
                crs="EPSG:3857",
                transform=dst_transform,
                width=width,
                height=height,
                resampling=Resampling.bilinear,
            ) as vrt:
                tci_chw = vrt.read([1, 2, 3])

        natural = np.transpose(tci_chw, (1, 2, 0)).astype(np.uint8)
        tci_zero = natural.sum(axis=2) == 0

        if scl_href:
            with rasterio.open(scl_href) as scl_src:
                with WarpedVRT(
                    scl_src,
                    crs="EPSG:3857",
                    transform=dst_transform,
                    width=width,
                    height=height,
                    resampling=Resampling.nearest,
                ) as scl_vrt:
                    scl_arr = scl_vrt.read(1)
            stats = scl_cloud_stats(scl_arr, extra_nodata_mask=tci_zero)
        else:
            nodata_pct = round(float(tci_zero.mean() * 100.0), 2)
            stats = {"local_cloud_pct": 0.0 if nodata_pct < 100.0 else 100.0, "nodata_pct": nodata_pct}

    enhanced = enhance_rgb(natural)
    stats["width"] = int(width)
    stats["height"] = int(height)
    return natural, enhanced, stats


def _save_webp(rgb, path: Path, quality: int = 86) -> None:
    from PIL import Image

    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgb, mode="RGB").save(path, format="WEBP", quality=quality, method=6)


def _group_by_date(scenes: list[dict]) -> dict[str, list[dict]]:
    by_day: dict[str, list[dict]] = {}
    for s in scenes:
        day = (s.get("datetime") or "")[:10]
        if not day or not s.get("visual"):
            continue
        by_day.setdefault(day, []).append(s)
    for lst in by_day.values():
        lst.sort(key=lambda x: x.get("cloud") if x.get("cloud") is not None else 999.0)
    return by_day


def _try_crop_day(
    candidates: list[dict],
    bbox: list[float],
    max_local_cloud: float,
    max_nodata: float = 5.0,
):
    for scene in candidates:
        tci_href = scene.get("visual")
        if not tci_href:
            continue
        scl_href = (scene.get("bands") or {}).get("scl")
        try:
            natural, enhanced, stats = crop_hotspot_chip(tci_href, scl_href, bbox)
        except Exception:
            continue
        if stats["nodata_pct"] <= max_nodata and stats["local_cloud_pct"] <= max_local_cloud:
            return scene, natural, enhanced, stats
    return None


def _prune_orphan_chips(chips_root: Path, keep_rel_paths: set[str]) -> None:
    if not chips_root.exists():
        return
    for pattern in ("*.png", "*.webp"):
        for p in chips_root.rglob(pattern):
            rel = p.relative_to(WEB_DATA).as_posix()
            if rel not in keep_rel_paths:
                p.unlink(missing_ok=True)


def _record_chip(
    hid: str,
    day: str,
    scene: dict,
    natural,
    enhanced,
    stats: dict,
    keep_paths: set[str],
    anchor_month: str | None = None,
    anchor_date: str | None = None,
) -> dict:
    nat_name = f"{day}_natural.webp"
    enh_name = f"{day}_enhanced.webp"
    _save_webp(natural, WEB_DATA / "chips" / hid / nat_name)
    _save_webp(enhanced, WEB_DATA / "chips" / hid / enh_name)
    keep_paths.update({f"chips/{hid}/{nat_name}", f"chips/{hid}/{enh_name}"})
    return {
        "date": day,
        "datetime": scene.get("datetime"),
        "scene_id": scene.get("id"),
        "tile_cloud_pct": round(float(scene["cloud"]), 2) if scene.get("cloud") is not None else None,
        "local_cloud_pct": stats["local_cloud_pct"],
        "anchor_month": anchor_month,
        "anchor_date": anchor_date,
        "natural": f"data/chips/{hid}/{nat_name}",
        "enhanced": f"data/chips/{hid}/{enh_name}",
        "source_url": scene.get("visual"),
        "width": stats["width"],
        "height": stats["height"],
    }


def build_chips(
    max_recent: int = 3,
    max_local_cloud: float = 25.0,
    include_anchors: bool = True,
) -> dict:
    """Crop 10 m Sentinel-2 WebP chips for curated hotspots and write web/data/chips.json."""
    hotspots_path = DATA / "curated" / "hotspots.json"
    hotspots = json.loads(hotspots_path.read_text("utf-8"))

    scenes_path = WEB_DATA / "scenes.json"
    if scenes_path.exists():
        recent_scenes = json.loads(scenes_path.read_text("utf-8")).get("scenes", [])
    else:
        recent_scenes = satellite.search_scenes(days=45, max_cloud=35.0)

    recent_by_day = _group_by_date(recent_scenes)
    recent_days = sorted(recent_by_day.keys(), reverse=True)

    anchor_pools: dict[str, dict[str, dict[str, list[dict]]]] = {}
    if include_anchors:
        for h in hotspots:
            hid = h["id"]
            anchor_pools[hid] = {}
            for anchor_month, anchor_date in DPCC_ANCHORS:
                try:
                    found = search_stac_window(h["bbox"], anchor_date, window_days=12, max_cloud=40.0)
                except RuntimeError:
                    found = []
                anchor_pools[hid][anchor_month] = _group_by_date(found)

    out_hotspots: dict[str, dict] = {}
    keep_paths: set[str] = set()

    for h in hotspots:
        hid = h["id"]
        bbox = h["bbox"]
        chosen_by_day: dict[str, dict] = {}

        # 1) Recent cloud-free passes
        recent_picked = 0
        for day in recent_days:
            if recent_picked >= max_recent:
                break
            hit = _try_crop_day(recent_by_day[day], bbox, max_local_cloud=max_local_cloud)
            if not hit:
                continue
            scene, natural, enhanced, stats = hit
            chosen_by_day[day] = _record_chip(hid, day, scene, natural, enhanced, stats, keep_paths)
            recent_picked += 1

        # 2) Closest cloud-free pass around each verified DPCC 2026 anchor date
        if include_anchors:
            for anchor_month, anchor_date in DPCC_ANCHORS:
                target_dt = datetime.fromisoformat(anchor_date)
                by_day = anchor_pools.get(hid, {}).get(anchor_month, {})
                ordered_days = sorted(
                    by_day.keys(),
                    key=lambda d: abs((datetime.fromisoformat(d) - target_dt).days),
                )
                for day in ordered_days:
                    if day in chosen_by_day:
                        chosen_by_day[day]["anchor_month"] = anchor_month
                        chosen_by_day[day]["anchor_date"] = anchor_date
                        break
                    hit = _try_crop_day(by_day[day], bbox, max_local_cloud=max_local_cloud)
                    if not hit:
                        continue
                    scene, natural, enhanced, stats = hit
                    chosen_by_day[day] = _record_chip(
                        hid, day, scene, natural, enhanced, stats, keep_paths,
                        anchor_month=anchor_month, anchor_date=anchor_date,
                    )
                    break

        chips_sorted = sorted(chosen_by_day.values(), key=lambda c: c["date"], reverse=True)
        out_hotspots[hid] = {
            "id": hid,
            "name": h["name"],
            "short_name": h["short_name"],
            "bbox": bbox,
            "coordinates": bbox_to_quad(bbox),
            "stations": h.get("stations", []),
            "focus_camera": h.get("focus_camera"),
            "why": h.get("why"),
            "source_url": h.get("source_url"),
            "chips": chips_sorted,
        }

    _prune_orphan_chips(WEB_DATA / "chips", keep_paths)
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "license": "ESA Copernicus Sentinel-2 L2A (open data, via Element 84 Earth Search STAC)",
        "hotspots": out_hotspots,
    }
    WEB_DATA.mkdir(parents=True, exist_ok=True)
    (WEB_DATA / "chips.json").write_text(json.dumps(payload, indent=2), "utf-8")
    return payload
