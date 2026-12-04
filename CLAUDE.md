# Waktu Solat — GNOME Shell Extension + Static Data Pipeline

Panel indicator showing Malaysian prayer times (JAKIM e-solat): next prayer + countdown in the top bar, full day schedule in the dropdown, notification at each prayer time. Zone is auto-detected from location or chosen manually.

Two components in one repo:

1. **Data pipeline** (`pipeline/` + GitHub Action): fetches all zones from e-solat on a schedule, normalizes, publishes static JSON + zone GeoJSON to GitHub Pages. No server.
2. **Extension** (`extension/`): reads from Pages, caches locally, falls back to e-solat direct, then to bundled data.

Language: **TypeScript everywhere**. Extension compiled with plain `tsc` (no bundler) to readable ESM JS; pipeline runs on Node with native type stripping. See "TypeScript" below.

Rationale: users never hit JAKIM directly; data/zone fixes (e.g. Selangor 2027) ship as a commit, not an EGO release (EGO updates wait for manual review). Same pattern as mptwaktusolat/api-waktusolat-x (yearly batch import from e-solat, serve own copy), minus the server.

## Repo layout

```
.github/workflows/publish-data.yml   # cron + workflow_dispatch → build → deploy Pages
shared/                # pure TS, no Node or GJS APIs; imported by both sides
  schema.ts            # types for the v1 data contract
  normalize.ts         # raw e-solat → v1 schema (Malay months, entity decode, validation)
  pip.ts               # point-in-polygon
  prayer.ts            # next-prayer computation from a day list + "now"
  *.test.ts            # node --test
pipeline/
  fetch.ts             # fetch all zones from e-solat
  validate.ts          # sanity checks; fails the workflow on bad data
  build-geojson.sh     # mapshaper pipeline for zones.geojson
  zones-overrides.json # manual jakim_code remaps per district (e.g. Selangor 2027)
site/                  # Pages build output (gitignored)
extension/
  src/                 # TS sources, organized by the process they run in
    extension.ts       # small entry point: enable() builds components, disable() destroys them
    prefs.ts           # small entry point: ExtensionPreferences, builds pages from prefs/
    lib/               # Shell process only (may use St, Clutter, Main, PanelMenu, MessageTray)
      indicator.ts     # PanelMenu.Button subclass
      scheduler.ts     # timers, notifications (uses shared/prayer.ts)
      location.ts      # GeoClue one-shot
    prefs/             # prefs process only (Gtk, Adw; never St/Clutter/Meta/Shell)
      generalPage.ts
      zonePage.ts
    common/            # used by BOTH processes: Gio/GLib/Soup only, never St/Clutter/Gtk/Gdk/Adw
      source.ts        # fetch chain: Pages → e-solat direct → cache; Soup 3 async
      esolat.ts        # direct e-solat client (uses shared/normalize.ts)
      cache.ts         # GLib.get_user_cache_dir()/waktu-solat@muhdlaziem/<zone>-<yyyy>.json
      zones.ts         # load GeoJSON (uses shared/pip.ts), zone list
  static/              # copied as-is into dist/
    metadata.json
    stylesheet.css
    schemas/org.gnome.shell.extensions.waktu-solat.gschema.xml
    data/zones.geojson # bundled fallback (synced from pipeline output)
  ambient.d.ts
  tsconfig.json
dist/waktu-solat@muhdlaziem/  # build output = what gets installed / packed (gitignored)
package.json           # scripts: build, build:ext, test, pipeline, pack, install-ext
```

## Published data contract (Pages)

