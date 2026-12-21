// SPDX-License-Identifier: GPL-2.0-or-later

// Checks site/v1/ before it is published. Any failure exits non-zero so the workflow
// never deploys bad data. --force skips only the "no file shrinks" comparison.

import {existsSync} from 'node:fs';
import {isDeepStrictEqual, parseArgs} from 'node:util';

import {checkDayOrder} from '../extension/src/shared/normalize.ts';
import {findZone, indexZones} from '../extension/src/shared/pip.ts';
import {addDays} from '../extension/src/shared/prayer.ts';
import type {
    Meta,
    Position,
    Prayer,
    ZoneCollection,
    ZoneInfo,
    ZoneYear,
} from '../extension/src/shared/schema.ts';
import type {YearOverrides} from './build-zones.ts';
import {zonesOfYear} from './esolat.ts';
import type {EsolatZone} from './esolat.ts';
import {
    currentMytYear,
    LIVE_ZONE_LIST_FILE,
    readJson,
    SITE_V1_DIR,
    ZONES_DATA_DIR,
} from './files.ts';

const PUBLISHED_URL = 'https://muhdlaziem.github.io/waktu-solat/v1';

interface Checkpoint {
    name: string;
    at: Position;
    code: string;
    byYear?: Record<string, string | null>;
}

/** A day of a zone's times from another official timetable. */
type ReferenceDay = {zone: string; date: string} & Partial<Record<Prayer, string>>;

const failures: string[] = [];

function fail(message: string): void {
    failures.push(message);
}

