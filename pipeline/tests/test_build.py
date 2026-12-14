import csv
import json

import pytest

from yamuna_pipeline import build as B
from yamuna_pipeline import config


@pytest.fixture()
def tmp_repo(tmp_path, monkeypatch):
    repo = tmp_path
    for d in ("seed", "manual", "parsed/cpcb_nwmp_monthly", "curated"):
        (repo / "data" / d).mkdir(parents=True)
    (repo / "web" / "data").mkdir(parents=True)
    real = config.REPO if hasattr(config, "REPO") else None
    from yamuna_pipeline.stations import REPO as REAL
    for n in ("stations", "structures", "river_profile", "satellite_layers"):
        (repo / "data" / "curated" / f"{n}.json").write_text((REAL / "data" / "curated" / f"{n}.json").read_text("utf-8"))
    for mod in (B, config):
        monkeypatch.setattr(mod, "DATA", repo / "data")
        monkeypatch.setattr(mod, "WEB_DATA", repo / "web" / "data")
    monkeypatch.setattr(B, "REPO", repo)
    return repo


def write_csv(path, rows):
    with path.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)


def test_manual_beats_parsed_beats_seed_for_same_key(tmp_repo):
    write_csv(tmp_repo / "data/seed/s.csv", [dict(station_id="palla", month="2025-01", do="1", do_flag="",
              ph="7", bod="10", fc="100", verification="two-reads", source_id="x")])
    (tmp_repo / "data/parsed/cpcb_nwmp_monthly/a.json").write_text(json.dumps({
        "source_id": "x", "file": "a.pdf", "rows": [{"station_id": "palla", "month": "2025-01",
        "values": {"bod": 20}, "flags": {}, "needs_review": False, "raw": "r"}]}))
    write_csv(tmp_repo / "data/manual/m.csv", [dict(station_id="palla", month="2025-01", do="", do_flag="",
              ph="", bod="30", cod="", fc="", source_id="x", source_url="", verified_by="me", note="checked")])
    meta = B.build()
    readings = json.loads((tmp_repo / "web/data/readings.json").read_text())
    assert len(readings) == 1 and readings[0]["bod"] == 30.0 and readings[0]["verification"] == "human"
    assert meta["latest_usable_month"] == "2025-01"


def test_flagged_rows_go_to_review_and_do_not_set_latest(tmp_repo):
    (tmp_repo / "data/parsed/cpcb_nwmp_monthly/a.json").write_text(json.dumps({
        "source_id": "cpcb_nwmp_monthly", "file": "a.pdf", "rows": [
            {"station_id": "palla", "month": "2026-03", "values": {}, "flags": {}, "needs_review": True,
             "problems": ["expected 6 values, found 3"], "raw": "1 1120 YAMUNA AT PALLA 1 2 3"}]}))
    meta = B.build()
    assert meta["needs_review"] == 1 and meta["latest_usable_month"] is None
    assert meta["latest_any_month"] == "2026-03"


def test_bulletins_become_flow_records(tmp_repo):
    (tmp_repo / "data/parsed/delhi_ifc_bulletin").mkdir()
    (tmp_repo / "data/parsed/delhi_ifc_bulletin/b.json").write_text(json.dumps({
        "source_id": "delhi_ifc_bulletin", "file": "b.pdf",
        "bulletin": {"date": "2025-08-20", "hathnikund_cusecs": 29698}}))
    B.build()
    flow = json.loads((tmp_repo / "web/data/flow.json").read_text())
    assert flow[0]["hathnikund_cusecs"] == 29698
