"""Satellite helpers: scene catalogue (STAC), GIBS layer check, and experimental indices.

The viewer streams GIBS tiles straight from NASA. This module adds what a browser cannot do:
list recent low-cloud Sentinel-2 scenes, confirm GIBS layer ids, and compute simple indices.

The indices are experimental and unvalidated against ground truth. Floating vegetation
(water hyacinth) is detectable with Sentinel-2 in published studies; froth detection is not
established, and a bright-pixel test also fires on cloud, sand bars and bridges.
"""
from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

from .. import http
from ..config import WEB_DATA

STAC_SEARCH = "https://earth-search.aws.element84.com/v1/search"
BBOX_DELHI_STRETCH = [77.10, 28.40, 77.45, 28.90]
GIBS_CAPS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/wmts.cgi?SERVICE=WMTS&request=GetCapabilities"
WANTED_LAYERS = [
    "VIIRS_SNPP_CorrectedReflectance_TrueColor",
    "MODIS_Terra_CorrectedReflectance_TrueColor",
    "HLS_S30_Nadir_BRDF_Adjusted_Reflectance",
]


def search_scenes(days: int = 30, max_cloud: float = 40.0, limit: int = 50) -> list[dict]:
    """Recent Sentinel-2 L2A scenes over the Delhi stretch, cloudiest filtered out."""
    end = datetime.now(timezone.utc)
    start = end - timedelta(days=days)
    body = {
        "collections": ["sentinel-2-l2a"], "bbox": BBOX_DELHI_STRETCH, "limit": limit,
        "datetime": f"{start:%Y-%m-%dT%H:%M:%SZ}/{end:%Y-%m-%dT%H:%M:%SZ}",
        "query": {"eo:cloud_cover": {"lt": max_cloud}},
        "sortby": [{"field": "properties.datetime", "direction": "desc"}],
    }
    import requests
    try:
        r = requests.post(STAC_SEARCH, json=body, headers={"User-Agent": http.UA}, timeout=60)
        r.raise_for_status()
    except requests.RequestException as e:
        raise RuntimeError(f"STAC search failed: {e}") from e
    return scenes_from_stac(r.json())


def scenes_from_stac(doc: dict) -> list[dict]:
    out = []
    for f in doc.get("features", []):
        a = f.get("assets", {})
        p = f.get("properties", {})
        out.append({
            "id": f.get("id"), "datetime": p.get("datetime"), "cloud": p.get("eo:cloud_cover"),
            "thumbnail": a.get("thumbnail", {}).get("href"),
            "visual": a.get("visual", {}).get("href"),
            "bands": {k: a[k]["href"] for k in ("red", "green", "blue", "nir", "swir16", "scl") if k in a},
        })
    return out


def write_scenes() -> int:
    scenes = search_scenes()
    WEB_DATA.mkdir(parents=True, exist_ok=True)
    payload = {"generated_at": datetime.now(timezone.utc).isoformat(), "bbox": BBOX_DELHI_STRETCH,
               "scenes": scenes}
    (WEB_DATA / "scenes.json").write_text(json.dumps(payload, indent=2), "utf-8")
    return len(scenes)


# ---- GIBS capabilities check -------------------------------------------------------------

def parse_gibs_capabilities(xml_text: str, wanted: list[str] = WANTED_LAYERS) -> list[dict]:
    """Return one record per wanted layer: found?, formats, tile matrix sets, time-enabled."""
    ns = {"w": "http://www.opengis.net/wmts/1.0", "o": "http://www.opengis.net/ows/1.1"}
    root = ET.fromstring(xml_text)
    found = {}
    for layer in root.iterfind(".//w:Contents/w:Layer", ns):
        ident = layer.findtext("o:Identifier", namespaces=ns)
        if ident in wanted:
            found[ident] = {
                "gibs_layer": ident,
                "formats": [e.text for e in layer.iterfind("w:Format", ns)],
                "tile_matrix_sets": [e.findtext("w:TileMatrixSet", namespaces=ns)
                                     for e in layer.iterfind("w:TileMatrixSetLink", ns)],
                "time_enabled": layer.find("w:Dimension", ns) is not None,
            }
    return [found.get(w, {"gibs_layer": w, "formats": [], "tile_matrix_sets": [], "time_enabled": False})
            for w in wanted]


def check_gibs() -> list[dict]:
    r = http.get(GIBS_CAPS, timeout=90)
    if r is None or r.status_code != 200:
        raise RuntimeError("could not fetch the GIBS capabilities document")
    return parse_gibs_capabilities(r.text)


# ---- experimental indices (pure numpy) ----------------------------------------------------