function isLeapYear(year: number): boolean {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function checkZoneList(live: EsolatZone[], snapshot: EsolatZone[]): void {
    const before = new Map(snapshot.map(zone => [zone.code, zone]));
    const after = new Map(live.map(zone => [zone.code, zone]));
    for (const [code, zone] of after) {
        const old = before.get(code);
        if (!old) fail(`e-solat added zone ${code} (${zone.stateName}: ${zone.description})`);
        else if (!isDeepStrictEqual(old, zone))
            fail(`e-solat changed ${code}: "${old.description}" -> "${zone.description}"`);
    }
    for (const code of before.keys()) {
        if (!after.has(code)) fail(`e-solat removed zone ${code}`);
    }
}

/** Next year may stop short of 31 December while JAKIM is still publishing it. */
function checkZoneYear(file: ZoneYear, code: string, year: number, isNextYear: boolean): void {
    const expectedDays = isLeapYear(year) ? 366 : 365;
    if (file.zone !== code || file.year !== year)
        fail(`${year}/${code}: header says ${file.zone} ${file.year}`);
    if (file.days.length > expectedDays || (!isNextYear && file.days.length < expectedDays))
        fail(`${year}/${code}: ${file.days.length} days, expected ${expectedDays}`);
    if (file.days[0]?.date !== `${year}-01-01`)
        fail(`${year}/${code}: does not start on 1 January`);
    file.days.forEach((day, i) => {
        if (i > 0 && day.date !== addDays(file.days[i - 1].date, 1))
            fail(`${year}/${code}: ${day.date} does not follow ${file.days[i - 1].date}`);
        try {
            checkDayOrder(day);
        } catch (error) {
            fail(`${year}/${code}: ${(error as Error).message}`);
        }
    });
}

/** Times that stop matching mean that e-solat may have given the code to another area. */
function checkReferenceDays(file: ZoneYear, references: ReferenceDay[]): void {
    for (const {zone, date, ...times} of references) {
        if (zone !== file.zone || !date.startsWith(`${file.year}-`)) continue;
        const day = file.days.find(candidate => candidate.date === date);
        for (const [prayer, expected] of Object.entries(times)) {
            const published = day?.[prayer as Prayer];
            if (published !== expected)
                fail(`${zone} ${date}: ${prayer} is ${published}, reference says ${expected}`);
        }
    }
}

/** Polygons may use the `unpublished` codes: zones e-solat lists with no `year` data yet. */
function checkGeojson(
    year: number,
    geojson: ZoneCollection,
    listed: Set<string>,
    overrides: YearOverrides,
    unpublished: Set<string>
): void {
    const pending = new Set(
        Object.entries(overrides.districts ?? {})
            .filter(([, code]) => code === null)
            .map(([key]) => key.split('|')[1])
    );
    const covered = new Set<string>();
    for (const {properties} of geojson.features) {
        const code = properties.jakim_code;
        if (code === null) {
            if (!pending.has(properties.name))
                fail(`${year}/zones.geojson: ${properties.name} has no code`);
        } else if (listed.has(code)) {
            covered.add(code);
        } else if (!unpublished.has(code)) {
            fail(
                `${year}/zones.geojson: ${properties.name} uses ${code}, which has no ${year} data`
            );
        }
    }
    for (const code of listed) {
        if (!covered.has(code)) fail(`${year}/zones.geojson: no polygon for ${code}`);
    }
}

function checkCheckpoints(year: number, geojson: ZoneCollection, checkpoints: Checkpoint[]): void {
    const index = indexZones(geojson);
    for (const point of checkpoints) {
        const expected =
            point.byYear && String(year) in point.byYear ? point.byYear[year] : point.code;
        const found = findZone(index, point.at);
        if (found === null) fail(`${year}: ${point.name} is in no zone, expected ${expected}`);
        else if (found.jakim_code !== expected)
            fail(
                `${year}: ${point.name} is in ${found.jakim_code} (${found.name}), expected ${expected}`
            );
    }
}

async function fetchPublished<T>(path: string): Promise<T | null> {
    const response = await fetch(`${PUBLISHED_URL}/${path}`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status} for published ${path}`);
    return (await response.json()) as T;
}

/** Past years may go: from 1 January the build no longer fetches last year. */
async function checkNothingShrinks(
    dayCounts: Map<string, number>,
    thisYear: number
): Promise<void> {
    const published = await fetchPublished<Meta>('meta.json');
    if (!published) {
        console.warn('Nothing published yet; skipping the shrink check.');
        return;
    }
    for (const year of published.years.filter(candidate => candidate >= thisYear)) {
        const zones = (await fetchPublished<ZoneInfo[]>(`${year}/zones.json`)) ?? [];
        for (const {code} of zones) {
            const file = await fetchPublished<ZoneYear>(`${year}/${code}.json`);
            const ours = dayCounts.get(`${year}/${code}`) ?? 0;
            if (file && ours < file.days.length)
                fail(`${year}/${code}: ${ours} days, published version has ${file.days.length}`);
        }
    }
}

async function main(): Promise<void> {
    const {values} = parseArgs({options: {force: {type: 'boolean', default: false}}});
    const meta = await readJson<Meta>(`${SITE_V1_DIR}/meta.json`);
    const live = await readJson<EsolatZone[]>(LIVE_ZONE_LIST_FILE);
    const snapshot = await readJson<EsolatZone[]>(`${ZONES_DATA_DIR}/esolat-zones.json`);
    const overrides = await readJson<Record<string, YearOverrides>>(
        `${ZONES_DATA_DIR}/overrides.json`
    );
    const checkpoints = await readJson<Checkpoint[]>(`${ZONES_DATA_DIR}/checkpoints.json`);
    const references = await readJson<ReferenceDay[]>(`${ZONES_DATA_DIR}/reference-days.json`);

    checkZoneList(live, snapshot);
    const thisYear = currentMytYear();
    if (!meta.years.includes(thisYear)) fail(`meta.json has no ${thisYear}`);

    const dayCounts = new Map<string, number>();
    for (const year of meta.years) {
        const isNextYear = year > thisYear;
        const zones = await readJson<ZoneInfo[]>(`${SITE_V1_DIR}/${year}/zones.json`);
        for (const {code} of zones) {
            const file = await readJson<ZoneYear>(`${SITE_V1_DIR}/${year}/${code}.json`);
            checkZoneYear(file, code, year, isNextYear);
            checkReferenceDays(file, references);
            dayCounts.set(`${year}/${code}`, file.days.length);
        }
        const listed = new Set(zones.map(zone => zone.code));
        const expected = zonesOfYear(live, overrides[year]?.zones).map(zone => zone.code);
        const unpublished = new Set(expected.filter(code => !listed.has(code)));
        if (!isNextYear) {
            for (const code of unpublished) fail(`${year}/${code}: no data this year`);
        }
        const geojsonPath = `${SITE_V1_DIR}/${year}/zones.geojson`;
        if (!existsSync(geojsonPath)) {
            fail(`${year}/zones.geojson is missing; run npm run zones`);
            continue;
        }
        const geojson = await readJson<ZoneCollection>(geojsonPath);
        checkGeojson(year, geojson, listed, overrides[year] ?? {}, unpublished);
        checkCheckpoints(year, geojson, checkpoints);
    }

    for (const {zone, date} of references) {
        const year = date.slice(0, 4);
        if (Number(year) >= thisYear && !dayCounts.has(`${year}/${zone}`))
            fail(`${year}/${zone}: no data, but reference-days.json has ${date}`);
    }

    if (!values.force) await checkNothingShrinks(dayCounts, thisYear);

    if (failures.length > 0) {
        console.error(`Validation failed:\n- ${failures.join('\n- ')}`);
        process.exitCode = 1;
    } else {
        console.log(`Validation passed for ${meta.years.join(', ')}.`);
    }
}

await main();
