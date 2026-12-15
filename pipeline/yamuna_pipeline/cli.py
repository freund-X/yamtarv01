"""Command line: `yamuna <command>`."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date

from .config import DATA, WEB_DATA


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="yamuna", description="Yamuna Atlas data pipeline")
    sub = p.add_subparsers(dest="cmd", required=True)

    f = sub.add_parser("fetch", help="download raw PDFs for active sources")
    f.add_argument("--source")
    f.add_argument("--from", dest="start", type=date.fromisoformat)
    f.add_argument("--to", dest="end", type=date.fromisoformat)
    pa = sub.add_parser("parse", help="parse cached PDFs into data/parsed/")
    pa.add_argument("--source")
    sub.add_parser("build", help="merge everything into web/data/")
    sub.add_parser("review", help="list rows that need a human check")
    d = sub.add_parser("discover", help="look for automatic-monitoring feeds and probe them")
    d.add_argument("--source")
    sub.add_parser("auto", help="fetch latest readings from connected automatic-monitoring adapters")
    sub.add_parser("scenes", help="list recent low-cloud Sentinel-2 scenes (STAC)")
    ch = sub.add_parser("chips", help="crop 10 m Sentinel-2 L2A hotspot chips (Earth Search COGs)")
    ch.add_argument("--recent", type=int, default=3, help="max recent cloud-free passes per hotspot")
    ch.add_argument("--max-cloud", type=float, default=25.0, help="max local cloud %% inside hotspot bbox")
    ch.add_argument("--no-anchors", action="store_true", help="skip DPCC 2026 anchor date lookups")
    sub.add_parser("wayback", help="discover dated Esri World Imagery Wayback sub-meter snapshots for Delhi")
    sub.add_parser("gibs", help="verify GIBS layer ids against the live capabilities document")
    sub.add_parser("all", help="fetch, parse, build")

    a = p.parse_args(argv)
    if a.cmd == "fetch":
        from .fetch import fetch_all
        recs = fetch_all(a.source, a.start, a.end)
        ok = sum(r.get("status") in ("ok", "cached") for r in recs)
        print(f"{len(recs)} requests, {ok} files available")
    elif a.cmd == "parse":
        from .parse import parse_all
        print(f"parsed {len(parse_all(a.source))} files")
    elif a.cmd == "build":
        print(json.dumps(__import__("yamuna_pipeline.build", fromlist=["build"]).build(), indent=1))
    elif a.cmd == "review":
        q = json.loads((DATA / "review_queue.json").read_text("utf-8")) if (DATA / "review_queue.json").exists() else []
        for item in q:
            print(f"- {item.get('file')} {item.get('station_id', '')} {item.get('month', '')}: {item.get('problem')}")
        print(f"{len(q)} rows need review")
    elif a.cmd == "discover":
        from .sources import automatic_wqm
        res = automatic_wqm.discover(a.source)
        (DATA / "probe").mkdir(parents=True, exist_ok=True)
        (DATA / "probe" / "discovered.json").write_text(json.dumps(res, indent=2), "utf-8")
        automatic_wqm.write_status(res)
        for sid, e in res["sources"].items():
            print(f"{sid}: pages {[p['status'] for p in e['pages']]}, {len(e['links'])} candidate links")
    elif a.cmd == "auto":
        from .sources import automatic_wqm
        rows = automatic_wqm.fetch_automatic()
        disc = json.loads((DATA / "probe" / "discovered.json").read_text("utf-8")) if (DATA / "probe" / "discovered.json").exists() else None
        automatic_wqm.write_status(disc, rows)
        stns = len({r["station_id"] for r in rows})
        print(f"{len(rows)} automatic readings written across {stns} Yamuna-basin stations")
    elif a.cmd == "scenes":
        from .sources import satellite
        print(f"{satellite.write_scenes()} scenes written")
    elif a.cmd == "chips":
        from .sources import chips
        doc = chips.build_chips(max_recent=a.recent, max_local_cloud=a.max_cloud, include_anchors=not a.no_anchors)
        total = sum(len(h["chips"]) for h in doc["hotspots"].values())
        print(f"{total} hotspot chips written across {len(doc['hotspots'])} hotspots")
    elif a.cmd == "wayback":
        from .sources import wayback
        doc = wayback.build_wayback_manifest()
        print(f"{len(doc['snapshots'])} distinct Delhi Wayback snapshots written (from {doc['total_esri_releases']} Esri releases)")
    elif a.cmd == "gibs":
        from .sources import satellite
        found = satellite.check_gibs()
        curated_path = DATA / "curated" / "satellite_layers.json"
        cfg = json.loads(curated_path.read_text("utf-8"))
        for layer in cfg:
            hit = next((x for x in found if x["gibs_layer"] == layer["gibs_layer"]), None)
            layer["verified"] = bool(hit and hit["formats"])
            if hit and hit["formats"]:
                layer["ext"] = "png" if "image/png" in hit["formats"] else "jpg"
                tms = [t for t in hit["tile_matrix_sets"] if t and t.startswith("GoogleMapsCompatible")]
                layer["tile_matrix_set"] = tms[0] if tms else layer["tile_matrix_set"]
                if "Level" in layer["tile_matrix_set"]:
                    tail = layer["tile_matrix_set"].rsplit("Level", 1)[-1]
                    if tail.isdigit():
                        layer["maxzoom"] = int(tail)
                layer.pop("note", None)
            print(f"{layer['gibs_layer']}: {'ok' if layer['verified'] else 'NOT FOUND'}")
        rendered = json.dumps(cfg, indent=2) + "\n"
        curated_path.write_text(rendered, "utf-8")
        WEB_DATA.mkdir(parents=True, exist_ok=True)
        (WEB_DATA / "satellite_layers.json").write_text(rendered, "utf-8")
    elif a.cmd == "all":
        from .fetch import fetch_all
        from .parse import parse_all
        from .build import build
        fetch_all()
        parse_all()
        print(json.dumps(build(), indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
