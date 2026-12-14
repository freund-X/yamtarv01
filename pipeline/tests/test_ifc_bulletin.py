from pathlib import Path

from yamuna_pipeline.parsers import ifc_bulletin

FIX = Path(__file__).parent / "fixtures"


def p(name):
    return ifc_bulletin.parse_text((FIX / name).read_text("utf-8"))


def test_2025_bulletin_hathnikund_and_orb():
    r = p("ifc_2025_08_20_excerpt.txt")
    assert r["date"] == "2025-08-20"
    assert r["hathnikund_cusecs"] == 29698  # not the 'Max in 24 hrs' figure, not a warning level
    assert r["orb_gauge_m"] == 204.59


def test_okhla_and_najafgarh_regulators_with_dash():
    r = p("ifc_2022_08_12_excerpt.txt")
    assert (r["okhla_us_m"], r["okhla_ds_m"], r["okhla_cusecs"]) == (201.30, 196.50, 23393)
    assert len(r["dhansa"]) == 3
    new = [d for d in r["dhansa"] if d["regulator"] == "New"][0]
    assert new["ds_m"] is None and new["cusecs"] == 1555


def test_2020_layout_and_ocr_zero():
    r = p("ifc_2020_07_16_excerpt.txt")
    assert r["date"] == "2020-07-16"          # 'ON' was OCR'd as '0N'
    assert r["orb_gauge_m"] == 202.72
    assert (r["wazirabad_us_m"], r["wazirabad_cusecs"]) == (202.23, 2174)
    assert r["okhla_cusecs"] == 354


def test_empty_text_gives_empty_result():
    assert ifc_bulletin.parse_text("nothing useful") == {}
