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