def ndvi(red, nir):
    import numpy as np
    red, nir = np.asarray(red, float), np.asarray(nir, float)
    return (nir - red) / np.maximum(nir + red, 1e-9)


def ndwi(green, nir):
    import numpy as np
    green, nir = np.asarray(green, float), np.asarray(nir, float)
    return (green - nir) / np.maximum(green + nir, 1e-9)


def floating_vegetation_fraction(red, nir, river_mask, ndvi_min: float = 0.2) -> float:
    """Share of river-mask pixels that look vegetated (candidate water hyacinth mats)."""
    import numpy as np
    mask = np.asarray(river_mask, bool)
    if mask.sum() == 0:
        return float("nan")
    veg = ndvi(red, nir) > ndvi_min
    return float((veg & mask).sum() / mask.sum())


def bright_white_fraction(blue, green, red, nir, river_mask, refl_min: float = 0.25) -> float:
    """Share of river-mask pixels bright in every band: a froth candidate, easily a false alarm."""
    import numpy as np
    mask = np.asarray(river_mask, bool)
    if mask.sum() == 0:
        return float("nan")
    bands = [np.asarray(b, float) for b in (blue, green, red, nir)]
    white = np.logical_and.reduce([b > refl_min for b in bands])
    return float((white & mask).sum() / mask.sum())


def water_mask_from_ndwi_scl(green, nir, scl=None, ndwi_min: float = 0.0):
    """Identify cloud-free open-water pixels using NDWI (> ndwi_min) or Sentinel-2 SCL water (6)."""
    import numpy as np
    w = ndwi(green, nir) > ndwi_min
    if scl is not None:
        scl_arr = np.asarray(scl)
        invalid = np.isin(scl_arr, (0, 1, 3, 8, 9, 10))
        w = (w | (scl_arr == 6)) & (~invalid)
    return w


def swir_filtered_froth_fraction(
    blue, green, red, nir, swir16, river_mask,
    vis_min: float = 0.25, swir_max: float = 0.18,
) -> float:
    """Experimental froth candidate requiring high visible brightness AND low SWIR16 reflectance.

    Dry sandbars, concrete embankments, and bridge decks stay bright in SWIR16 (~1610 nm),
    whereas wet foam/aerated water absorbs strongly in SWIR. Still uncalibrated for public alerts.
    """
    import numpy as np
    mask = np.asarray(river_mask, bool)
    if mask.sum() == 0:
        return float("nan")
    b, g, r, sw = [np.asarray(x, float) for x in (blue, green, red, swir16)]
    cand = (b > vis_min) & (g > vis_min) & (r > vis_min) & (sw < swir_max)
    return float((cand & mask).sum() / mask.sum())


def evaluate_optical_indices(blue, green, red, nir, swir16, scl, river_mask) -> dict[str, float | int]:
    """Compute offline diagnostic metrics comparing naive bright-white vs SWIR-filtered froth & NDVI."""
    import numpy as np
    mask = np.asarray(river_mask, bool)
    if scl is not None:
        scl_arr = np.asarray(scl)
        mask = mask & (~np.isin(scl_arr, (0, 1, 3, 8, 9, 10)))
    valid_px = int(mask.sum())
    if valid_px == 0:
        return {
            "valid_pixels": 0,
            "water_fraction": float("nan"),
            "floating_vegetation_fraction": float("nan"),
            "naive_bright_white_fraction": float("nan"),
            "swir_filtered_froth_fraction": float("nan"),
            "swir_false_alarm_removed": float("nan"),
            "median_ndwi": float("nan"),
            "median_ndvi": float("nan"),
        }

    wmask = water_mask_from_ndwi_scl(green, nir, scl=scl)
    water_frac = float((wmask & mask).sum() / valid_px)
    veg_frac = floating_vegetation_fraction(red, nir, mask)
    naive_white = bright_white_fraction(blue, green, red, nir, mask)
    swir_froth = swir_filtered_froth_fraction(blue, green, red, nir, swir16, mask)
    ndwi_vals = ndwi(green, nir)[mask]
    ndvi_vals = ndvi(red, nir)[mask]
    return {
        "valid_pixels": valid_px,
        "water_fraction": round(water_frac, 4),
        "floating_vegetation_fraction": round(veg_frac, 4),
        "naive_bright_white_fraction": round(naive_white, 4),
        "swir_filtered_froth_fraction": round(swir_froth, 4),
        "swir_false_alarm_removed": round(max(0.0, naive_white - swir_froth), 4),
        "median_ndwi": round(float(np.median(ndwi_vals)), 4),
        "median_ndvi": round(float(np.median(ndvi_vals)), 4),
    }
