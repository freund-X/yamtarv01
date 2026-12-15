import json
from pathlib import Path

from yamuna_pipeline.sources import wayback as W


def test_latlon_to_tile_okhla_z15():
    x, y = W.latlon_to_tile(28.545, 77.313, 15)
    assert (x, y) == (23421, 13671)


def test_parse_wayback_config_real_excerpt():
    raw = json.loads((Path(__file__).parent / "fixtures" / "wayback_config_excerpt.json").read_text("utf-8"))
    releases = W.parse_wayback_config(raw)
    assert [r["release_num"] for r in releases] == [63116, 64001, 52304]
    assert releases[0]["release_date"] == "2026-09-24"
    assert releases[0]["tile_url"].endswith("/tile/63116/{z}/{y}/{x}")
    assert releases[0]["item_url"] == "https://www.arcgis.com/home/item.html?id=73f0f8f7c4a54695b30b32337ef40001"


def test_extract_metadata_attrs():
    # 2025-10-13T00:00:00Z in epoch ms = 1760313600000
    payload = {
        "features": [{
            "attributes": {
                "SRC_DATE2": 1760313600000,
                "SRC_RES": 0.46000001,
                "SRC_DESC": "GE01",
                "NICE_NAME": "Vivid Advanced",
            }
        }]
    }
    meta = W.extract_metadata_attrs(payload)
    assert meta == {
        "acquisition_date": "2025-10-13",
        "resolution_m": 0.46,
        "sensor": "GE01",
        "product": "Vivid Advanced",
    }
    assert W.extract_metadata_attrs({"features": []}) == {}


def test_dedupe_snapshots_keeps_newest_release_per_acquisition_date():
    snaps = [
        {"release_num": 52304, "release_date": "2025-09-04", "acquisition_date": "2025-01-22", "tile_size": 19755},
        {"release_num": 64001, "release_date": "2026-02-26", "acquisition_date": "2025-01-22", "tile_size": 18192},
        {"release_num": 63116, "release_date": "2026-09-24", "acquisition_date": "2025-10-13", "tile_size": 14221},
        {"release_num": 10, "release_date": "2014-02-20", "acquisition_date": None, "tile_size": 19045},
    ]
    out = W.dedupe_snapshots(snaps)
    assert [s["release_num"] for s in out] == [63116, 64001, 10]
