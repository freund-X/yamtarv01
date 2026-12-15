import numpy as np

from yamuna_pipeline.sources import automatic_wqm as A
from yamuna_pipeline.sources import satellite as S


def test_discover_finds_only_monitoring_links():
    html = ('<a href="/water/auto.php">Automatic Water quality Monitoring Data</a>'
            '<a href="/about">About us</a><a href="https://x.org/RTWQMS/data.csv">Download</a>')
    links = A.extract_links(html, "https://cpcb.nic.in/page/")
    assert [l["url"] for l in links] == ["https://cpcb.nic.in/water/auto.php", "https://x.org/RTWQMS/data.csv"]


def test_format_guess():
    assert A.guess_format("application/json", b"{}", "u") == "json"
    assert A.guess_format("text/plain", b"a,b\n1,2", "https://x/y.csv") == "csv"
    assert A.guess_format("application/octet-stream", b"%PDF-1.4", "u") == "pdf"
    assert A.guess_format("text/html", b"<!DOCTYPE html>", "u") == "html"


def test_adapter_interface_is_explicitly_unimplemented():
    try:
        A.Adapter().fetch_latest()
    except NotImplementedError as e:
        assert "SECOND_SWEEP" in str(e)
    else:
        raise AssertionError("expected NotImplementedError")


def test_indices_on_synthetic_pixels():
    red = np.array([[0.05, 0.05], [0.04, 0.30]])
    nir = np.array([[0.04, 0.35], [0.03, 0.32]])
    mask = np.array([[True, True], [True, False]])
    assert abs(S.floating_vegetation_fraction(red, nir, mask) - 1 / 3) < 1e-9
    assert np.isnan(S.floating_vegetation_fraction(red, nir, np.zeros((2, 2), bool)))
    b = np.array([[0.4, 0.05]]); g = np.array([[0.4, 0.05]]); r = np.array([[0.4, 0.05]]); n = np.array([[0.3, 0.02]])
    assert S.bright_white_fraction(b, g, r, n, np.array([[True, True]])) == 0.5
    assert S.ndwi(np.array([0.3]), np.array([0.1]))[0] > 0.4


def test_swir_filtered_froth_rejects_bright_dry_sandbar():
    # Pixel 0: wet foam (bright VIS, low SWIR16); Pixel 1: dry sandbar/bridge (bright VIS, high SWIR16); Pixel 2: dark water
    b = np.array([[0.35, 0.38, 0.06]])
    g = np.array([[0.34, 0.36, 0.07]])
    r = np.array([[0.33, 0.35, 0.05]])
    n = np.array([[0.30, 0.34, 0.04]])
    sw = np.array([[0.10, 0.32, 0.03]])
    scl = np.array([[6, 5, 6]], dtype=np.uint8)
    mask = np.array([[True, True, True]])

    diag = S.evaluate_optical_indices(b, g, r, n, sw, scl, mask)
    assert diag["valid_pixels"] == 3
    assert abs(diag["naive_bright_white_fraction"] - 2 / 3) < 1e-3
    assert abs(diag["swir_filtered_froth_fraction"] - 1 / 3) < 1e-3
    assert abs(diag["swir_false_alarm_removed"] - 1 / 3) < 1e-3


def test_gibs_capabilities_parse_on_wmts_shaped_xml():
    xml = """<Capabilities xmlns="http://www.opengis.net/wmts/1.0" xmlns:ows="http://www.opengis.net/ows/1.1">
      <Contents>
        <Layer><ows:Identifier>VIIRS_SNPP_CorrectedReflectance_TrueColor</ows:Identifier>
          <Format>image/jpeg</Format>
          <TileMatrixSetLink><TileMatrixSet>GoogleMapsCompatible_Level9</TileMatrixSet></TileMatrixSetLink>
          <Dimension><ows:Identifier>Time</ows:Identifier></Dimension></Layer>
        <Layer><ows:Identifier>Something_Else</ows:Identifier><Format>image/png</Format></Layer>
      </Contents></Capabilities>"""
    out = {x["gibs_layer"]: x for x in S.parse_gibs_capabilities(xml)}
    v = out["VIIRS_SNPP_CorrectedReflectance_TrueColor"]
    assert v["formats"] == ["image/jpeg"] and v["time_enabled"] and v["tile_matrix_sets"] == ["GoogleMapsCompatible_Level9"]
    assert out["HLS_S30_Nadir_BRDF_Adjusted_Reflectance"]["formats"] == []


def test_stac_scene_mapping():
    doc = {"features": [{"id": "S2A_X", "properties": {"datetime": "2026-12-01T05:30:00Z", "eo:cloud_cover": 3.2},
                         "assets": {"thumbnail": {"href": "t.jpg"}, "visual": {"href": "v.tif"},
                                    "red": {"href": "r.tif"}, "nir": {"href": "n.tif"}}}]}
    s = S.scenes_from_stac(doc)[0]
    assert s["cloud"] == 3.2 and s["bands"] == {"red": "r.tif", "nir": "n.tif"}


def test_cpcb_rtwqms_adapter_parses_real_excerpt():
    import json
    from pathlib import Path
    raw = json.loads((Path(__file__).parent / "fixtures" / "cpcb_rtwqms_excerpt.json").read_text("utf-8"))
    rows = A.CpcbRtwqmsAdapter.parse_payload(raw)
    stns = {r["station_id"] for r in rows}
    # Yamuna-basin stations kept; Ganga/Bihar station BH72 excluded
    assert "mohana_sonipat" in stns
    assert all(r["station_no"] != "BH72" for r in rows)
    assert all(r["method"] == "online-sensor" and r["source_id"] == "cpcb_automatic_wqm" for r in rows)
    mohana_bod = next(r for r in rows if r["station_id"] == "mohana_sonipat" and r["param"] == "bod")
    assert mohana_bod["value"] == 2.92 and mohana_bod["unit"] == "mg/L"
