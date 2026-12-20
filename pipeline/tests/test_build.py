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
        "source_url": "https://ifc.delhi.gov.in/20082025.pdf",
        "bulletin": {"date": "2025-08-20", "hathnikund_cusecs": 29698}}))
    B.build()
    flow = json.loads((tmp_repo / "web/data/flow.json").read_text())
    assert flow[0]["hathnikund_cusecs"] == 29698
    assert flow[0]["source_url"] == "https://ifc.delhi.gov.in/20082025.pdf"


def test_needs_review_parsed_row_does_not_clobber_seed(tmp_repo):
    write_csv(tmp_repo / "data/seed/s.csv", [dict(station_id="palla", month="2025-01", do="6.0", do_flag="",
              ph="7.2", bod="3.0", fc="950", verification="two-reads", source_id="x")])
    (tmp_repo / "data/parsed/cpcb_nwmp_monthly/a.json").write_text(json.dumps({
        "source_id": "x", "file": "a.pdf", "source_url": "https://example.org/a.pdf",
        "rows": [{"station_id": "palla", "month": "2025-01", "values": {}, "flags": {},
                  "needs_review": True, "problems": ["truncated"], "raw": "1 1120 PALLA"}]}))
    meta = B.build()
    readings = json.loads((tmp_repo / "web/data/readings.json").read_text())
    assert len(readings) == 1
    assert readings[0]["bod"] == 3.0 and readings[0]["verification"] == "two-reads"
    assert meta["needs_review"] == 1


def test_flow_deduplication_prefers_parsed_over_seed(tmp_repo):
    (tmp_repo / "data/seed/f.flow.json").write_text(json.dumps([
        {"date": "2025-08-20", "hathnikund_cusecs": 29000, "source_id": "delhi_ifc_bulletin", "verification": "excerpt"}
    ]))
    (tmp_repo / "data/parsed/delhi_ifc_bulletin").mkdir()
    (tmp_repo / "data/parsed/delhi_ifc_bulletin/2025-08-20.json").write_text(json.dumps({
        "source_id": "delhi_ifc_bulletin", "file": "2025-08-20.pdf",
        "source_url": "https://ifc.delhi.gov.in/20082025.pdf",
        "bulletin": {"date": "2025-08-20", "hathnikund_cusecs": 29698, "orb_gauge_m": 204.59}}))
    B.build()
    flow = json.loads((tmp_repo / "web/data/flow.json").read_text())
    assert len(flow) == 1
    assert flow[0]["hathnikund_cusecs"] == 29698 and flow[0]["verification"] == "parsed-ok"


def test_source_url_and_extra_manual_fields_preserved(tmp_repo):
    (tmp_repo / "data/parsed/cpcb_nwmp_monthly/a.json").write_text(json.dumps({
        "source_id": "cpcb_nwmp_monthly", "file": "a.pdf", "source_url": "https://cpcb.nic.in/a.pdf",
        "rows": [{"station_id": "palla", "month": "2025-02", "values": {"bod": 4.0}, "flags": {},
                  "needs_review": False, "raw": "r"}]}))
    write_csv(tmp_repo / "data/manual/m.csv", [dict(
        station_id="nizamuddin", month="2025-02", do="0.3", do_flag="BDL", ph="7.3", bod="40",
        cod="120", cond="1100", fc="540000", tc="1600000", tc_flag="gt",
        source_id="dpcc_river_monthly", source_url="https://dpcc.delhi.gov.in/r.pdf",
        verified_by="me", note="verified")])
    B.build()
    readings = {r["station_id"]: r for r in json.loads((tmp_repo / "web/data/readings.json").read_text())}
    assert readings["palla"]["source_url"] == "https://cpcb.nic.in/a.pdf"
    assert readings["nizamuddin"]["cond"] == 1100.0
    assert readings["nizamuddin"]["tc"] == 1600000.0
    assert readings["nizamuddin"]["flags"] == {"do": "BDL", "tc": "gt"}


def test_manual_confirmation_clears_review_queue(tmp_repo):
    (tmp_repo / "data/parsed/dpcc_river_monthly").mkdir()
    (tmp_repo / "data/parsed/dpcc_river_monthly/m.json").write_text(json.dumps({
        "source_id": "dpcc_river_monthly", "file": "m.pdf",
        "rows": [{"station_id": "palla", "month": "2026-03", "values": {}, "flags": {},
                  "needs_review": True, "problems": ["ocr bad"], "raw": "Palla"}]}))
    write_csv(tmp_repo / "data/manual/m.csv", [dict(
        station_id="palla", month="2026-03", do="4", do_flag="", ph="7.4", bod="2.0",
        cod="10", fc="3200", source_id="dpcc_river_monthly", source_url="https://dpcc.delhi.gov.in/m.pdf",
        verified_by="me", note="verified")])
    meta = B.build()
    assert meta["needs_review"] == 0
    assert meta["latest_usable_month"] == "2026-03"


