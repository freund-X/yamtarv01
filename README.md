# Naditantra

Naditantra is an open map of the Yamuna built from public records. It covers monitoring stations, drains, sewage treatment plants, industrial clusters, flood flow, dated CPCB basin sensor snapshots, and open satellite imagery. Every reading links to its dated public source and shows its verification tier.

**Honest freshness:** Monthly Delhi-stretch lab readings are **not live** (newest verified reading: **September 2026**, from signed DPCC laboratory reports). Through the Second Sweep (`docs/SECOND_SWEEP.md`), **7 Yamuna-basin CPCB RTWQMS continuous sensors** (including `HR56 Mohana, Sonipat` 19 km upstream of Delhi and `UT57 River Hindon`) are connected via CPCB's public hourly JSON feed; Delhi-stretch online stations (`DPCC OLMS`, `DJB OCEMS STPs`) remain unconnected/login-gated and are never simulated.

Inspired by Bilawal Sidhu's open-source geospatial work. Separate project, independent name, zero proprietary tile lock-in.

## Run the viewer

On Windows, run [Start-Naditantra.cmd](Start-Naditantra.cmd) if the project’s Python environment is installed in `.venv/`. Otherwise, start a local server from the repository root.

```bash
cd web && python -m http.server 8000   # open http://localhost:8000
```

## Run the pipeline

```bash
cd pipeline && pip install -e ".[dev,ocr,sat]"
yamuna all          # fetch, parse, build
yamuna auto         # save an hourly snapshot from CPCB RTWQMS (7 Yamuna-basin stations)
yamuna review       # list remaining unverified rows
yamuna discover     # probe placeholder portals for automatic-monitoring feeds
yamuna gibs         # verify NASA GIBS layer ids against live WMTS capabilities
yamuna scenes       # list recent low-cloud Sentinel-2 L2A passes (Earth Search STAC)
yamuna chips        # crop 10 m Sentinel-2 L2A hotspot chips for Delhi corridor
yamuna wayback      # discover dated Esri World Imagery Wayback sub-meter captures for Delhi
pytest
```

## What is verified & included

- **44 Python tests** across CPCB NWMP, DPCC scanned reports, Delhi IFC flood bulletins, merge/deduplication/provenance logic, NASA GIBS WMTS XML parsing, Sentinel-2 STAC mapping, 10 m Sentinel-2 hotspot chip cropping/cloud masking, Esri Wayback release discovery/metadata parsing, offline optical SWIR froth diagnostics, curated STP/seed/DPCC completeness checks, and the live CPCB RTWQMS adapter.
- **91 verified Delhi-stretch readings** (all 23 Jan–Jun 2025 Lok Sabha / CPCB NWMP rows double-verified `two-reads` + all 9 published 2026 monthly signed DPCC lab reports, **Jan–Sep 2026**, visually verified including BOD, DO, pH, COD, Faecal Coliform, Ammonical Nitrogen, and Phosphate).
- **Gaps Lens (`data/curated/gaps.json`)**: Sep 2026 DPCC wastewater audit of **22 Yamuna drains** (15 failing BOD norms) and **21 selected treatment units** (19 sampled, 7 of those non-compliant, 2 under rehabilitation).
- **14 consecutive August 2025 Delhi IFC flood bulletins** (`2025-08-13` to `2025-08-26`, capturing the Old Railway Bridge peak above the 205.33 m danger mark).
- **84 CPCB RTWQMS parameter observations in a saved snapshot** across 7 Yamuna-basin stations (`HR56`, `UT57`, `UT60`, `UT63`, `UT68`, `UT69`, `UT70`).
- **Real OpenStreetMap geometry** (ODbL) for the Yamuna centerline (Hathnikund → Asgarpur), Najafgarh & Barapulla drains, Agra Canal, and **11 Delhi STP complexes** (5 flagships + 6 smaller STPs mapped from OSM), paired with OpenFreeMap Dark vector tiles, Esri World Imagery + 10 dated Esri Wayback sub-meter historical snapshots (2011–2025, streamed directly with attribution), EOX Sentinel-2 Cloudless 2024 (10 m), cropped 10 m Sentinel-2 L2A hotspot chips, verified Wikimedia Commons CC ground photos + dated link-out evidence timeline (`data/curated/visual_evidence.json`), and capabilities-verified NASA GIBS layers.

