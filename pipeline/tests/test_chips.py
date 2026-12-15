import json

import numpy as np
import pytest
import rasterio
from rasterio.transform import from_bounds
from rasterio.warp import transform_bounds

from yamuna_pipeline import build as B
from yamuna_pipeline import config
from yamuna_pipeline.sources import chips as C


def test_bbox_to_quad_clockwise_corners():
    quad = C.bbox_to_quad([77.2, 28.5, 77.3, 28.6])
    assert quad == [[77.2, 28.6], [77.3, 28.6], [77.3, 28.5], [77.2, 28.5]]


def test_scl_cloud_stats():
    scl = np.array([
        [6, 6, 8, 9],
        [4, 3, 0, 1],
    ], dtype=np.uint8)
    stats = C.scl_cloud_stats(scl)
    # 2 nodata pixels (0, 1) out of 8 => 25.0%
    assert stats["nodata_pct"] == 25.0
    # 3 cloudy pixels (8, 9, 3) out of 6 valid => 50.0%
    assert stats["local_cloud_pct"] == 50.0

    extra = np.array([
        [True, False, False, False],
        [False, False, False, False],
    ])
    stats2 = C.scl_cloud_stats(scl, extra_nodata_mask=extra)
    assert stats2["nodata_pct"] == 37.5
    assert stats2["local_cloud_pct"] == 60.0


def test_enhance_rgb_stretches_and_preserves_nodata():
    rgb = np.zeros((4, 4, 3), dtype=np.uint8)
    # Dark water & brighter bank in bottom-right 3x4, keeping top row black nodata
    rgb[1:, :, 0] = 20
    rgb[1:, :, 1] = 30
    rgb[1:, :, 2] = 25
    rgb[3, 3] = [80, 95, 90]

    out = C.enhance_rgb(rgb, low_pct=5.0, high_pct=95.0)
    assert out.shape == rgb.shape and out.dtype == np.uint8
    assert np.all(out[0, :] == 0)  # black margin stays zero
    assert out[3, 3, 1] > rgb[3, 3, 1]  # brighter pixel stretched upward


