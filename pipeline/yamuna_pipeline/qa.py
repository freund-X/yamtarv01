"""Plausibility checks. A reading outside these ranges is flagged, not dropped."""
from __future__ import annotations

RANGES = {
    "do": (0.0, 20.0),
    "ph": (4.0, 10.5),
    "bod": (0.0, 250.0),
    "cod": (0.0, 1000.0),
    "cond": (0.0, 5000.0),
    "fc": (0.0, 1e8),
    "tc": (0.0, 1e8),
    "nh4n": (0.0, 100.0),
    "po4": (0.0, 50.0),
}


def check(row: dict) -> list[str]:
    """Return a list of problems for a reading dict (keys as in RANGES)."""
    problems = []
    for key, (lo, hi) in RANGES.items():
        v = row.get(key)
        if v is None:
            continue
        if not (lo <= v <= hi):
            problems.append(f"{key}={v} outside {lo}..{hi}")
    if row.get("fc") is not None and row.get("tc") is not None and row["tc"] < row["fc"]:
        problems.append("total coliform below faecal coliform")
    return problems
