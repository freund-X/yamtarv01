# Data and licence notes

The code is MIT. The data is not ours. Each source keeps its own terms.

| Item | Source | Terms |
|---|---|---|
| Station readings (seed) | Ministry of Jal Shakti Lok Sabha reply, 31 Jul 2025, via PIB | Government of India publication. Check reuse terms before redistributing at scale. |
| CPCB monthly tables, DPCC reports, Delhi flood bulletins | CPCB, DPCC, Delhi Irrigation and Flood Control | Public documents. Raw PDFs are cached locally and not committed. Parsed values keep a source link. |
| Satellite imagery | NASA GIBS / ESDIS, Sentinel-2 via Earth Search STAC (including cropped 10 m hotspot WebP chips in `web/data/chips/`), EOX Sentinel-2 Cloudless 2024 | NASA imagery is free to use with attribution. Sentinel-2 & EOX Cloudless are free and open under Copernicus / CC BY 4.0 terms. |
| Hi-res satellite basemap & historical Wayback | Esri World Imagery & World Imagery Wayback (Esri, Maxar, Earthstar Geographics, GIS User Community) | Keyless public tile services streamed directly in the browser with mandatory Esri attribution (tiles are never cached or rehosted); review Esri ArcGIS Online terms before high-volume commercial redistribution (EOX Sentinel-2 remains the CC BY 4.0 open fallback). |
| 3D elevation terrain | AWS Open Data Terrain Tiles (`elevation-tiles-prod`, Terrarium) / Mapzen Tilezen Joerd | Free open elevation composite (SRTM, GMTED, regional DEMs); no API key required. Attribution per Tilezen Joerd documentation. |
| Basemap & 3D buildings | OpenStreetMap contributors via OpenFreeMap / Overpass API | Open Database License (ODbL). River, drain, and STP geometries are extracted as lightweight static GeoJSON with OSM feature IDs; 3D building footprints come directly from OpenFreeMap vector tiles. |
| Map library | MapLibre GL JS 5.24.1 (BSD-3-Clause), `web/vendor/MAPLIBRE-LICENSE.txt` | Bundled unchanged. |
| Facts in `data/curated/structures.json` | News reports, NGT orders and agency documents | Each fact carries its URL. These are summaries, not quotations. |
| Visual evidence in `data/curated/visual_evidence.json` | Wikimedia Commons photographers (CC BY / CC BY-SA) & dated public news/agency link-out cards | Inline thumbnails are strictly Creative Commons / Public Domain files with photographer and license links. Copyrighted news photography is never hotlinked or embedded — only linked out with source attribution. |

## Rules for contributors

1. No reading or claim goes in without a source URL and a date.
2. Do not attribute a drain's pollution load to a named company unless a regulator's dated report does.
3. Do not add Google 3D tiles or Cesium ion assets. Their terms restrict caching, rehosting and commercial use.
4. Do not copy the "God's Eye View" name or branding. This project is a separate work that credits the idea.
