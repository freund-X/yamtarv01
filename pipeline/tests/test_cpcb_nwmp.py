from pathlib import Path

from yamuna_pipeline.parsers import cpcb_nwmp

FIX = Path(__file__).parent / "fixtures"


def read(name):
    return (FIX / name).read_text("utf-8")


def test_three_unlabelled_blocks_get_months_from_filename():
    months = cpcb_nwmp.months_from_filename("WQD_oct-dec_2020.pdf")
    assert months == ["2020-10", "2020-11", "2020-12"]
    rows = cpcb_nwmp.parse_text(read("nwmp_oct_dec_2020_excerpt.txt"), fallback_months=months)
    palla = [r for r in rows if r.station_id == "palla"]
    assert [r.month for r in palla] == months
    oct_ = palla[0]
    assert oct_.values == {"do": 8.7, "ph": 8.1, "cond": 468.0, "bod": 3.0, "fc": 77.0, "tc": 330.0}
    assert not oct_.needs_review


def test_nizamuddin_scientific_counts_and_bdl():
    rows = cpcb_nwmp.parse_text(read("nwmp_oct_dec_2020_excerpt.txt"),
                                cpcb_nwmp.months_from_filename("WQD_oct-dec_2020.pdf"))
    niz = [r for r in rows if r.station_id == "nizamuddin"]
    assert niz[0].values["fc"] == 2_200_000 and niz[0].values["do"] is None
    assert niz[0].flags["do"] == "BDL"
    assert niz[2].values["do"] == 0.3 and niz[2].values["tc"] == 16_000_000


def test_truncated_row_is_flagged_not_guessed():
    rows = cpcb_nwmp.parse_text(read("nwmp_oct_dec_2020_excerpt.txt"))
    okhla = [r for r in rows if r.code == "1375"]
    assert okhla and all(r.needs_review for r in okhla)
    assert all(r.values == {} for r in okhla)


def test_month_headers_and_footnote_star():
    rows = cpcb_nwmp.parse_text(read("nwmp_mar_sep_2020_excerpt.txt"))
    by = {(r.month, r.station_id): r for r in rows}
    assert by[("2020-03", "palla")].values["do"] == 17.1
    assert by[("2020-03", "palla")].flags["do"] == "star"
    assert by[("2020-03", "palla")].values["fc"] == 1300.0
    agra = by[("2020-06", "agra_canal_madanpur")]
    assert agra.values["bod"] == 16.0 and agra.values["fc"] == 2_100_000
    # September row has only three cells: flagged
    assert by[("2020-09", "palla")].needs_review


def test_months_from_filename_edge_cases():
    f = cpcb_nwmp.months_from_filename
    assert f("WQD_dec-feb_2020.pdf") == ["2019-12", "2020-01", "2020-02"]
    assert f("WQD_july-sept_2019.pdf") == ["2019-07", "2019-08", "2019-09"]
    assert f("something_else.pdf") is None
