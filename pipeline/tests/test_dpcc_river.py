from pathlib import Path

from yamuna_pipeline.parsers import dpcc_river

TEXT = (Path(__file__).parent / "fixtures" / "dpcc_2026_03_header_synthetic_rows.txt").read_text("utf-8")


def test_date_and_column_order_from_real_header():
    r = dpcc_river.parse_text(TEXT)
    assert r["date"] == "2026-03-09"
    assert r["column_order"] == ["ph", "bod", "cod", "do", "fc"]
    assert r["column_order_guessed"] is False


def test_complete_rows_parse_and_ocr_slip_is_repaired():
    rows = {x["station_id"]: x for x in dpcc_river.parse_text(TEXT)["rows"]}
    assert rows["palla"]["values"] == {"ph": 7.4, "bod": 3.0, "cod": 14.0, "do": 6.2, "fc": 3200.0}
    assert not rows["palla"]["needs_review"]
    assert rows["isbt"]["values"]["do"] is None and rows["isbt"]["flags"]["do"] == "NIL"


def test_short_row_is_flagged_and_has_no_values():
    rows = {x["station_id"]: x for x in dpcc_river.parse_text(TEXT)["rows"]}
    assert rows["ito"]["needs_review"] and rows["ito"]["values"] == {}


def test_missing_header_guesses_and_says_so():
    r = dpcc_river.parse_text("Palla 7.4 3 14 6.2 3200")
    assert r["column_order_guessed"] is True
    assert r["rows"][0]["needs_review"]
