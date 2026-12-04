# Data pipeline

Builds the static data the extension reads from GitHub Pages
(`https://muhdlaziem.github.io/waktu-solat/v1/`). The GitHub workflow runs it weekly; you can
run every step locally.

```sh
npm run pipeline              # fetch prayer times for all zones → site/v1/
npm run pipeline -- --zone WLY01 --year 2026   # one zone, one year
npm run zones                 # build site/v1/{year}/zones.geojson
npm run validate              # check site/ before publishing (add -- --force to allow shrinking)
```

## Sources and licences

| Data | Source | Licence |
|---|---|---|
| Prayer times, zone list | JAKIM e-solat, <https://www.e-solat.gov.my/> | Published by JAKIM |
| District boundaries | DOSM `dosm-malaysia/data-open`, `administrative_2_district.geojson` | DOSM Open Data Licence |
| Mukim and sub-district boundaries | geoBoundaries MYS ADM3 (simplified) | CC BY 4.0 |
| Special-zone reference points | JAKIM zone reference (`Lampiran B`), OpenStreetMap for places it omits | ODbL (OSM points) |

Attribution, wherever the polygons are published or bundled: "Zone boundaries: DOSM (Open Data
Licence), geoBoundaries (CC BY 4.0)". This project is not affiliated with or endorsed by JAKIM
or DOSM.

Boundary files are pinned by URL and sha256 in `zones/sources.json`, downloaded at build time
into `.cache/sources/`, and never committed. If upstream changes a file, the build stops with a
sha256 mismatch: review the new file, then update the pin.

## Zone data (`zones/`)

| File | What it holds |
|---|---|
| `districts.json` | Every DOSM district (`"State\|District"`, DOSM spelling) → its zone code |
| `splits.json` | Parts of a district in another zone: geoBoundaries shapes by name, or island parts picked by a point |
| `special.json` | Hill and summit zones as a circle (centre `[lon, lat]`, radius in km) |
| `overrides.json` | Per-year changes to `districts.json`; `null` = code not published yet; `retired` = zones gone that year |
| `checkpoints.json` | Places and the code they must resolve to; `validate.ts` checks them every run |
| `esolat-zones.json` | Snapshot of e-solat's zone list; `validate.ts` fails when the live list differs |

Codes come from e-solat's zone descriptions first and JAKIM's `Lampiran B` (2018) second.

### When e-solat's zone list changes

The workflow fails with the difference (`--force` does not skip this check). Then:

1. Run `npm run pipeline` locally; the live list is in `.cache/esolat-zones.json`.
2. Update `districts.json` for a permanent change, or `overrides.json` under the year it takes
   effect. Add a split or special zone if the new zone cuts a district.
3. Add a checkpoint for each new or moved zone.
4. Copy `.cache/esolat-zones.json` over `zones/esolat-zones.json` in the same commit.
5. Run `npm run zones && npm run validate`.

### Selangor 2027

From 1 January 2027 Selangor moves from 3 zones to 9 per-district zones. The new codes were not
published as of December 2026, so `overrides.json` marks every Selangor district `null` for 2027
and retires SGR01–SGR03. When e-solat lists the new codes, replace the `null`s with them, delete the
`retired` list if the old codes still have 2027 data, and update the Shah Alam and Klang
checkpoints.

## Corrections (`corrections.json`)

e-solat's data occasionally has a typo (SBH08, 3 April 2026: imsak `16:54` instead of `04:54`),
which fails validation. Each entry names the zone, date, prayer, the value e-solat publishes and
the corrected value, with the reason. `fetch.ts` applies an entry only while e-solat still
publishes that exact value; once e-solat fixes it, the fetch fails so the entry gets removed.
Only fix values that are clearly typos, and confirm them against the neighbouring days.

Perlis (PLS01) publishes imsak equal to fajr on most days. That is its practice, not a typo, and
validation allows it.
