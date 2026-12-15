# Yamuna Atlas

An open, evidence-first map of what public data says about the Yamuna: monitoring stations, drains, sewage treatment plants, industrial clusters, flood flow, live CPCB basin sensors, and open satellite imagery. Every reading links to its dated public source and shows its verification tier.

**Honest freshness:** Monthly Delhi-stretch lab readings are **not live** (newest verified reading: **September 2026**, from signed DPCC laboratory reports). Through the Second Sweep (`docs/SECOND_SWEEP.md`), **7 Yamuna-basin CPCB RTWQMS continuous sensors** (including `HR56 Mohana, Sonipat` 19 km upstream of Delhi and `UT57 River Hindon`) are connected via CPCB's public hourly JSON feed; Delhi-stretch online stations (`DPCC OLMS`, `DJB OCEMS STPs`) remain unconnected/login-gated and are never simulated.

Inspired by Bilawal Sidhu's open-source geospatial work. Separate project, independent name, zero proprietary tile lock-in.

## Run the viewer

```bash
cd web && python -m http.server 8000   # open http://localhost:8000
```

## Run the pipeline

```bash
cd pipeline && pip install -e ".[dev,ocr,sat]"
yamuna all          # fetch, parse, build
yamuna auto         # fetch live hourly readings from CPCB RTWQMS (7 Yamuna-basin stations)
yamuna review       # list remaining unverified rows
yamuna discover     # probe placeholder portals for automatic-monitoring feeds
yamuna gibs         # verify NASA GIBS layer ids against live WMTS capabilities
yamuna scenes       # list recent low-cloud Sentinel-2 L2A passes (Earth Search STAC)
yamuna chips        # crop 10 m Sentinel-2 L2A hotspot chips for Delhi corridor
yamuna wayback      # discover dated Esri World Imagery Wayback sub-meter captures for Delhi
pytest
```

## What is verified & included

- **43 unit tests passing** across CPCB NWMP, DPCC scanned reports, Delhi IFC flood bulletins, merge/deduplication/provenance logic, NASA GIBS WMTS XML parsing, Sentinel-2 STAC mapping, 10 m Sentinel-2 hotspot chip cropping/cloud masking, Esri Wayback release discovery/metadata parsing, offline optical SWIR froth diagnostics, curated STP/seed/DPCC completeness checks, and the live CPCB RTWQMS adapter.
- **91 verified Delhi-stretch readings** (all 23 Jan–Jun 2025 Lok Sabha / CPCB NWMP rows double-verified `two-reads` + all 9 published 2026 monthly signed DPCC lab reports, **Jan–Sep 2026**, visually verified including BOD, DO, pH, COD, Faecal Coliform, Ammonical Nitrogen, and Phosphate).
- **Gaps Lens (`data/curated/gaps.json`)**: Sep 2026 DPCC wastewater audit of **22 Yamuna drains** (15 failing BOD norms) and **21 verified STP compliance sheets** (flagships + all non-compliant/rehab units).
- **14 consecutive August 2025 Delhi IFC flood bulletins** (`2025-08-13` to `2025-08-26`, capturing the Old Railway Bridge peak above the 205.33 m danger mark).
- **84 live CPCB RTWQMS sensor readings** across 7 Yamuna-basin stations (`HR56`, `UT57`, `UT60`, `UT63`, `UT68`, `UT69`, `UT70`).
- **Real OpenStreetMap geometry** (ODbL) for the Yamuna centerline (Hathnikund → Asgarpur), Najafgarh & Barapulla drains, Agra Canal, and **11 Delhi STP complexes** (5 flagships + 6 smaller STPs mapped from OSM), paired with OpenFreeMap Dark vector tiles, Esri World Imagery + 10 dated Esri Wayback sub-meter historical snapshots (2011–2025, streamed directly with attribution), EOX Sentinel-2 Cloudless 2024 (10 m), cropped 10 m Sentinel-2 L2A hotspot chips, verified Wikimedia Commons CC ground photos + dated link-out evidence timeline (`data/curated/visual_evidence.json`), and capabilities-verified NASA GIBS layers.

## Limits

- Industrial cluster markers represent district/city centres, not individual factories.
- DPCC monthly PDFs are scanned tables; rows are visually verified into `data/manual/` rather than trusting noisy OCR.
- Froth and water hyacinth classification are not displayed in the viewer until validated against ground truth.

See `docs/`, `DATA_LICENSES.md`, `GEMINI.md`, and `LICENSE` (MIT).