Base: `https://muhdlaziem.github.io/waktu-solat/v1/` (repo: https://github.com/muhdlaziem/waktu-solat)

- `v1/meta.json` — `{ "generatedAt": ISO, "years": [2026, 2027], "zonesVersion": "<sha or date>", "source": "e-solat.gov.my" }`
- `v1/zones.json` — `[{ "code": "WLY01", "state": "WLY", "stateName": "Wilayah Persekutuan", "districts": ["Kuala Lumpur", "Putrajaya"] }]`
- `v1/zones.geojson` — simplified district polygons, `properties: { name, state, jakim_code }`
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
  ISO dates, `HH:MM` local MYT. One file per zone per year. `v1` is frozen once released; breaking changes go to `v2`.

Both the pipeline and the extension's direct e-solat client use `shared/normalize.ts`, so there is one normalizer and the output is identical by construction.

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

Bulk option: mptwaktusolat/api-waktusolat-x uses `esolatApi/takwimsolat&period=duration` in `app/Console/Commands/Resource/FetchWaktuSolatFromSource.php`. **Read that file first** and mirror its request (method, params like date range, headers) instead of guessing. Prefer `period=duration` for full-year fetch per zone; fall back to 12× `period=month`.

Gotchas:
- Malay month abbreviations in `date`: Jan, Feb, Mac, Apr, Mei, Jun, Jul, Ogo, Sep, Okt, Nov, Dis. Explicit map; never `new Date(str)`.
- `bearing` is HTML-entity encoded → decode.
- `status` != `"OK!"` → failure.
- Be polite: sequential requests, ~1–2s delay between zones, retry with backoff (3 attempts), descriptive User-Agent with repo URL.
- JAKIM publishes the next year around Oct–Dec. Pipeline fetches current year + next year if available; missing next year is not an error.

### Validation (fail the workflow, don't publish bad data)

- Every zone in `zones.json` has a file for the current year.
- Day count = 365/366 for complete years.
- Per day: `imsak < fajr < syuruk < dhuha < dhuhr < asr < maghrib < isha`.
- No zone file shrinks vs the previously published version (fetch live `meta.json`/files and compare) unless `workflow_dispatch` input `force=true`.
- Every `jakim_code` in `zones.geojson` exists in `zones.json` and vice versa.

### Workflow

- Triggers: `schedule` weekly (off-peak, e.g. Sunday 19:13 UTC), `workflow_dispatch` (with `force` input), push with `paths: ['pipeline/**', 'shared/**', '.github/workflows/publish-data.yml']` so extension-only commits don't rebuild data.
- Pages source = "GitHub Actions" (Settings → Pages). Deploy via `actions/upload-pages-artifact` + `actions/deploy-pages`. No `gh-pages` branch; generated JSON is never committed to `main`. Only deploy if validation passes.
- Repo must be public (free Pages, and helps EGO review).
- **60-day inactivity:** GitHub disables scheduled workflows in public repos after 60 days without repo activity. When published data changes, the workflow commits `data-version.json` (`{ generatedAt, years, contentHash }`) back to `main` with `[skip ci]`; that commit keeps the schedule alive. Needs `permissions: contents: write`. Still check the Actions tab each Oct–Dec when JAKIM publishes the next year.
- **Data URL stability:** the base URL `https://muhdlaziem.github.io/waktu-solat/v1/` is baked into every installed extension. The repo name and GitHub username are final; never rename either. No custom domain for now; if one is added later, keep the github.io URL serving (Pages redirects) and switch the default in a release.
- **First thing to verify:** e-solat may block or challenge data-centre IPs. Run one workflow fetching one zone before building the rest. If blocked, report — options are a self-hosted runner or running the pipeline locally and pushing output.

### Zones GeoJSON

Source: `malaysia.district-jakim.geojson` from https://github.com/mptwaktusolat/jakim.geojson (fork of nullifye/malaysia.geojson).

- `build-geojson.sh`: download pinned commit → apply `zones-overrides.json` (district name+state → jakim_code) → `mapshaper -simplify 10% keep-shapes -filter-fields name,state,jakim_code -o precision=0.0001`. Do NOT dissolve; keep districts so remaps are data-only.
- Target < 1 MB. Report actual size.
- **Selangor 2027:** from 1 Jan 2027 Selangor moves from 3 zones to 9 per-district zones. New codes unknown as of Dec 2026. When e-solat's zone list shows them, add entries to `zones-overrides.json`. Don't guess codes.
- **License:** jakim.geojson has no stated license. Check upstream nullifye/malaysia.geojson; record in `pipeline/README.md` before publishing.

## TypeScript

### Extension (follows gjs.guide "TypeScript and LSP")

- Dev deps: `typescript`, `@girs/gjs`, `@girs/gnome-shell` (pin to the installed GNOME major). No runtime deps.
- `ambient.d.ts`: `import "@girs/gjs"; import "@girs/gjs/dom"; import "@girs/gnome-shell/ambient"; import "@girs/gnome-shell/extensions/global";` so normal `gi://` and `resource:///` import paths type-check.
- `tsconfig.json`: `module`/`moduleResolution` `NodeNext`, `target` `ES2022`, `strict`, `sourceMap` false, `removeComments` false, `outDir` into `dist/waktu-solat@muhdlaziem/`, `rootDir` covering `extension/src` and `shared/` so shared modules compile into the extension output (the zip must be self-contained).
- Imports use `.js` extensions in TS source (`import { x } from './lib/zones.js'`), as NodeNext requires.
- **Plain `tsc` only.** No esbuild/rollup bundling, no minification, no decorators or other features that emit helper boilerplate. EGO requires TypeScript be transpiled to well-formatted JavaScript; reviewers read `dist/`, and bundled output has been rejected.
- Run `prettier` over `dist/` after `tsc` as part of `build:ext` so output is consistently formatted.
- GObject subclasses: use `GObject.registerClass({ GTypeName: ... }, class extends ...)` as in plain GJS. No decorator libraries.
- `pack`: `gnome-extensions pack dist/waktu-solat@muhdlaziem --extra-source=lib --extra-source=prefs --extra-source=common --extra-source=shared --schema=schemas/...` (adjust to actual layout); verify zip contents.

### Pipeline

- Node 24 (native TS type stripping, no `ts-node`/`tsx`). Use only erasable TS syntax: no `enum`, no `namespace`, no parameter properties. Set `"erasableSyntaxOnly": true` in the tsconfig used for typechecking.
- `npm run typecheck` runs `tsc --noEmit` across `shared/`, `pipeline/`, `extension/src/`. CI runs it before fetch.

### shared/ rules

- No imports from `node:*`, `gi://*`, or `resource://*`. No `fetch`, no file I/O, no `Date` parsing of e-solat strings. Pure functions over plain data. Pass "now" in as an argument.

## Extension

### Target

- The installed GNOME Shell major (confirm with `gnome-shell --version` in phase 0), ESM only (`gi://...`, `resource:///org/gnome/shell/...`). No `imports.*`.
- Write for that one version. No version-sniffing, no `typeof x === 'function'` guards, no optional chaining on APIs that are guaranteed to exist. Add older versions later only via the EGO port guide, and only versions actually tested.
- Runs as GJS (compiled from TS), no runtime deps.

### Fetch chain (`common/source.ts`)

1. Local cache for `{zone, year}` exists and is < 7 days old → use it, no network.
2. Pages `v1/{year}/{zone}.json`.
3. e-solat direct via `common/esolat.ts` (12× month or duration, via `shared/normalize.ts`).
4. Stale cache of any age.
5. Nothing → panel shows "—", retry with backoff (1m, 5m, 15m, cap 1h).

Also refresh `v1/zones.geojson` + `zones.json` weekly into cache; bundled copy is the fallback. Year rollover: after Isha on 31 Dec, next prayer needs next year's file → prefetch in late December.

### Zone resolution

- Point-in-polygon: ray casting, `Polygon` + `MultiPolygon`, inner rings. Per-feature bbox precheck. No hit → nearest feature within ~20 km by bbox centre, else null → keep current zone.
- Load GeoJSON lazily (auto-detect or prefs only), not at enable().
- Prefs zone dropdown built from `zones.json` (cached → bundled).

### Location: GeoClue

- `import Geoclue from 'gi://Geoclue?version=2.0'`, `Geoclue.Simple.new(...)` async, accuracy `CITY`.
- Desktop ID needed for authorization under gnome-shell is uncertain — try and verify; document what works.
- One-shot: coords → zone → GSettings → release client. Re-run on "Detect now" in prefs, or on enable if `auto-detect` and last detection > 24h.
- Any failure (missing, denied, 15s timeout) → keep existing zone, log once.

### Settings (GSettings)

- Schema id `org.gnome.shell.extensions.waktu-solat`, path `/org/gnome/shell/extensions/waktu-solat/`, file `schemas/org.gnome.shell.extensions.waktu-solat.gschema.xml`.
- Declare `"settings-schema"` in `metadata.json`; call `this.getSettings()` with no arguments. Never hardcode the schema id in code.
- Keys:
  - `zone` (s, default `WLY01`), `auto-detect` (b, false), `last-detected` (x)
  - `notify` (b, true), `notify-before-minutes` (i, 0)
  - `show-imsak`, `show-dhuha` (b)
  - `panel-format` (s: `name-countdown` | `name-time` | `countdown`)
  - `data-base-url` (s, default Pages URL), lets users/devs point elsewhere

### Scheduler

- 1s tick only while the countdown is visible in the panel; else 30–60s. Never network from the tick.
- Build times as `GLib.DateTime` in `Asia/Kuala_Lumpur`, not system TZ.
- Refetch triggers: enable, zone change, year rollover, resume from suspend (`org.freedesktop.login1` `PrepareForSleep`).
- Notify once per prayer per day via `MessageTray`/`Main.notify`.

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
- Lint with ESLint using GNOME Shell's rules (adapted for TS); run it in `npm run lint` and CI.
- Logging: `console.error`/`console.warn` for real failures only. No info logs in normal operation, nothing per tick.

**metadata.json**
- Keys: `uuid`, `name`, `description`, `shell-version`, `url`, `settings-schema`, `gettext-domain`. Nothing else unless needed.
- `uuid`: `waktu-solat@muhdlaziem`. `name`: "Waktu Solat". `url`: https://github.com/muhdlaziem/waktu-solat.
- No `version` (EGO-managed). No `session-modes` (user mode only). `shell-version` lists only stable versions actually tested, never future ones.
- `url` → the GitHub repo.
- `description` states that it fetches prayer times over the network from the project's GitHub Pages and falls back to e-solat.gov.my.

**Packaging**
- Zip contains only runtime files: `metadata.json`, compiled JS, `schemas/*.gschema.xml`, `stylesheet.css`, `data/zones.geojson`, compiled `locale/` if any. No `.ts`, `.po`/`.pot`, build scripts, tests, `node_modules`, source maps.
- License: GPL-2.0-or-later (`LICENSE` at repo root, SPDX header in each source file). Attribute any code adapted from other extensions.
- No JAKIM or government logos/branding. Plain-text data attribution ("Data: JAKIM e-solat") is fine.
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

### Dev loop

- `npm run build:ext`, then symlink `dist/waktu-solat@muhdlaziem` → `~/.local/share/gnome-shell/extensions/`.
- Nested shell: GNOME 45–48 `dbus-run-session -- gnome-shell --nested --wayland`; GNOME 49+ `gnome-shell --devkit`. Check `gnome-shell --version`.
- Logs: `journalctl -f -o cat /usr/bin/gnome-shell`. Prefs: `gnome-extensions prefs waktu-solat@muhdlaziem`.
- Pure logic lives in `shared/` → `node --test`. Anything touching GJS APIs stays in `extension/src/`.

## Definition of done

- Pipeline: `node pipeline/fetch.ts --zone WLY01` works locally; full run + `validate.ts` passes; output sizes reported.
- `npm test` passes (shared/ unit tests with fixtures of real e-solat responses in `shared/fixtures/`).
- `npm run build` produces readable JS in `dist/`; spot-check one compiled file is formatted, not minified.
- PIP: KL (3.1478, 101.6953) → WLY01; Putrajaya (2.9264, 101.6964) → WLY01; Shah Alam (3.0733, 101.5185) → SGR01; Klang (3.0449, 101.4456) → SGR03; Kota Kinabalu (5.9804, 116.0735) → SBH07; George Town (5.4141, 100.3288) → PNG01. On mismatch, check the GeoJSON before the code.
- `npm run lint` passes on `extension/src` and `shared/`.
- Extension: enable/disable 3× in nested shell, no journal errors, no leaked sources. Kill network → falls back to cache cleanly.

## References

- **No third-party extension framework.** Use GNOME Shell's own modules directly (`Extension`, `PanelMenu`, `PopupMenu`, `St`, `MessageTray`; `ExtensionPreferences` + Adw for prefs). Don't add abstraction libraries.
- **Idiomatic patterns:** https://gitlab.gnome.org/GNOME/gnome-shell-extensions — GNOME's own extensions, kept current per release. Check out the branch/tag matching the installed GNOME major and copy patterns from there, not from older GitHub examples (pre-45 code uses `imports.*` and is wrong for this project).
- **Review rules + best practices:** `docs/ego-best-practices.md`, the raw Markdown of the gjs.guide best-practices doc (written by an EGO reviewer), from https://gitlab.gnome.org/World/javascript/gjs-guide/-/blob/main/docs/extensions/review-guidelines/best-practices.md. Download it in phase 0 if missing. It overrides anything in this file it contradicts; flag the conflict.
- **EGO review guidelines:** https://gjs.guide/extensions/review-guidelines/review-guidelines.html
- **TypeScript setup:** https://gjs.guide/extensions/development/typescript.html
- **API docs:** https://gjs-docs.gnome.org, and the installed Shell JS under `/usr/share/gnome-shell/` (or extract from `libshell-*.so` resources via `gresource` if not shipped as files).
- **Prefs UI prototyping:** Workbench (Flathub), optional.

## Working style

- Small commits per module, sized so the owner can read and understand each one. The owner must be able to explain every line before EGO submission; prefer plain, obvious code over clever code.
- Ask before adding any dependency.
- Check installed GNOME APIs (`/usr/share/gnome-shell/`, gjs-docs.gnome.org) rather than guessing.
