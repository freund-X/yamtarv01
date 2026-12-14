"""Number and text helpers shared by the PDF parsers.

Indian government PDFs write counts as "13× 102" (13 x 10^2, with the
superscript flattened), mark values below the detection limit as BDL, and
sometimes leave footnote stars on numbers. This module turns those into
floats plus a flag, and never invents a value when a cell is unreadable.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

_SCI = re.compile(r"(\d+(?:\.\d+)?)\s*[×xX]\s*10\s*\^?\s*(\d{1,2})(?!\d)")
_QUALIFIERS = {"BDL", "ND", "NIL", "NA", "N/A", "-", "--", "—"}
_NUM = re.compile(r"^[<>]?\d+(?:\.\d+)?$")

MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dec": 12,
}


def month_number(name: str) -> int | None:
    """'September' / 'Sept' / 'sep' -> 9."""
    key = name.strip().lower()[:4]
    if key in MONTHS:
        return MONTHS[key]
    return MONTHS.get(key[:3])


def normalize_sci(text: str) -> str:
    """Rewrite '13× 102' as '1300' and '92× 105' as '9200000'."""
    def repl(m: re.Match) -> str:
        return str(int(round(float(m.group(1)) * 10 ** int(m.group(2)))))
    return _SCI.sub(repl, text)


@dataclass
class Num:
    value: float | None
    flag: str | None = None  # BDL, ND, NIL, NA, star, lt, gt

    def as_dict(self) -> dict:
        return {"value": self.value, "flag": self.flag}


def parse_num(token: str) -> Num | None:
    """Parse one cell. Returns None when the token is not a value or qualifier."""
    t = token.strip().strip(",;|")
    if not t:
        return None
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*\(?\s*(BDL|ND)\s*\)?", t, re.I)
    if m:
        return Num(float(m.group(1)), m.group(2).upper())
    flag = None
    base = t
    if base[-1] in "*#" and len(base) > 1:
        flag = "star" if base[-1] == "*" else None
        base = base.rstrip("*#")
    up = base.upper()
    if up in _QUALIFIERS:
        return Num(None, "NA" if up in {"N/A", "-", "--", "—"} else up)
    if _NUM.match(base):
        if base[0] == "<":
            return Num(float(base[1:]), "lt")
        if base[0] == ">":
            return Num(float(base[1:]), "gt")
        return Num(float(base), flag)
    return None


def is_value_token(token: str) -> bool:
    return parse_num(token) is not None
