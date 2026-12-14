# Yamuna Atlas

An open map of what public data says about the Yamuna: monitoring stations, industrial clusters, drains, flow and satellite imagery. Each number links to its source and shows its check level.

**Nothing here is live.** Published station data is monthly lab results, often months late. The newest verified reading in this release is June 2025. A placeholder is wired in for automatic monitoring feeds, to be filled when a real one is found (`docs/SECOND_SWEEP.md`).

Inspired by Bilawal Sidhu's open-source globe project. Separate work, different name, no shared branding.

## Run the viewer

```
cd web && python3 -m http.server 8000   # open http://localhost:8000
```

## Run the pipeline

```
cd pipeline && pip install -e ".[dev,ocr,sat]"
yamuna all          # fetch, parse, build
yamuna review       # rows needing a human check
yamuna discover     # probe for automatic-monitoring feeds
yamuna gibs         # confirm satellite layer ids
pytest
```

## What is tested

Parsers for CPCB tables, DPCC scanned reports and Delhi flood bulletins run against real excerpts. The merge step, the probe helpers and the satellite index code have unit tests. The live downloads were not tested in the build environment, which could not reach the publishers' hosts. Run `yamuna all` once on an open network and read the review queue.

## Limits

- River line is schematic. Cluster markers are city centres.
- DPCC reports are scans. Expect gaps until rows are confirmed.
- Froth and water hyacinth detection are not shown. Methods exist but are not validated here.

See `docs/`, `DATA_LICENSES.md`, `LICENSE` (MIT).
