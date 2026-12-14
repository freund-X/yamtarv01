"""Parser for CPCB 'Yamuna in Delhi' monthly tables (cpcb.nic.in/NGTMC/WQD_*.pdf).

Rows look like:
    1 1120 YAMUNA AT PALLA 17.1* 8.7 665 7.9 13× 102 35×103
    S.No, station code, name, DO, pH, conductivity, BOD, faecal coliform, total coliform
Each table is preceded by 'WATER QUALITY OF RIVER YAMUNA IN DELHI (May, 2020)' in most
files. Older multi-month files omit that line; callers can pass `fallback_months`.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field, asdict

from .common import is_value_token, month_number, normalize_sci, parse_num
from ..stations import match_station
from .. import qa

ROW_START = re.compile(r"^\s*(?P<sno>\d{1,2})\s+(?P<code>\d{3,4})(?:\s+(?P<rest>\S.*))?\s*$")
BLOCK_HDR = re.compile(
    r"WATER\s+QUALITY\s+OF\s+RIVER\s+YAMUNA\s+IN\s+DELHI\s*\(\s*(?P<mon>[A-Za-z]+)\s*[,.]?\s*(?P<yr>\d{4})\s*\)",
    re.I,
)
COLUMNS = ["do", "ph", "cond", "bod", "fc", "tc"]


@dataclass
class NwmpRow:
    month: str | None
    sno: int
    code: str
    name: str
    station_id: str | None
    values: dict = field(default_factory=dict)
    flags: dict = field(default_factory=dict)
    needs_review: bool = False
    problems: list = field(default_factory=list)
    raw: str = ""

    def as_dict(self) -> dict:
        d = asdict(self)
        return d


def _split_row(joined: str) -> tuple[str, list[str]]:
    """Split 'NAME ... v1 v2 v3 v4 v5 v6' into (name, six trailing value tokens)."""
    tokens = normalize_sci(joined).split()
    vals: list[str] = []
    while tokens and len(vals) < len(COLUMNS) and is_value_token(tokens[-1]):
        vals.append(tokens.pop())
    vals.reverse()
    return " ".join(tokens), vals


def parse_text(text: str, fallback_months: list[str] | None = None) -> list[NwmpRow]:
    """Parse extracted PDF text into rows. Never guesses a missing value."""
    lines = text.splitlines()
    rows: list[NwmpRow] = []
    month: str | None = None
    block_idx = -1
    i = 0
    seen_in_block: set[str] = set()
    while i < len(lines):
        line = lines[i]
        h = BLOCK_HDR.search(line)
        if h:
            n = month_number(h.group("mon"))
            month = f"{h.group('yr')}-{n:02d}" if n else None
            block_idx += 1
            seen_in_block = set()
            i += 1
            continue
        m = ROW_START.match(line)
        if m:
            sno, code = int(m.group("sno")), m.group("code")
            # S.No 1 starts a new table when there is no month header line.
            if sno == 1 and not h and (block_idx < 0 or seen_in_block):
                if not _recent_header(lines, i):
                    block_idx += 1
                    seen_in_block = set()
                    month = None
            joined = m.group("rest") or ""
            j = i + 1
            # A wrapped name or wrapped values continue on the next lines.
            while j < len(lines) and j < i + 4 and not ROW_START.match(lines[j]) \
                    and not BLOCK_HDR.search(lines[j]) and lines[j].strip():
                joined += " " + lines[j].strip()
                j += 1
            name, vals = _split_row(joined)
            row = NwmpRow(month=month, sno=sno, code=code, name=name,
                          station_id=match_station(name), raw=line.strip())
            if len(vals) == len(COLUMNS):
                for col, tok in zip(COLUMNS, vals):
                    num = parse_num(tok)
                    row.values[col] = num.value if num else None
                    if num and num.flag:
                        row.flags[col] = num.flag
                row.problems = qa.check(row.values)
            else:
                row.needs_review = True
                row.problems.append(f"expected {len(COLUMNS)} values, found {len(vals)}")
            if row.station_id is None:
                row.needs_review = True
                row.problems.append("station name not in registry")
            if row.problems:
                row.needs_review = True
            seen_in_block.add(code)
            if fallback_months and month is None and 0 <= block_idx < len(fallback_months):
                row.month = fallback_months[block_idx]
            rows.append(row)
            i = j
            continue
        i += 1
    return rows


def _recent_header(lines: list[str], i: int) -> bool:
    return any(BLOCK_HDR.search(l) for l in lines[max(0, i - 3):i])


def months_from_filename(name: str) -> list[str] | None:
    """'WQD_dec-feb_2020.pdf' -> ['2019-12', '2020-01', '2020-02'] (range ends in the stated year)."""
    m = re.search(r"WQD_([a-z]+)-([a-z]+)_(\d{4})", name, re.I)
    if not m:
        return None
    a, b, yr = month_number(m.group(1)), month_number(m.group(2)), int(m.group(3))
    if not a or not b:
        return None
    out = []
    y, mo = (yr if a <= b else yr - 1), a
    while True:
        out.append(f"{y}-{mo:02d}")
        if mo == b and y == yr:
            break
        mo += 1
        if mo == 13:
            mo, y = 1, y + 1
        if len(out) > 12:
            return None
    return out
