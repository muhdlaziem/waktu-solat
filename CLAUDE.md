# Waktu Solat — GNOME Shell Extension + Static Data Pipeline

Panel indicator showing Malaysian prayer times (JAKIM e-solat): next prayer + countdown in the top bar, full day schedule in the dropdown, notification at each prayer time. Zone is auto-detected from location or chosen manually.

Two components in one repo:

1. **Data pipeline** (`pipeline/` + GitHub Action): fetches all zones from e-solat on a schedule, normalizes, publishes static JSON + zone GeoJSON to GitHub Pages. No server.
2. **Extension** (`extension/`): reads from Pages, caches locally, falls back to stale cache, then to e-solat direct. Bundled data covers only the zone list and polygons, never prayer times.

Language: **TypeScript everywhere**. Extension compiled with plain `tsc` (no bundler) to readable ESM JS; pipeline runs on Node with native type stripping. See "TypeScript" below.

Rationale: users never hit JAKIM directly; data/zone fixes (e.g. Sarawak 2027) ship as a commit, not an EGO release (EGO updates wait for manual review). Same pattern as mptwaktusolat/api-waktusolat-x (yearly batch import from e-solat, serve own copy), minus the server.

## Repo layout

```
.github/workflows/publish-data.yml   # cron + workflow_dispatch → build → deploy Pages
.github/workflows/release.yml        # every PR → lint, test, pack; merge to main → also a release, if CHANGELOG.md says so
CHANGELOG.md                         # what users notice, per version; the release notes come from it
README.md, README.ms.md              # for users, in English and Malay; change both together
docs/screenshots/                    # README images: headless Shell at 2x, default zone WLY01
pipeline/
  esolat.ts            # Node client: zone-list scrape, duration POST, month GET (bearing)
  fetch.ts             # fetch all zones (or --zone/--year) → site/
  corrections.json     # known typos in e-solat's data, each tied to the value e-solat publishes
  build-zones.ts       # zone polygons per year (mapshaper JS API)
  validate.ts          # sanity checks; fails the workflow on bad data
  sync-data.ts         # copies each published year's zones.json/zones.geojson into extension/static/data/<year>/
  files.ts             # shared paths and JSON helpers
  mapshaper.d.ts       # types for the one mapshaper call we use
  tsconfig.json        # typecheck only: Node types, includes extension/src/shared
  README.md            # data sources, licences, how to update zones
  zones/               # our zone data, hand-maintained (see "Zones GeoJSON")
    sources.json       # pinned upstream URLs + sha256
    districts.json     # "STATE|District" → jakim_code (base mapping)
    overrides.json     # per-year districts and zones; null = pending
    splits.json        # zones that cut a district (mukims, islands)
    special.json       # special zones (summits, hill resorts) as centre + radius
    esolat-zones.json  # snapshot of e-solat's zone list, for drift detection
    checkpoints.json   # regression points: place → expected code (per year where it changes)
    reference-days.json # a day of official times per zone whose code JAKIM has not announced
site/                  # Pages build output (gitignored)
tests/                 # node --test over extension/src/shared and pipeline
  fixtures/            # real e-solat responses, trimmed
extension/
  src/                 # TS sources, organized by the process they run in; compiles 1:1 into dist/
    extension.ts       # small entry point: enable() builds components, disable() destroys them
    prefs.ts           # small entry point: ExtensionPreferences, builds pages from prefs/
    lib/               # Shell process only (may use St, Clutter, Main, PanelMenu, MessageTray)
      indicator.ts     # PanelMenu.Button subclass
      scheduler.ts     # timers, refetch triggers (uses shared/prayer.ts)
      notifier.ts      # MessageTray source + prayer notifications
      location.ts      # GeoClue client: follows the location while auto-detect is on
      labels.ts        # translated prayer names, Hijri month names
    prefs/             # prefs process only (Gtk, Adw; never St/Clutter/Meta/Shell)
      generalPage.ts
      zonePage.ts
    common/            # used by BOTH processes: Gio/GLib/Soup only, never St/Clutter/Gtk/Gdk/Adw
      source.ts        # fetch chain: cache → Pages → stale cache → e-solat direct; Soup 3 async
      esolat.ts        # direct e-solat client (uses shared/normalize.ts)
      http.ts          # Soup 3 JSON request helper
      cache.ts         # GLib.get_user_cache_dir()/waktu-solat@muhdlaziem.github.io/<escaped data URL>/<yyyy>-<zone>.json
      clock.ts         # current time in Malaysia (fixed UTC+8)
      zones.ts         # load zones.json + GeoJSON (uses shared/pip.ts)
    shared/            # pure TS, no Node or GJS APIs; also imported by pipeline/
      schema.ts        # types for the v1 data contract
      esolatApi.ts     # e-solat endpoint, query and year range (pipeline + direct client)
      normalize.ts     # raw e-solat → v1 schema (Malay months, entity decode, validation)
      pip.ts           # point-in-polygon
      area.ts          # notices a zone code that now covers other districts
      prayer.ts        # next-prayer computation from a day list + "now"
      retry.ts         # retry backoff (1, 5, 15, then 60 minutes) for data and location
  static/              # copied as-is into dist/
    metadata.json
    stylesheet.css
    schemas/org.gnome.shell.extensions.waktu-solat.gschema.xml
    data/<year>/zones.json    # bundled fallback, each year published at build time (synced from pipeline output)
    data/<year>/zones.geojson # bundled fallback, each year published at build time (synced from pipeline output)
  ambient.d.ts
  tsconfig.json
po/                    # ms.po (Malay); build:ext compiles po/*.po into dist/.../locale/; pot refreshes it
dist/waktu-solat@muhdlaziem.github.io/  # build output = what gets installed / packed (gitignored)
eslint.dist.config.js  # build:ext only: restores blank lines in dist/ (padding rules, --fix)
package.json           # scripts: typecheck, test, lint, build, build:ext, build:locale, pipeline, zones, validate, pack, install-ext, sync-data, pot
```

