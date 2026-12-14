"""Parser for Delhi Irrigation & Flood Control daily bulletins.

URL pattern seen in the wild: ifc.delhi.gov.in/sites/default/files/ifc/universal/DDMMYYYY.pdf
Bulletins are published in the flood season; outside it the URL returns 404.

Fields extracted (all optional, never guessed):
  hathnikund_cusecs     discharge at Tajewala/Hathni Kund barrage
  orb_gauge_m           water level at Old Railway Bridge
  wazirabad_*           upstream/downstream gauge and discharge at the Yamuna Barrage
  okhla_*               upstream/downstream gauge and discharge at Okhla Barrage
  dhansa                Najafgarh drain regulator entries
"""
from __future__ import annotations

import re

_DATE = re.compile(r"DATA\s+OF\s+[^\n]{0,80}?(?:ON|0N)\s+(\d{2})\.(\d{2})\.(\d{4})", re.I)
_HATHNI = re.compile(
    r"Tajewala\s*/\s*Hathni\s*Kund.{0,80}?\([^)]*\)\s*(?P<v>\d{3,6})(?![\d.])", re.S | re.I)
_ORB = re.compile(r"Old\s*Rly\.?\s*Bridge\s*(?:\([^)]*\))?\s*(?P<g>\d{3}\.\d{2,3})", re.I)
_WAZ = re.compile(
    r"Yamuna\s+Barrage\s+(?P<us>\d{3}\.\d{2,3})\s+(?P<ds>\d{3}\.\d{2,3})\s+(?P<q>\d{2,6})(?![\d.])", re.I)
_OKHLA = re.compile(
    r"Okhla\s*Barrage\s*(?:\([^)]*\))?\s*(?P<us>\d{3}\.\d{2,3})\s+(?P<ds>\d{3}\.\d{2,3})\s+(?P<q>\d{2,6})(?![\d.])", re.I)
_DHANSA = re.compile(
    r"Dhansa\s+(?P<kind>Old|New)\s+Regulator\s+RD-0\s+(?P<us>\d{3}\.\d{2,3})\s+(?P<ds>\d{3}\.\d{2,3}|-)\s+(?P<q>\d{2,6})(?![\d.])",
    re.I)


def parse_text(text: str) -> dict:
    out: dict = {}
    m = _DATE.search(text)
    if m:
        d, mo, y = m.groups()
        out["date"] = f"{y}-{mo}-{d}"
    m = _HATHNI.search(text)
    if m:
        out["hathnikund_cusecs"] = int(m.group("v"))
    m = _ORB.search(text)
    if m:
        out["orb_gauge_m"] = float(m.group("g"))
    m = _WAZ.search(text)
    if m:
        out["wazirabad_us_m"], out["wazirabad_ds_m"] = float(m.group("us")), float(m.group("ds"))
        out["wazirabad_cusecs"] = int(m.group("q"))
    m = _OKHLA.search(text)
    if m:
        out["okhla_us_m"], out["okhla_ds_m"] = float(m.group("us")), float(m.group("ds"))
        out["okhla_cusecs"] = int(m.group("q"))
    dh = []
    for m in _DHANSA.finditer(text):
        dh.append({"regulator": m.group("kind").title(), "us_m": float(m.group("us")),
                   "ds_m": None if m.group("ds") == "-" else float(m.group("ds")),
                   "cusecs": int(m.group("q"))})
    if dh:
        out["dhansa"] = dh
    return out
