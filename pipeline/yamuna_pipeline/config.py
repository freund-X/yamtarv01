from __future__ import annotations

from pathlib import Path

import yaml

from .stations import REPO

DATA = REPO / "data"
WEB_DATA = REPO / "web" / "data"
PIPELINE = Path(__file__).resolve().parents[1]


def load_sources() -> list[dict]:
    return yaml.safe_load((PIPELINE / "sources.yaml").read_text("utf-8"))["sources"]


def source(source_id: str) -> dict:
    for s in load_sources():
        if s["id"] == source_id:
            return s
    raise KeyError(source_id)
