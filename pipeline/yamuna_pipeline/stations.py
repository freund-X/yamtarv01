"""Station registry helpers. The registry lives in data/curated/stations.json."""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

import os

# pipeline/yamuna_pipeline/stations.py -> repo root is two levels up from the package
REPO = Path(os.environ.get("YAMUNA_REPO") or Path(__file__).resolve().parents[2])


@lru_cache(maxsize=1)
def load_stations() -> list[dict]:
    return json.loads((REPO / "data" / "curated" / "stations.json").read_text("utf-8"))


def match_station(name: str) -> str | None:
    """Map a printed station name to a registry id, longest alias first."""
    text = re.sub(r"\s+", " ", name.upper())
    pairs = []
    for s in load_stations():
        for alias in s["aliases"]:
            pairs.append((len(alias), alias, s["id"]))
    for _, alias, sid in sorted(pairs, reverse=True):
        if alias in text:
            # Agra Canal rows also mention Okhla; the canal station wins.
            if sid == "okhla_barrage" and "AGRA CANAL" in text and "INLET" not in text:
                return "agra_canal_madanpur"
            return sid
    return None
