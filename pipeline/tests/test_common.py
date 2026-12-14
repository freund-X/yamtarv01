from yamuna_pipeline.parsers.common import normalize_sci, parse_num, month_number


def test_scientific_notation_with_flattened_superscript():
    assert normalize_sci("13× 102") == "1300"
    assert normalize_sci("35×103") == "35000"
    assert normalize_sci("92× 105 16× 106") == "9200000 16000000"


def test_qualifiers_and_footnotes():
    assert parse_num("BDL").flag == "BDL" and parse_num("BDL").value is None
    assert parse_num("BDL#").flag == "BDL"
    n = parse_num("0.3(BDL)")
    assert n.value == 0.3 and n.flag == "BDL"
    n = parse_num("17.1*")
    assert n.value == 17.1 and n.flag == "star"
    assert parse_num("hello") is None
    assert parse_num("<2").value == 2 and parse_num("<2").flag == "lt"


def test_month_names():
    assert month_number("September") == 9
    assert month_number("Sept") == 9
    assert month_number("dec") == 12
