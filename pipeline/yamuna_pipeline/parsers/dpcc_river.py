"""Parser for DPCC 'Water quality status of river Yamuna' monthly reports.

Reality check: these PDFs are scanned images with an OCR layer, and the OCR is poor
(skewed rows, 'o' for '0', the column order differs between reports). So this parser
is deliberately conservative:

  * it reads the sampling date and the header column order from the text,
  * it only emits a value when a station row holds exactly as many numeric cells as the
    header has columns,
  * anything else is emitted with needs_review=True and the raw line, so a person can
    confirm it in data/manual/ (see docs/REVIEW.md). Manual rows always win in `build`.
"""
from __future__ import annotations

import re

from .common import normalize_sci, parse_num
from ..stations import match_station
from .. import qa

_DATE = re.compile(r"DATE\s+OF\s+SAMPLING\s*[:;.]?\s*(\d{2})\s*[.\-/]\s*(\d{2})\s*[.\-/]\s*(\d{4})", re.I)
_HEADER_TOKENS = [
    ("ph", re.compile(r"\bpH\b", re.I)),
    ("bod", re.compile(r"\bBOD\b", re.I)),
    ("cod", re.compile(r"\bCOD\b", re.I)),
    ("do", re.compile(r"\bDO\b")),
    ("fc", re.compile(r"F[ae]+c?[ae]?l?\s*Coliform|\bFC\b", re.I)),
]
DEFAULT_ORDER = ["ph", "bod", "cod", "do", "fc"]


def detect_column_order(text: str) -> tuple[list[str], bool]:
    """Return (order, guessed). Looks for the header words and sorts by position."""
    positions = []
    for key, rx in _HEADER_TOKENS:
        m = rx.search(text)
        if m:
            positions.append((m.start(), key))
    positions.sort()
    order = [k for _, k in positions]
    if len(order) >= 4:
        return order, False
    return DEFAULT_ORDER, True


def _fix_ocr(tok: str) -> str:
    """Repair common OCR slips inside numbers: '3.o' -> '3.0', 'l2' -> '12'."""
    if re.fullmatch(r"[0-9.OolI|]+", tok) and re.search(r"\d", tok):
        return tok.translate(str.maketrans({"O": "0", "o": "0", "l": "1", "I": "1", "|": "1"}))
    return tok


def parse_text(text: str) -> dict:
    out: dict = {"date": None, "column_order": None, "column_order_guessed": None, "rows": []}
    m = _DATE.search(text)
    if m:
        d, mo, y = m.groups()
        out["date"] = f"{y}-{mo}-{d}"
    order, guessed = detect_column_order(text)
    out["column_order"], out["column_order_guessed"] = order, guessed

    seen = set()
    for line in text.splitlines():
        sid = match_station(line)
        if sid is None or sid in seen:
            continue
        cleaned = normalize_sci(line)
        # Numeric cells that follow the station name on this line.
        tail = re.split(r"(?i)palla|wazir\s*abad|isbt|\bito\b|nizam\w*|okhla|agra\s*canal|asgar\w*|bridge|barrage|village",
                        cleaned)[-1]
        cells = [parse_num(_fix_ocr(t)) for t in tail.split()]
        cells = [c for c in cells if c is not None]
        row = {"station_id": sid, "raw": line.strip(), "values": {}, "flags": {},
               "needs_review": True, "problems": []}
        if len(cells) == len(order):
            for key, num in zip(order, cells):
                row["values"][key] = num.value
                if num.flag:
                    row["flags"][key] = num.flag
            row["problems"] = qa.check(row["values"])
            row["needs_review"] = bool(row["problems"]) or guessed
            if guessed:
                row["problems"].append("column order guessed, confirm against the PDF header")
        else:
            row["problems"].append(f"expected {len(order)} cells, found {len(cells)}")
        seen.add(sid)
        out["rows"].append(row)
    return out