`shared/` lives inside `extension/src/` because tsc keeps relative import paths as written: a top-level `shared/` could not compile to `dist/shared/` with `extension.js` at the dist root.

## Published data contract (Pages)

Base: `https://muhdlaziem.github.io/waktu-solat/v1/` (repo: https://github.com/muhdlaziem/waktu-solat)

- `v1/meta.json` — `{ "generatedAt": ISO, "years": [2026, 2027], "zonesVersion": "<git sha>", "source": "e-solat.gov.my", "attribution": ["..."] }`
- `v1/{year}/zones.json` — zones that have data that year: `[{ "code": "WLY01", "state": "WLY", "stateName": "Wilayah Persekutuan", "districts": ["Kuala Lumpur", "Putrajaya"] }]`
- `v1/{year}/zones.geojson` — simplified polygons, `properties: { name, state, jakim_code }`. `jakim_code` is `null` only for districts that year's overrides mark as pending (new zones whose codes are not known yet).
- `v1/{year}/{zone}.json`:
  ```json
  {
    "zone": "WLY01", "year": 2026, "tz": "Asia/Kuala_Lumpur",
    "bearing": "292° 31′ 16″",
    "days": [
      { "date": "2026-12-03", "hijri": "1448-06-23",
        "imsak": "05:43", "fajr": "05:53", "syuruk": "07:04", "dhuha": "07:29",
        "dhuhr": "13:06", "asr": "16:28", "maghrib": "19:03", "isha": "20:17" }
    ]
  }
  ```
  ISO dates, `HH:MM` local MYT. `bearing` is `null` for zones e-solat publishes no bearing for (9 zones as of Dec 2026, e.g. KDH06, PRK05). One file per zone per year. Zones are per year because JAKIM changes them between years (Selangor: 3 zones in 2026, 9 in 2027). A published year can change too: on 1 January 2027 Sarawak went from 9 zones to 12 and every old code moved to another area. `v1` is frozen once released; breaking changes go to `v2`.

Both the pipeline and the extension's direct e-solat client use `extension/src/shared/normalize.ts`, so there is one normalizer. It converts formats only and never rejects a year over prayer order: the pipeline checks order in `validate.ts`, after applying `pipeline/corrections.json`. The direct client gets e-solat's data as published, typos included.

## Pipeline

### e-solat source

Known endpoint (observed):
```
GET https://www.e-solat.gov.my/index.php?r=esolatApi/TakwimSolat&period=month&zone=<ZONE>
```
Raw shape:
```json
{
  "prayerTime": [{ "hijri": "1448-06-23", "date": "03-Dis-2026", "day": "Thursday",
    "imsak": "05:43:00", "fajr": "05:53:00", "syuruk": "07:04:00", "dhuha": "07:29:00",
    "dhuhr": "13:06:00", "asr": "16:28:00", "maghrib": "19:03:00", "isha": "20:17:00" }],
  "status": "OK!", "serverTime": "2026-12-03 21:50:42", "periodType": "today",
  "lang": "ms_my", "zone": "WLY01", "bearing": "292&#176; 31&#8242; 16&#8243;"
}
```

Full year (mirrors mptwaktusolat/api-waktusolat-x `FetchWaktuSolatFromSource.php`; verified 2026-12-04, 365 days in one request):
```
POST https://www.e-solat.gov.my/index.php?r=esolatApi%2Ftakwimsolat&period=duration&zone=<ZONE>
Content-Type: application/x-www-form-urlencoded
datestart=2026-01-01&dateend=2026-12-31
```
- The duration response has no `bearing`; fetch it with one `period=month` GET per zone. Some zones have no `bearing` in the month response either.
- No data for the range → `{"prayerTime": {"data": ["No data available for the current request"]}, "status": "NO_RECORD!", ...}` (`prayerTime` is an object here, not an array). For next year this is normal, not an error.

Zone list: e-solat has no zone API. Scrape `<select id="inputzone">` on `https://www.e-solat.gov.my/`: one `<optgroup label="<state name>">` per state, options `<option value='SWK12' ...>SWK12 - Siburan, Padawan, ...</option>` (single-quoted attributes). The part after ` - ` is the zone description. The dropdown has no year and can lag behind the zones the API already serves for next year; `zones` in `overrides.json` replaces a state's zones for such a year.

Gotchas:
- Malay month abbreviations in `date`: Jan, Feb, Mac, Apr, Mei, Jun, Jul, Ogos, Sep, Okt, Nov, Dis (August is four letters, verified in real data). Explicit map; never `new Date(str)`.
- `bearing` is HTML-entity encoded → decode.
- `status` other than `"OK!"` or `"NO_RECORD!"` → failure.
- Be polite: sequential requests, ~1–2s delay between zones, retry with backoff (3 attempts), descriptive User-Agent with repo URL.
- JAKIM publishes the next year around Oct–Dec. Pipeline fetches the current year and, from October (Malaysia time), next year if available; missing next year is not an error.

### Validation (fail the workflow, don't publish bad data)

- Every zone in the current year's `zones.json` has a file with 365/366 days. Next year may be partial: zones still NO_RECORD are left out of its `zones.json` (its polygons keep their codes), and a zone's file may stop short of 31 December.
- Per day: `imsak ≤ fajr < syuruk < dhuha < dhuhr < asr < maghrib < isha`. Perlis (PLS01) publishes imsak equal to fajr on most days; that is its practice, not a typo. A real typo (e.g. SBH08 2026-04-03 imsak `16:54`) gets an entry in `pipeline/corrections.json` with the published and corrected values; `fetch.ts` fails once e-solat stops publishing the typo, or once the correction's year is past, so stale corrections get removed.
- No zone file of this year or next shrinks vs the previously published version (fetch live `meta.json`/files and compare) unless `workflow_dispatch` input `force=true`. Past years may go: from 1 January the build no longer fetches last year.
- Per year: every non-null `jakim_code` in `zones.geojson` exists in that year's `zones.json` (or is a zone e-solat lists with no data for that year yet, which fails separately for the current year), every zone in `zones.json` has at least one feature, and `null` appears only where `overrides.json` says so.
- Drift: the scraped e-solat zone list must equal `pipeline/zones/esolat-zones.json`; otherwise fail with a diff (`force` does not bypass this). A new, removed or re-described zone means `districts.json`/`overrides.json` need a human update, then the snapshot is refreshed in the same commit.
- Each day in `pipeline/zones/reference-days.json` equals the zone's published times, and its zone has data that year. It catches e-solat giving a code it has not announced to another area, which the drift check cannot see.
- Regression points in `pipeline/zones/checkpoints.json` resolve to the expected zone on the built GeoJSON (the Definition of done points, plus Ipoh PRK02, Teluk Intan PRK05, Parit Buntar PRK06, Kuala Rompin PHG07, Muadzam Shah PHG02, Pulau Tioman PHG01, Pulau Aur JHR01, Gunung Jerai KDH07, Genting Highlands PHG06 and one point per split or special zone).

### Workflow

- Triggers: `schedule` weekly (off-peak, e.g. Sunday 19:13 UTC), `workflow_dispatch` (with `force` input), push to `main` with `paths: ['pipeline/**', 'extension/src/shared/**', 'package*.json', '.github/workflows/publish-data.yml']` so other extension commits don't rebuild data. Steps: `npm ci` → typecheck → lint → test → fetch → zones → validate → upload → deploy. Only the keepalive job gets `actions: write`; the build job checks out without persisted credentials. `workflow_dispatch` also takes an optional `zone` input for a one-zone probe that skips deploy.
- Pages source = "GitHub Actions" (Settings → Pages). Deploy via `actions/upload-pages-artifact` + `actions/deploy-pages`. No `gh-pages` branch; generated JSON is never committed to `main`. Only deploy if validation passes.
- Repo must be public (free Pages, and helps EGO review).
- **60-day inactivity:** GitHub disables scheduled workflows in public repos after 60 days without repo activity. Published data changes only about once a year, so commits can't keep it alive. Instead every run re-enables its own workflow through the API (`gh api -X PUT repos/$GITHUB_REPOSITORY/actions/workflows/publish-data.yml/enable`, `permissions: actions: write`), the mechanism liskin/gh-workflow-keepalive uses. No bot commits to `main`. Still check the Actions tab each Oct–Dec when JAKIM publishes the next year.
- **Data URL stability:** the base URL `https://muhdlaziem.github.io/waktu-solat/v1/` is baked into every installed extension. The repo name and GitHub username are final; never rename either. No custom domain for now; if one is added later, keep the github.io URL serving (Pages redirects) and switch the default in a release.
- **First thing to verify:** e-solat may block or challenge data-centre IPs. Run one workflow fetching one zone (`zone=WLY01`) before building the rest. If blocked, report — options are a self-hosted runner or running the pipeline locally and pushing output.

### Zones GeoJSON

We own the zone mapping. mptwaktusolat/jakim.geojson (and its upstream nullifye/malaysia.geojson) has no licence, has been unmaintained since 2023, and has wrong codes (e.g. Kinta/Ipoh PRK01 instead of PRK02); don't use it except as a local cross-check.

Inputs (pinned in `pipeline/zones/sources.json`, checked by sha256, downloaded at build time, not committed):
- **DOSM districts:** `dosm-malaysia/data-open` `datasets/geodata/administrative_2_district.geojson` (160 districts). DOSM Open Data Licence: copy, redistribute, adapt, use in products; must not suggest DOSM endorses us.
- **geoBoundaries MYS ADM3** (mukims, CC BY 4.0): only for zones that cut a district.

Our files (`pipeline/zones/`, reviewed by the owner):
- `districts.json`: every DOSM district → code, from e-solat's zone descriptions and JAKIM's zone reference (`Lampiran B.pdf` on e-solat; dated 2018, so e-solat's current descriptions win on conflict).
- `splits.json`: zones that cut a district, as cut-outs from the district's default code. Sub-district shapes come from geoBoundaries ADM3: Hulu Perak → PRK04 Temengor/Belum (rest PRK03); Rompin → PHG02 Keratong + Bandar Muadzam Shah (rest PHG07; ADM3 has no Mukim Rompin to cut the other way); Gua Musang → KTN01 Mukim Relai (= Daerah Chiku; rest KTN02); Sarawak Ba'kelalan (Lawas) → SWK01, Merapok (Lawas) → SWK02, Long Busang (Bukit Mabong) → SWK04, Igan (Matu) → SWK08, Maludam (Pusa) → SWK11. Island parts are picked by a point: Mersing → JHR01 Pulau Aur/Pemanggil, Rompin → PHG01 Tioman, and Miri → SWK01 Bario, the district's detached inland part, about the size of the Bario sub-district. geoBoundaries has no sub-districts for Sabah, so Kinabatangan (split SBH01/SBH02 by e-solat) is wholly SBH01.
- `special.json`: special zones (KDH07, PHG05, PHG06 Genting/Fraser, PRK07, SBH06, SWK02 Patarikan) as centre + radius around JAKIM's reference coordinates (Lampiran B; Genting, Fraser, Genting Sempah and Janda Baik geocoded from OpenStreetMap), clipped to their state and cut out of the districts underneath so features never overlap. Circles of different codes must not overlap (the build checks). `clipToState: false` where the reference point falls outside DOSM's state boundary (SWK02 Patarikan lies just inside Sabah). They are approximations.
- `overrides.json`: exceptions keyed by year. Each holds for that year only, so a lasting change goes in `districts.json` and the years before it get the override. `districts` maps districts to that year's code (`null` = not known yet); `zones` replaces all of a state's zones in e-solat's list. Don't guess codes: use `null` unless the times match an official timetable.

`build-zones.ts` per year: assign codes → `-simplify 10% keep-shapes` on the DOSM districts → apply splits and cut in special zones at full detail (simplifying after the cuts flattens the small circles into chords; `-erase` uses `remove-slivers`, because DOSM and geoBoundaries draw the same border differently and the strips left of the district would keep its old code) → `-filter-fields name,state,jakim_code` → `precision=0.0001`. Do NOT dissolve; keep districts so remaps are data-only. Target < 1 MB; report actual size.

Attribution everywhere the polygons are published or bundled (`meta.json`, `pipeline/README.md`, prefs about row): "Zone boundaries: DOSM (Open Data Licence), geoBoundaries (CC BY 4.0)".

## TypeScript

### Extension (follows gjs.guide "TypeScript and LSP")

- Dev deps: `typescript` 6.0.x (typescript-eslint supports < 6.1; TS 7 lacks the API it needs), `@girs/gjs`, `@girs/gnome-shell` (pin to the installed GNOME major). No runtime deps.
- `ambient.d.ts`: `import "@girs/gjs"; import "@girs/gjs/dom"; import "@girs/gnome-shell/ambient"; import "@girs/gnome-shell/extensions/global";` so normal `gi://` and `resource:///` import paths type-check.
- `extension/tsconfig.json`: `module`/`moduleResolution` `NodeNext`, `target` `ES2022`, `strict`, `erasableSyntaxOnly`, `sourceMap` false, `removeComments` false, `rootDir` `extension/src`, `outDir` `dist/waktu-solat@muhdlaziem.github.io/` (shared/ compiles into `dist/.../shared/`, so the zip is self-contained).
- Imports use `.ts` extensions in TS source (`import { x } from './lib/zones.ts'`) with `allowImportingTsExtensions` + `rewriteRelativeImportExtensions`: Node's type stripping needs the real file name, and tsc rewrites them to `.js` in output.
- **Plain `tsc` only.** No esbuild/rollup bundling, no minification, no decorators or other features that emit helper boilerplate. EGO requires TypeScript be transpiled to well-formatted JavaScript; reviewers read `dist/`, and bundled output has been rejected.
- Run `prettier` over `dist/` after `tsc` as part of `build:ext` so output is consistently formatted (same config as the sources). tsc drops blank lines, so before prettier `eslint -c eslint.dist.config.js --fix dist` puts them back around classes, methods, top-level functions and imports.
- GObject subclasses: register in a static block, `class X extends Y { static { GObject.registerClass({GTypeName: ...}, this); } }`, as gnome-shell-extensions 51 does. The wrapping form `GObject.registerClass({...}, class extends ...)` types the constructor from the parent's `_init`, so custom constructor arguments fail to typecheck. No decorator libraries.
- `pack`: `npm run build`, then `gnome-extensions pack dist/waktu-solat@muhdlaziem.github.io --extra-source=lib --extra-source=prefs --extra-source=common --extra-source=shared --extra-source=data --extra-source=locale --schema=...` → `dist/waktu-solat@muhdlaziem.github.io.shell-extension.zip`. `locale/` comes from `build:ext` (not `--podir`), so the zip holds exactly what the dev symlink runs. The zip has no `gschemas.compiled`; `gnome-extensions install` compiles it. Verify zip contents.

### Pipeline

- Node 26 (native TS type stripping, no `ts-node`/`tsx`); CI uses the same major. Use only erasable TS syntax: no `enum`, no `namespace`, no parameter properties. `"erasableSyntaxOnly": true` in both tsconfigs.
- `pipeline/tsconfig.json` is typecheck-only (`noEmit`, `types: ["node"]`; TS 6 defaults `types` to `[]`) and includes `extension/src/shared/`, so shared code typechecks under both Node and GJS types.
- `npm run typecheck` runs `tsc --noEmit` for both tsconfigs. CI runs it before fetch.

### extension/src/shared/ rules

- No imports from `node:*`, `gi://*`, or `resource://*`. No `fetch`, no file I/O, no `Date` parsing of e-solat strings. Pure functions over plain data. Pass "now" in as an argument.

## Extension

### Target

- The installed GNOME Shell major (confirm with `gnome-shell --version` in phase 0), ESM only (`gi://...`, `resource:///org/gnome/shell/...`). No `imports.*`.
- Write for that one version. No version-sniffing, no `typeof x === 'function'` guards, no optional chaining on APIs that are guaranteed to exist. Add older versions later only via the EGO port guide, and only versions actually tested.
- Runs as GJS (compiled from TS), no runtime deps.

### Fetch chain (`common/source.ts`)

1. Local cache for `{zone, year}` exists and is < 7 days old → use it, no network.
2. Pages `v1/{year}/{zone}.json`.
3. Stale cache of any age that covers the whole year, before e-solat: a cached year stays right, while e-solat's times have no zone list to show that a code has moved to another area.
4. e-solat direct via `common/esolat.ts` (one duration POST + one month GET for the bearing, via `shared/normalize.ts`). A year that does not run from 1 January to 31 December counts as no data, so it is never cached. Skipped when Pages' `zones.json` for that year exists and leaves the zone out (retired): e-solat has nothing either, and every refresh (each enable, so each screen unlock) would ask it again.
5. Nothing → panel shows "—", retry with backoff (1m, 5m, 15m, cap 1h).

A zone that isn't a code (`[A-Z]{3}\d{2}`) gets nothing: codes come from published data (auto-detect, the prefs list) and become a cache file name and a URL path, so a bad one must never reach either.

Also refresh `v1/{year}/zones.json` + `zones.geojson` weekly into cache. Cached files age separately, so a year's file is downloaded together with its `zones.json` and saved only if both arrive; a changed list deletes the year's other cached files, so that published times and polygons never mix old and new codes. The polygons are cached with the list they came with, as one file (`<yyyy>-map.json`), so the code and the area that detection takes from them always belong together. Times straight from e-solat (step 4) have no list to check against. For both files the bundled copy of that year (every year published at build time) is the fallback; another year's copy is never used, since zones change between years. Year rollover: after Isha on 31 Dec, next prayer needs next year's file → prefetch from 15 December, from cache and Pages only (never e-solat: until JAKIM publishes, every refresh would ask it in vain). Next year's times are used only when both years' `zones.json` give the zone the same districts: a code can mean another area (Selangor 2027). Otherwise, or when a list cannot be loaded, the panel shows "—" after Isha until midnight. On 1 Jan the new year is the current year, so step 4 applies again.

### Zone resolution

- Point-in-polygon: ray casting, `Polygon` + `MultiPolygon`, inner rings. Per-feature bbox precheck. No hit → feature with the nearest polygon edge within ~20 km (handles coastlines), else null → keep current zone. A hit on a `null` code → "not published yet" state, keep current zone.
- GeoIP never decides the zone. A fix GeoClue labels GeoIP in its `Description` (`GeoIP…` from its IP source, `ipf fallback (from WiFi data)` when the Wi-Fi service answered by IP), or any fix coarser than 10 km, is too imprecise whatever zones it spans. GeoIP's accuracy is the service's guess, and an address can locate to another state: a ±25 km circle fits inside one zone around Kota Bharu, Miri, Bintulu, Kota Kinabalu, Sandakan and Tawau. The labels are readable text, not API (geoclue 2.8.2 `src/gclue-mozilla.c`, `src/gclue-ip.c`); if they change, the 10 km limit still catches GeoIP.
- Use the fix's accuracy (`zoneForFix`): while the current zone has an edge within it, keep the current zone, so a fix near a boundary never flips it; otherwise take the zone at the fix's centre. With GeoIP excluded every fix is within 10 km, about 22 s of solar time east–west, and each zone's times apply up to its edges, so either zone suits a place that close to their boundary. Not a failure.
- Zone retired (saved zone missing from the needed year's `zones.json`): while following the location (see GeoClue below), the current location is checked against that year's zones; otherwise (manual, or Location Services off) one notification opens prefs.
- Zone's area changed (same code, other districts than `zone-area` has): its times stay on show. Whoever sets `zone` (the prefs list, detection) first stores the area that its own list gives the code: that list can be a week old, and the times that then arrive can be for the code's new area. Following, the location is checked again with the polygons loaded anew; otherwise one notification opens prefs. Within a year e-solat also rewords its list, so there only a list with no district in common counts.
- Load GeoJSON lazily (auto-detect or prefs only), not at enable().
- Prefs zone dropdown built from `zones.json` (cached → bundled), and built again when `zone-area` changes: the Shell may have saved a newer list while the window is open.

### Location: GeoClue

- `import Geoclue from 'gi://Geoclue?version=2.0'`, accuracy `STREET`. The extension gets its own client with the Manager's `CreateClient` and D-Bus proxies (`ManagerProxy`, `ClientProxy`, `LocationProxy`), and deletes it with `DeleteClient` when it stops. Don't use `Geoclue.Simple` or `ClientProxy.create_full`: they call `GetClient`, which gives every caller in the Shell process one shared client (Shell's weather too), so stopping it or changing its accuracy affects them all. `Geoclue.Simple` also drops every location update in GJS until garbage collection runs (libgeoclue 2.8.2 keeps its finished init task in a weak pointer that the JS result object keeps alive). The typings' Promise form of `call_create_client` claims a string, but GJS returns `[ok, path]`, so call it with a callback and `call_create_client_finish`. CITY is GeoIP only (±25 km), too rough for district-sized zones. At STREET GeoClue looks up nearby Wi-Fi access points with its configured service (BeaconDB by default, set in `/etc/geoclue/geoclue.conf`): while the client runs it rescans every 10 s and asks the service again when the set of access points changes, answering repeats from its own 48 h cache (geoclue 2.8.2 `src/gclue-wifi.c`). Approximate answers are cached too, so a place just added to the service can stay approximate until GeoClue restarts. The extension itself sends the location nowhere. Where that service has no coverage the answer is still GeoIP, which never decides; BeaconDB needs at least two networks it knows to place a computer by Wi-Fi. Upstream since 2.8.0 (Fedora 45 has 2.8.2) and Debian/Ubuntu's 2.7.2 (Ubuntu 26.10) default to BeaconDB for Wi-Fi and GeoIP; a distro or admin may set another service, or none (then only GeoIP, so detection always fails and the user chooses the zone).
- No GPS: GeoClue starts only the sources whose accuracy is at most the client's (2.7.2 and 2.8.2 `src/gclue-locator.c`), and modem GPS and NMEA are EXACT, so a STREET client never uses them, nor a static `/etc/geolocation`. Deliberate: Wi-Fi is far finer than district-sized zones (near a boundary our simplified polygons are the larger error), few GNOME machines have a GPS GeoClue can use, and a following client at EXACT would keep the GNSS powered.
- Desktop ID `org.gnome.Shell`, as Shell's own `js/misc/weather.js` does; `/etc/geoclue/geoclue.conf` whitelists it (`allowed=true system=true`). The prefs process is not whitelisted, so detection runs only in the Shell process.
- Follow the location: while `auto-detect` and Location Services (`org.gnome.system.location` `enabled`, watched as Shell's `js/misc/weather.js` does) are both on, one client stays connected; after its first detection it gets a 1 km distance threshold, so GeoClue reports only moves of 1 km or more. Each report: coords → zone → GSettings, local only: the year's indexed polygons stay in memory while following, so a move reads no file and fetches nothing (with a cache older than a week and no network, each load would try Pages again). Either setting turning off, or `disable()` (the lock screen too), stops the client; unlocking connects again and checks the first fix. GeoClue's threshold ignores accuracy, so a precise fix within 1 km of a rough one is dropped; the next move, or "Detect now", corrects it. That is also why a new client starts with no threshold: GeoClue sends its GeoIP fix (±25 km) first and the Wi-Fi fix a few seconds later (geoclue 2.8.2 `src/gclue-service-client.c`).
- "Detect now" sets `detect-requested` to the current time, which the extension watches: it replaces the client with a new one. When not following, the new client stops after its detection. A request newer than `last-detected` (made while the extension was disabled, or cut short by the lock screen) is answered on enable. Prefs shows a spinner while the request is unanswered (`detect-requested` newer than `last-detected`), and after 30 s says the extension did not answer. Year rollover checks the current location against the new year's zones.
- A new client gives GeoIP 15 s for a Wi-Fi or cell fix to follow, silently; then the latest fix decides. Any failure (missing, denied, no fix within 15 s, only GeoIP) → keep existing zone, log once per attempt, and store why in `detect-failure` for prefs. A client with no fix at all after 15 s records the failure and keeps waiting (e.g. offline at login); the first fix that arrives is checked. A GeoClue error while following drops the client and connects again after 1, 5 and 15 minutes, then hourly, until a fix arrives.

### Settings (GSettings)

- Schema id `org.gnome.shell.extensions.waktu-solat`, path `/org/gnome/shell/extensions/waktu-solat/`, file `schemas/org.gnome.shell.extensions.waktu-solat.gschema.xml`.
- Declare `"settings-schema"` in `metadata.json`; call `this.getSettings()` with no arguments. Never hardcode the schema id in code.
- Keys:
  - `zone` (s, default `WLY01`), `auto-detect` (b, false), `last-detected` (x: Unix time; 0 = never; negative = minus the time of a failed detection, so that prefs can say so), `detect-requested` (x: Unix time of the last "Detect now"; always a change, unlike writing a key its current value, for which GSettings emits nothing)
  - `detected-unpublished` (b: the last detection found a place whose zone code is not published yet (`null` in `overrides.json`); prefs says so instead of the time)
  - `detect-failure` (s: why the last detection failed, read while `last-detected` is negative: `no-location` | `approximate` (only GeoIP; on a system without a Wi-Fi service this is every detection, so prefs says to choose the zone manually) | `unavailable` (GeoClue error) | `no-zone-data`)
  - `retired-notified` (s: `"<zone> <year>"` last told it has no prayer times, so that notification shows once, not at every unlock)
  - `zone-area` (s: `"<year> <zone> <districts>"` when the zone was chosen or last seen, to notice a code that now covers other districts; while following the location, the old value stays until detection confirms or changes the zone)
  - `notified-minute` (s: `"<date> <minute of day>"` of the last prayer notifications, so that unlocking within that minute does not show them again)
  - `notify` (b, true), `notify-before-minutes` (i, 0: minutes before each prayer to remind, on top of the notification at the time; 0 = no reminder)
  - `notify-sound` (b, false), `notify-sound-file-<prayer>` for `imsak`, `fajr`, `dhuhr`, `asr`, `maghrib`, `isha` (s: audio file path; empty = the sound theme's `alarm-clock-elapsed`)
  - `show-imsak`, `show-dhuha` (b)
  - `panel-format` (s: `name-countdown` | `name-time` | `countdown`)
  - `data-base-url` (s, default Pages URL), lets users/devs point elsewhere

### Scheduler

- Countdown has minute precision (`1h 23m`, `1h` on the hour, or `23m` under an hour). One timer, re-armed at each minute boundary (`GLib.timeout_add` with the ms to the next minute), so prayer times and notifications land on the minute. Never network from the tick.
- Build times as `GLib.DateTime` in Malaysia time, not system TZ: `common/clock.ts` uses a fixed UTC+8 offset (Malaysia has had no DST since 1982).
- Refetch triggers: enable, zone change, auto-detect or Location Services switched, day change, year rollover, resume from suspend (`prepare-for-sleep` from Shell's `resource:///org/gnome/shell/misc/loginManager.js`).
- Notify once per prayer per day via `MessageTray`/`Main.notify`. When imsak equals fajr (Perlis), show and notify fajr only.
- The same entries are listed, counted down to and notified: fajr, syuruk, dhuhr, asr, maghrib, isha, plus imsak and dhuha when their settings are on. Imsak is also listed on every day of Ramadan (Hijri month 9), whatever its setting, except where it equals fajr. On Fridays dhuhr is named Jumaat.
- Sound (`notify-sound`): only with the notification at fajr, dhuhr (Jumaat too), asr, maghrib and isha, and at imsak during Ramadan (`shared/prayer.ts` `hasSound`); never syuruk, dhuha, imsak outside Ramadan, or reminders. Each has its own file. It rides on Shell's `Notification.sound`, so Shell plays it only when it shows the banner (Do Not Disturb keeps it quiet). A chosen file plays through GStreamer (`gi://Gst`, imported on first play so the extension loads without it; Shell's libcanberra player reads only WAV and Ogg and is the fallback), with video sent to a `fakesink`. A file that cannot play falls back to the alarm. The sound stops when its notification is destroyed (its Stop button destroys it too) or the system goes to sleep, and is skipped when the banner shows over a minute late (Shell holds banners back during fullscreen). `Gst.init` can rescan GStreamer's plugin registry (through GStreamer's own `gst-plugin-scanner`) on the first play after a plugin update.
- Prefs previews a chosen file with `Gtk.MediaFile` (GTK 4 plays media through GStreamer, as the Shell's playbin does); rows on the alarm have no preview, since only the Shell plays the sound theme.

### Idioms and EGO compliance (mandatory)

Sources: EGO Review Guidelines and gjs.guide Best Practices (see References). `docs/ego-best-practices.md` wins on conflict.

**Lifecycle**
- The `Extension` subclass constructor creates nothing, connects nothing, schedules nothing, modifies nothing in Shell. Plain static data (`Map`, `RegExp`, constants) is fine; GObject instances (`Gio.Settings`, `St.Widget`, `Soup.Session`) are not static storage.
- `enable()` constructs components; `disable()` destroys them and nulls the references. Keep `enable()` and `disable()` adjacent in the class.
- Keep `extension.ts` and `prefs.ts` small; logic lives in modules.
- No `_destroyed` / `_enabled` guard flags. After `destroy()` the instance is dropped and never reused.

**Each class owns its cleanup (no spaghetti cleanup)**
- Whoever creates a signal connection, GLib source, `Soup.Session`, `Gio.Cancellable` or `GeoClue` client also releases it in its own `destroy()`.
- Custom `destroy()` order: (1) remove GLib sources, (2) disconnect signals, (3) cancel/release children and resources, (4) `super.destroy()` last.
- Remove every main-loop source in `destroy()`/`disable()`, even ones whose callback returns `GLib.SOURCE_REMOVE`.
- When a function that creates a timer can run repeatedly, remove the existing source on the line right before creating the new one.
- Prefer `connectObject(..., this)` / `disconnectObject(this)` where the installed Shell provides it; otherwise store handler ids and disconnect explicitly.

**Error handling**
- try/catch only around real failure paths: network requests, JSON parsing, file reads, GeoClue. Never around `destroy()`, `connect()`, `disconnect()`, `abort()`, `GLib.Source.remove()`.
- No defensive checks for things that can't be missing.

**GObject**
- `GObject.registerClass` with `constructor()` + `super(...)`, not `_init()`.
- `GTypeName` prefixed to avoid collisions (e.g. `WaktuSolatIndicator`).

**Process boundaries**
- Shell process (`extension.ts`, `lib/`) never imports `Gtk`, `Gdk`, `Adw`.
- Prefs process (`prefs.ts`, `prefs/`) never imports `Clutter`, `Meta`, `St`, `Shell`, or `resource:///org/gnome/shell/ui/*`.
- `common/` imports only Gio/GLib/Soup/GObject and `shared/`.

**I/O**
- All network and file I/O async (`Soup.Session.send_and_read_async`, `Gio.File.load_contents_async`/`replace_contents_async`, `Gio._promisify` + `async`/`await`). Every request takes a `Gio.Cancellable` owned by the caller and cancelled in its `destroy()`.
- No subprocesses. No `pip`/`npm` installs at runtime. No binaries.
- No deprecated modules: no `ByteArray` (use `TextDecoder`/`TextEncoder`), no `Lang`, no `Mainloop`.

**UI**
- Icons: `St.Icon` / `icon_name` in Shell, `Gtk.Image` in prefs. No emoji as icons, no ASCII-art progress.
- Prefs follow GNOME HIG: `Adw.PreferencesPage` / `PreferencesGroup` / `Adw.ComboRow`, `Adw.SwitchRow`, `Adw.SpinRow`, bound to GSettings with `settings.bind(...)`.
- All user-visible strings via `gettext` (`_()` from the Extension/ExtensionPreferences import); declare `"gettext-domain"` in metadata. Malay + English.

**Code style**
- Lines ≤ 200 chars (aim ≤ 100). Blank line between methods and classes.
- Clear names over comments. No comments restating code, explaining syntax, or reading like prompts/TODO notes to an assistant.
- Small single-responsibility modules; no file over ~400 lines.
- Lint with ESLint using GNOME's rules (`eslint-config-gnome`, git dependency pinned to the commit gnome-shell-extensions uses) + `typescript-eslint` + `eslint-config-prettier`; run it in `npm run lint` and CI.
- Logging: through the extension's logger, `this.getLogger()` in `extension.ts` and `prefs.ts`, passed to the classes that log; it prefixes each message with `[Waktu Solat]`. `warn`/`error` for real failures only. No info logs in normal operation, nothing per tick.

**metadata.json**
- Keys: `uuid`, `name`, `description`, `version-name`, `shell-version`, `url`, `settings-schema`, `gettext-domain`. Nothing else unless needed.
- `uuid`: `waktu-solat@muhdlaziem.github.io`. `name`: "Waktu Solat". `url`: https://github.com/muhdlaziem/waktu-solat.
- `version-name` is the version users see (`1.0.0`); see Releases. No `version`: EGO manages it, and Shell may upgrade or downgrade an extension that sets it.
- No `session-modes` (user mode only). `shell-version` lists only stable versions actually tested, never future ones; when it changes, update Requirements in both READMEs.
- `url` → the GitHub repo.
- `description` states that it fetches prayer times over the network from the project's GitHub Pages and falls back to e-solat.gov.my.

**Packaging**
- Zip contains only runtime files: `metadata.json`, compiled JS, `schemas/*.gschema.xml`, `stylesheet.css`, `data/<year>/zones.json`, `data/<year>/zones.geojson`, compiled `locale/` if any. No `.ts`, `.po`/`.pot`, build scripts, tests, `node_modules`, source maps.
- License: GPL-2.0-or-later (`LICENSE` at repo root, SPDX header in each source file). Attribute any code adapted from other extensions.
- No JAKIM or government logos/branding. Plain-text data attribution ("Data: JAKIM e-solat", "Zone boundaries: DOSM, geoBoundaries") is fine; never imply official endorsement.
- No telemetry, no analytics, no user data sent anywhere. The only outbound requests are data fetches.

**AI-generated code notice (gjs.guide policy)**
- Every generated extension source file (`extension/src/**`) starts with, after the SPDX header:
  ```
  // Generated with AI for personal use.
  // Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
  // and can maintain this code.
  ```
- Keep `removeComments: false` in tsconfig so it survives compilation.
- Only the owner removes it, file by file, after reviewing and understanding that file. Never remove it yourself. A leftover notice gets the submission flagged.
- Code must look like a careful human wrote it: no boilerplate, no speculative abstractions, no imaginary APIs. Verify every Shell/GJS API against the installed version before using it.

### Releases

Users install from GitHub Releases; the extension is not on EGO. Merging to `main` releases `version-name` once, when its `CHANGELOG.md` heading has no `(unreleased)` and it has no tag yet. `release.yml` makes the tag and the release, with the changelog section as its notes.

1. The first change after a release bumps `version-name` and adds `## <version> (unreleased)` at the top of `CHANGELOG.md`.
2. Every PR that users would notice adds a line there, in words for users, not a commit message.
3. To release, a PR named "Release <version>" replaces `(unreleased)` with the date, e.g. `## 1.0.0 (2027-01-31)`. Try the zip attached to its run first: merging publishes at once.

The READMEs link to the latest release's zip by name, so never rename the zip. The UUID names the install folder, so changing it after a release makes a second extension that users must install by hand.

### Dev loop

- `npm run install-ext` builds `dist/` and links it into `~/.local/share/gnome-shell/extensions/`.
- Nested shell: GNOME 45–48 `dbus-run-session -- gnome-shell --nested --wayland`; GNOME 49+ `gnome-shell --devkit`. Check `gnome-shell --version`.
- Scripted check without touching the real session: point `XDG_CONFIG_HOME`, `XDG_DATA_HOME` and `XDG_CACHE_HOME` at scratch dirs (symlink the dist into `$XDG_DATA_HOME/gnome-shell/extensions/`), then `dbus-run-session -- gnome-shell --headless --wayland --no-x11 --wayland-display <name> --virtual-monitor 1280x800`. A throwaway helper extension that sets `global.context.unsafe_mode = true` allows `org.gnome.Shell.Eval` and `org.gnome.Shell.Screenshot` over that private bus. Never enable unsafe mode in a real session.
- The headless shell still uses the real system bus, where it registers as GeoClue's agent for your user and replaces the real Shell (geoclue keeps one agent per user). When it exits, GeoClue has no agent and every location request in the real session waits until it times out. Afterwards run `sudo systemctl restart geoclue`: the real Shell registers again when the service reappears.
- Logs: `journalctl -f -o cat /usr/bin/gnome-shell | grep 'Waktu Solat'`; the prefs window logs to `/usr/bin/gjs` (it runs in `org.gnome.Shell.Extensions`). Prefs: `gnome-extensions prefs waktu-solat@muhdlaziem.github.io`.
- Pure logic lives in `extension/src/shared/` → `node --test tests/`. Anything touching GJS APIs stays outside shared/.

## Definition of done

- Pipeline: `node pipeline/fetch.ts --zone WLY01` works locally; full run + `validate.ts` passes; output sizes reported.
- `npm test` passes (unit tests with fixtures of real e-solat responses in `tests/fixtures/`).
- `npm run build` produces readable JS in `dist/`; spot-check one compiled file is formatted, not minified.
- PIP: KL (3.1478, 101.6953) → WLY01; Putrajaya (2.9264, 101.6964) → WLY01; Shah Alam (3.0733, 101.5185) → SGR03; Klang (3.0449, 101.4456) → SGR08; Kota Kinabalu (5.9804, 116.0735) → SBH07; George Town (5.4141, 100.3288) → PNG01. On mismatch, check the GeoJSON before the code.
- `npm run lint` passes on `extension/src`, `pipeline/` and `tests/`.
- Extension: enable/disable 3× in nested shell, no journal errors, no leaked sources. Kill network → falls back to cache cleanly.

## References

- **No third-party extension framework.** Use GNOME Shell's own modules directly (`Extension`, `PanelMenu`, `PopupMenu`, `St`, `MessageTray`; `ExtensionPreferences` + Adw for prefs). Don't add abstraction libraries.
- **Idiomatic patterns:** https://gitlab.gnome.org/GNOME/gnome-shell-extensions — GNOME's own extensions, kept current per release. Check out the branch/tag matching the installed GNOME major and copy patterns from there, not from older GitHub examples (pre-45 code uses `imports.*` and is wrong for this project).
- **Review rules + best practices:** `docs/ego-best-practices.md`, the raw Markdown of the gjs.guide best-practices doc (written by an EGO reviewer), from https://gitlab.gnome.org/World/javascript/gjs-guide/-/blob/main/docs/extensions/review-guidelines/best-practices.md. Download it in phase 0 if missing. It overrides anything in this file it contradicts; flag the conflict.
- **EGO review guidelines:** https://gjs.guide/extensions/review-guidelines/review-guidelines.html
- **TypeScript setup:** https://gjs.guide/extensions/development/typescript.html
- **API docs:** https://gjs-docs.gnome.org, and Shell's JS for the installed version. This system ships it only inside `libshell-*.so` and has no `gresource`, so read a clone of gnome-shell at the matching tag (51.2).
- **Prefs UI prototyping:** Workbench (Flathub), optional.

## Working style

- Small commits per module, sized so the owner can read and understand each one. The owner must be able to explain every line before EGO submission; prefer plain, obvious code over clever code.
- Ask before adding any dependency.
- Check installed GNOME APIs (gnome-shell source at the installed tag, gjs-docs.gnome.org) rather than guessing.
