"""Turn cached PDFs into JSON files in data/parsed/<source_id>/."""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone

from pathlib import Path

from .config import DATA
from .parsers import cpcb_nwmp, dpcc_river, ifc_bulletin
from .pdftext import pdf_to_text


def _manifest_urls() -> dict[tuple[str, str], str]:
    """Map (source_id, filename) -> download URL from data/raw/manifest.jsonl."""
    path = DATA / "raw" / "manifest.jsonl"
    if not path.exists():
        return {}
    urls: dict[tuple[str, str], str] = {}
    for line in path.read_text("utf-8").splitlines():
        if not line.strip():
            continue
        try:
            rec = json.loads(line)
        except json.JSONDecodeError:
            continue
        if rec.get("source_id") and rec.get("path") and rec.get("url"):
            fname = Path(rec["path"]).name
            urls[(rec["source_id"], fname)] = rec["url"]
    return urls


def _provenance(src_id: str, pdf, text_method: str, source_url: str | None = None) -> dict:
    rec = {"source_id": src_id, "file": pdf.name,
           "sha256": hashlib.sha256(pdf.read_bytes()).hexdigest(),
           "text_method": text_method, "parsed_at": datetime.now(timezone.utc).isoformat()}
    if source_url:
        rec["source_url"] = source_url
    return rec


def parse_all(only: str | None = None) -> list[str]:
    done = []
    manifest = _manifest_urls()
    for src_dir in sorted((DATA / "raw").glob("*/")):
        src_id = src_dir.name
        if only and src_id != only:
            continue
        out_dir = DATA / "parsed" / src_id
        out_dir.mkdir(parents=True, exist_ok=True)
        for pdf in sorted(src_dir.glob("*.pdf")):
            source_url = manifest.get((src_id, pdf.name))
            try:
                text, method = pdf_to_text(pdf)
                rec = _provenance(src_id, pdf, method, source_url=source_url)
                if src_id == "cpcb_nwmp_monthly":
                    months = cpcb_nwmp.months_from_filename(pdf.name)
                    rec["rows"] = [r.as_dict() for r in cpcb_nwmp.parse_text(text, months)]
                elif src_id == "dpcc_river_monthly":
                    parsed = dpcc_river.parse_text(text)
                    month = parsed["date"][:7] if parsed["date"] else None
                    rec.update(date=parsed["date"], column_order=parsed["column_order"],
                               rows=[{**r, "month": month} for r in parsed["rows"]])
                elif src_id == "delhi_ifc_bulletin":
                    rec["bulletin"] = ifc_bulletin.parse_text(text)
                    rec["bulletin"].setdefault("date", pdf.stem)
                else:
                    continue
            except Exception as e:  # keep going; one bad PDF must not stop the run
                rec = {"source_id": src_id, "file": pdf.name, "error": f"{type(e).__name__}: {e}"}
                if source_url:
                    rec["source_url"] = source_url
            (out_dir / f"{pdf.stem}.json").write_text(json.dumps(rec, indent=2, ensure_ascii=False), "utf-8")
            done.append(f"{src_id}/{pdf.name}")
    return done