## Explore the river

The atlas and Solutions share four destinations. **Explore** compares Palla, ISBT and Asgarpur for the selected laboratory month. Choose a reading to open the full station record. **Understand** explains how wastewater and solid waste enter the river. **Track progress** pairs separate project and sampling dates. **Get involved** opens private observations and ideas without an account.

On mobile, tap the panel handle to expand or restore the map view. Swipe down to collapse it. The station list is also available on devices without WebGL. The tour starts paused for visitors who prefer reduced motion.

The shared navigation and comparison labels live in `web/modules/citizen.js`. Navigation and technical evidence are in English. For the new observation category, see `docs/PRIVATE_INBOX_SETUP.md`. Older receivers may file observations as ideas, so the topic also identifies them as observations.

### Who does what?

In **Track progress**, choose a drain and expand **Who does what?** to see documented responsibilities, prerequisites and dated page links. Barapulla is a useful starting point. The listed owner and the department named for expansion work are different. Shastri Park and Kailash Nagar share one proposal. A request for funding gives no evidence that funds were awarded.

The responsibility graph comes from `progress` in `data/curated/gaps.json`. To update it, keep stable project and step IDs, link each target by `step_id`, and cite physical PDF pages starting at 1. Use `owner_id` and `owner_page` for the report’s ownership column, including an empty cell with a null owner. For an older attribution use `previous_owner_page` and the separate prior report. Leave `roles` empty when an assignment is unclear. Use `requires` only for documented prerequisites, directed from the dependent step to the prerequisite. Use `location` for work at a different drain. Multiple drains under one record can share a description without constituting a single construction contract.

`web/modules/responsibility.js` exposes `build(gaps)` with dated edges, `forDrain(id)` and `forAgency(id)`. Agency assignments are per role. Count distinct step IDs for work items and distinguish historical ownership using the drain’s `ownerState`. Run `yamuna build` and `node --test tests/viewer.test.cjs` after curation. The Pages preview build also validates the graph.

### Interactive responsibility web

Open **Explore the 3D responsibility web** under the drain picker in Track progress, or start with the whole web from Solutions. Drag to rotate and use the zoom buttons to move closer. With the canvas focused, use the arrow keys, +, − and Home. Choose a point to read its source and connections, then **Focus here** to narrow the view. **List** offers the same records with keyboard navigation and search. It opens automatically when the browser cannot draw the network.

Gold arrows point from a dependent step to its prerequisite. Dotted links represent historical ownership. One wire may represent multiple roles on a single submission. Position and size help navigation and carry no ranking, distance or severity meaning. Focused views show a subset of connections. The detail panel includes all direct links for the selected record, so you can follow one beyond that view.

Share the page address to reopen the same scope and record. For example, `responsibility.html?focus=drain:barapulla_drain&node=step:abul_fazal_expansion` opens the reported expansion work in the context of Barapulla. Add `&view=list` for the text view. The camera resets on reload.

The static page reads the same local `gaps.json` as Track progress. `web/modules/network.js` filters the graph and computes stable 3D positions. `network-scene.js` draws a perspective view on a canvas when the user interacts, and `explorer.js` handles navigation and evidence. No external graph service or WebGL context is required.

## Tour and sharing

Choose **हिन्दी** on the opening card for Hindi, or leave English selected. **Listen · 60s river tour** starts the narration. Visitors who prefer reduced motion press Play to begin. Shared links open with captions and no audio. **AI voice** switches narration on or off. **River sound** adds a quiet, synthesized background independently. Sharing or leaving the tab pauses playback. Resume continues the recording at the same point.

The seven chapters use 14 static MP3s in `web/audio/tour/`. The player checks each caption against the recording manifest before playing it. If the clip is missing, stale or cannot play, it tries the device voice and then continues with captions. Changing language starts that chapter in the selected language. Dates and laboratory readings stay on screen so each monthly update can reuse the narration.