def _write_synthetic_utm_scene(tmp_path, bbox):
    west, south, east, north = bbox
    # Pad slightly so the crop lies completely inside the UTM raster
    utm_bounds = transform_bounds("EPSG:4326", "EPSG:32643", west - 0.01, south - 0.01, east + 0.01, north + 0.01)
    w, h = 128, 128
    transform = from_bounds(*utm_bounds, w, h)

    tci_path = tmp_path / "TCI.tif"
    scl_path = tmp_path / "SCL.tif"

    rgb = np.full((3, h, w), 45, dtype=np.uint8)
    rgb[1, 40:80, 40:80] = 110  # bright feature
    with rasterio.open(
        tci_path, "w", driver="GTiff", height=h, width=w, count=3,
        dtype="uint8", crs="EPSG:32643", transform=transform,
    ) as dst:
        dst.write(rgb)

    scl = np.full((h, w), 6, dtype=np.uint8)  # water
    scl[:h // 4, :] = 8  # top quarter cloudy (~25%)
    with rasterio.open(
        scl_path, "w", driver="GTiff", height=h, width=w, count=1,
        dtype="uint8", crs="EPSG:32643", transform=transform,
    ) as dst:
        dst.write(scl, 1)

    return str(tci_path), str(scl_path)


def test_crop_hotspot_chip_on_local_utm_geotiff(tmp_path):
    bbox = [77.294, 28.526, 77.334, 28.562]
    tci_path, scl_path = _write_synthetic_utm_scene(tmp_path, bbox)

    nat, enh, stats = C.crop_hotspot_chip(tci_path, scl_path, bbox, target_res_m=20.0)
    assert nat.shape == enh.shape
    assert nat.ndim == 3 and nat.shape[2] == 3
    assert stats["width"] > 100 and stats["height"] > 100
    assert stats["nodata_pct"] == 0.0
    assert 5.0 <= stats["local_cloud_pct"] <= 35.0


def test_build_copies_hotspots_when_present(tmp_path, monkeypatch):
    repo = tmp_path
    for d in ("seed", "manual", "parsed/cpcb_nwmp_monthly", "curated"):
        (repo / "data" / d).mkdir(parents=True)
    (repo / "web" / "data").mkdir(parents=True)
    from yamuna_pipeline.stations import REPO as REAL
    for n in ("stations", "structures", "river_profile", "satellite_layers", "hotspots", "visual_evidence"):
        (repo / "data" / "curated" / f"{n}.json").write_text((REAL / "data" / "curated" / f"{n}.json").read_text("utf-8"), encoding="utf-8")
    for mod in (B, config):
        monkeypatch.setattr(mod, "DATA", repo / "data")
        monkeypatch.setattr(mod, "WEB_DATA", repo / "web" / "data")
    monkeypatch.setattr(B, "REPO", repo)

    B.build()
    out = json.loads((repo / "web/data/hotspots.json").read_text("utf-8"))
    assert len(out) == 3
    assert {h["id"] for h in out} == {"wazirabad_najafgarh", "ito_nizamuddin", "okhla_kalindi_kunj"}
    ev = json.loads((repo / "web/data/visual_evidence.json").read_text("utf-8"))
    assert len(ev["items"]) >= 5
    assert all(it.get("date") and it.get("source_url") for it in ev["items"])
    assert all(it.get("license") for it in ev["items"] if it.get("image_url"))


def test_build_chips_offline_and_prunes_orphans(tmp_path, monkeypatch):
    repo = tmp_path
    (repo / "data" / "curated").mkdir(parents=True)
    (repo / "web" / "data" / "chips" / "okhla_kalindi_kunj").mkdir(parents=True)
    for mod in (C, config):
        monkeypatch.setattr(mod, "DATA", repo / "data")
        monkeypatch.setattr(mod, "WEB_DATA", repo / "web" / "data")

    bbox = [77.294, 28.526, 77.334, 28.562]
    (repo / "data" / "curated" / "hotspots.json").write_text(json.dumps([{
        "id": "okhla_kalindi_kunj",
        "name": "Okhla Barrage",
        "short_name": "Okhla",
        "bbox": bbox,
        "stations": ["okhla_barrage"],
        "focus_camera": {"center": [77.313, 28.545], "zoom": 13.8, "pitch": 48, "bearing": 125},
        "why": "Foam hotspot",
    }]), encoding="utf-8")

    tci_path, scl_path = _write_synthetic_utm_scene(tmp_path, bbox)
    (repo / "web" / "data" / "scenes.json").write_text(json.dumps({
        "scenes": [{
            "id": "S2B_TEST_20261214",
            "datetime": "2026-12-14T05:41:08Z",
            "cloud": 1.0,
            "visual": tci_path,
            "bands": {"scl": scl_path},
        }]
    }), encoding="utf-8")

    orphan_png = repo / "web" / "data" / "chips" / "okhla_kalindi_kunj" / "1999-01-01_natural.png"
    orphan_webp = repo / "web" / "data" / "chips" / "okhla_kalindi_kunj" / "1999-01-01_natural.webp"
    orphan_png.write_bytes(b"stale")
    orphan_webp.write_bytes(b"stale")

    doc = C.build_chips(max_recent=1, max_local_cloud=40.0, include_anchors=False)
    manifest = json.loads((repo / "web" / "data" / "chips.json").read_text("utf-8"))
    chips = manifest["hotspots"]["okhla_kalindi_kunj"]["chips"]
    assert len(chips) == 1
    assert chips[0]["date"] == "2026-12-14"
    assert chips[0]["natural"].endswith(".webp") and chips[0]["enhanced"].endswith(".webp")
    assert (repo / "web" / chips[0]["natural"]).exists()
    assert (repo / "web" / chips[0]["enhanced"]).exists()
    assert not orphan_png.exists() and not orphan_webp.exists()
    assert len(doc["hotspots"]["okhla_kalindi_kunj"]["chips"]) == 1
