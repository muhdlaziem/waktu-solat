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
| `overrides.json` | Per-year changes: `districts` replaces codes of `districts.json` (`null` = code not published yet), `zones` replaces all of a state's zones in e-solat's list |
| `checkpoints.json` | Places and the code they must resolve to; `validate.ts` checks them every run |
| `reference-days.json` | Days from other official timetables that a zone's times must equal; `validate.ts` checks them every run |
| `esolat-zones.json` | Snapshot of e-solat's zone list; `validate.ts` fails when the live list differs |

Codes come from e-solat's zone descriptions first and JAKIM's `Lampiran B` (2018) second.

### When e-solat's zone list changes

The workflow fails with the difference (`--force` does not skip this check). Then:

1. Run `npm run pipeline` locally; the live list is in `.cache/esolat-zones.json`.
2. Update `districts.json`, and keep the old codes in `overrides.json` under each year that still
   uses them: an override holds for one year only, so the lasting mapping must be the default. Add
   a split or special zone if the new zone cuts a district.
3. Add a checkpoint for each new or moved zone.
4. Copy `.cache/esolat-zones.json` over `zones/esolat-zones.json` in the same commit.
5. Run `npm run zones && npm run validate`.

### Selangor 2027

From 1 January 2027 Selangor moves from 3 zones to 9, one per district, and SGR01–SGR03 mean other
areas than in 2026. `overrides.json` names the nine zones for 2027.

As of 21 December 2026 e-solat serves 2027 times for SGR01–SGR09, but its zone list still shows the
three 2026 zones and nothing says which code is which district. The mapping comes from comparing
those times with the nine district timetables of the Selangor Mufti's department
(<https://www.muftiselangor.gov.my/takwim-solat/>): each code equals one district on every day of
2027, from imsak to isyak. `reference-days.json` keeps one day of them (12 January, when any two
districts differ), so the build fails if a code changes district.

When e-solat lists the nine zones, the workflow fails with the difference. Compare its names with
`overrides.json`, refresh the snapshot, then delete the 2027 override and `reference-days.json`'s
rows.

If e-solat has 2028 times before it lists the nine zones, the build fails because SGR04–SGR09 have
"no 2028 data". Give 2028 the same `zones` as 2027 in `overrides.json`.

## Corrections (`corrections.json`)

e-solat's data occasionally has a typo (SBH08, 3 April 2026: imsak `16:54` instead of `04:54`),
which fails validation. Each entry names the zone, date, prayer, the value e-solat publishes and
the corrected value, with the reason. `fetch.ts` applies an entry only while e-solat still
publishes that exact value; once e-solat fixes it, the fetch fails so the entry gets removed.
Only fix values that are clearly typos, and confirm them against the neighbouring days.

Perlis (PLS01) publishes imsak equal to fajr on most days. That is its practice, not a typo, and
validation allows it.