### Regenerating the tour

Playback requires no cloud credentials or model downloads. The local recordings use [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), voices `af_heart` for English and `hf_alpha` for Hindi. To change the narration, edit the captions in `web/modules/story.js`. Use a separate Python 3.12 environment and Node 22 or later. Download `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the [Kokoro ONNX release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1) into a directory outside the site.

```sh
python -m pip install kokoro-onnx==0.6.1 soundfile==0.14.0 lameenc==1.9.0
python scripts/generate-tour.py --model-dir /path/to/kokoro
node --test tests/viewer.test.cjs
```

Append `--chapter hi-3` to regenerate just the third Hindi clip. Review place names, pacing and levels, then commit the MP3s and manifest together. Generation runs separately from deployment.

**Optional Google Chirp upgrade.** To use Chirp 3 HD Sulafat for Indian English and Hindi, install `google-cloud-texttospeech` in the same environment, configure Application Default Credentials locally, and enable the Cloud Text-to-Speech API with billing. The following command submits the public scripts to Google and can incur charges. It replaces the recordings. Keep credentials outside the repository.

```sh
python scripts/generate-tour.py --chirp
```

### Sharing results

Use **Share** in a chapter, **Share BOD result** at a station or **Share result** in a drain record. The English and Hindi cards include the sampling date or laboratory month. A BOD comparison only describes organic pollution. A missing reading or dry drain gets no passing verdict. Station links keep the laboratory month. Drain links open the latest snapshot for that location, while a saved PNG preserves the dated result.

The share panel offers a 1200 × 630 PNG, link copying, WhatsApp text and the system share sheet where supported. It uses public readings and captions only. On localhost, WhatsApp and native sharing omit the local link and include a report URL where available. **Copy local link** remains useful for review on the same machine.

The static viewer still runs directly from `web/`. The Pages workflow builds a separate `_site/` with Open Graph metadata and image files. For an equivalent staging build, use Node 22 with `@napi-rs/canvas@0.1.100`, Liberation Sans and Noto Sans Devanagari installed. Run `node scripts/build-previews.cjs _site https://example.org/naditantra/` with an empty output directory and the actual public base URL. Only the staged site emits preview URLs. A public deployment is required to check how each messaging app renders and caches them.

## Follow a drain

Use **Track progress** in the main navigation or open [Barapulla on a local server](http://localhost:8000/#drain=barapulla_drain).
All 22 drains have shareable links, a field-note form and page references to the [August 2026 DPCC progress report](https://dpcc.delhi.gov.in/sites/default/files/DPCC/generic_multiple_files/mpr_august%2C_2026_1%29.pdf#page=23).
The report identifies owners for 17 drains. For Sen Nursing Home, Jaitpur and Shahdara, the tracker labels the [October 2025 owner](https://dpcc.delhi.gov.in/sites/default/files/DPCC/generic_multiple_files/mpr_october_2025_1%29.pdf#page=23) as historical. Ownership of Drain No. 12A and RME/RD 180 remains unconfirmed.

The **Tapped + high BOD** filter compares the reported diversion status with the independent 7 September 2026 lab results. It flags flowing drains above 30 mg/L biochemical oxygen demand. Four of the 11 reported tapped met that condition. The other seven had no flow at sampling, so their compliance is unknown. A flag calls for follow-up and does not establish why a reading was high.

Edit the dated project source and drain IDs in `data/curated/gaps.json`, then run `yamuna build`.
The atlas and Solutions derive their counts from the individual records. A report page can list several units.
Run `node --test tests/viewer.test.cjs` from the repository root with Node 22 or newer to check the viewer rules and mocked inbox receipts.

## Limits

- Industrial cluster markers represent district/city centres, not individual factories.
- DPCC monthly PDFs are scanned tables; rows are visually verified into `data/manual/` rather than trusting noisy OCR.
- Froth and water hyacinth classification are not displayed in the viewer until validated against ground truth.

See `docs/`, `DATA_LICENSES.md`, `GEMINI.md`, and `LICENSE` (MIT).