def test_curated_gaps_copied_when_present(tmp_repo):
    sample = {"report_month": "2026-09", "drains": [{"id": "najafgarh_drain", "bod": 62}], "stps": []}
    (tmp_repo / "data/curated/gaps.json").write_text(json.dumps(sample), encoding="utf-8")
    B.build()
    out = json.loads((tmp_repo / "web/data/gaps.json").read_text("utf-8"))
    assert out["report_month"] == "2026-09"
    assert out["drains"][0]["id"] == "najafgarh_drain"


def test_real_curated_and_verified_data_completeness():
    from yamuna_pipeline import qa
    from yamuna_pipeline.stations import REPO as REAL

    # 1. All 23 Lok Sabha 2025 rows double-checked
    with (REAL / "data/seed/lok_sabha_2025_nwmp.csv").open(encoding="utf-8") as f:
        seed_rows = list(csv.DictReader(f))
    assert len(seed_rows) == 23
    assert all(r["verification"] == "two-reads" for r in seed_rows)

    # 2. All 9 DPCC 2026 months visually verified & pass QA plausibility ranges
    with (REAL / "data/manual/dpcc_2026_verified.csv").open(encoding="utf-8") as f:
        dpcc_rows = list(csv.DictReader(f))
    months = sorted({r["month"] for r in dpcc_rows})
    assert months == [f"2026-{m:02d}" for m in range(1, 10)]
    for r in dpcc_rows:
        assert r["source_url"].startswith("https://dpcc.delhi.gov.in/")
        vals = {k: float(r[k]) for k in ("do", "ph", "bod", "cod", "fc", "nh4n", "po4") if r.get(k)}
        assert qa.check(vals) == [], f"QA failed for {r['station_id']} {r['month']}: {vals}"

    # 3. Every STP in gaps.json links to a mapped STP structure with coords_source
    structs = {s["id"]: s for s in json.loads((REAL / "data/curated/structures.json").read_text("utf-8"))["structures"]}
    gaps = json.loads((REAL / "data/curated/gaps.json").read_text("utf-8"))
    for stp in gaps["stps"]:
        sid = stp.get("structure_id")
        assert sid in structs, f"Unlinked STP in gaps.json: {stp['id']}"
        assert structs[sid]["lat"] is not None and structs[sid]["lon"] is not None
        assert structs[sid].get("coords_source")

    # 4. Curated ritual_waste.json covers Delhi 22 km bridges/ghats with mandatory dated public source URLs
    stations = {s["id"] for s in json.loads((REAL / "data/curated/stations.json").read_text("utf-8"))}
    rw = json.loads((REAL / "data/curated/ritual_waste.json").read_text("utf-8"))
    assert len(rw["sites"]) >= 7
    assert len(rw["rules"]) >= 3
    assert rw["enforcement_gap"]["source_url"].startswith("https://")
    assert rw["solution_brief"]["why_current_measures_fail"] and rw["solution_brief"]["ritual_first_direction"]
    for site in rw["sites"]:
        assert site["station_id"] in stations, f"Unknown station_id on ritual site: {site['id']}"
        assert 28.50 <= site["lat"] <= 28.75 and 77.20 <= site["lon"] <= 77.35, f"Out-of-corridor coords: {site['id']}"
        assert site["coords_source"]
        assert site["source_url"].startswith("https://")
        assert site["source_date"]
    for rule in rw["rules"]:
        assert rule["source_url"].startswith("https://") and rule["date"]


def test_curated_ritual_waste_copied_when_present(tmp_repo):
    sample = {"schema_version": 1, "sites": [{"id": "ito_vikas_marg_bridge", "name": "ITO Bridge"}]}
    (tmp_repo / "data/curated/ritual_waste.json").write_text(json.dumps(sample), encoding="utf-8")
    B.build()
    out = json.loads((tmp_repo / "web/data/ritual_waste.json").read_text("utf-8"))
    assert out["sites"][0]["id"] == "ito_vikas_marg_bridge"
