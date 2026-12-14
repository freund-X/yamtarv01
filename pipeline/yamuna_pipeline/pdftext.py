"""PDF to text: the embedded text layer first, OCR only when that layer is empty or junk."""
from __future__ import annotations

import re
import shutil
import subprocess
from pathlib import Path


def _pdfplumber_text(path: Path) -> str:
    import pdfplumber
    parts = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            parts.append(page.extract_text(layout=True) or "")
    return "\n".join(parts)


def _looks_usable(text: str) -> bool:
    letters = len(re.findall(r"[A-Za-z]", text))
    digits = len(re.findall(r"\d", text))
    return len(text) > 200 and letters > 100 and digits > 20


def _ocr_text(path: Path) -> str:
    from pdf2image import convert_from_path
    import pytesseract
    if not shutil.which("tesseract"):
        raise RuntimeError("tesseract is not installed")
    pages = convert_from_path(str(path), dpi=300)
    return "\n".join(pytesseract.image_to_string(p, config="--psm 6") for p in pages)


def pdf_to_text(path: str | Path, allow_ocr: bool = True) -> tuple[str, str]:
    """Return (text, method) where method is 'text-layer' or 'ocr'."""
    path = Path(path)
    try:
        text = _pdfplumber_text(path)
    except Exception:
        text = ""
    if _looks_usable(text) or not allow_ocr:
        return text, "text-layer"
    return _ocr_text(path), "ocr"
