// SPDX-License-Identifier: GPL-2.0-or-later

// Fetches prayer times for every zone (or one, with --zone) for this year and, from October,
// next year (or one year, with --year) from e-solat, applies pipeline/corrections.json, and writes the v1 files into site/v1/.

import {parseArgs} from 'node:util';

import {buildZoneYear, normalizeDays} from '../extension/src/shared/normalize.ts';
import type {Meta, Prayer, PrayerDay, ZoneInfo} from '../extension/src/shared/schema.ts';
import type {YearOverrides} from './build-zones.ts';
import {fetchMonth, fetchYear, fetchZoneList, splitDescription, zonesOfYear} from './esolat.ts';
import type {EsolatZone} from './esolat.ts';
import {
    CORRECTIONS_FILE,
    currentMytYear,
    LIVE_ZONE_LIST_FILE,
    readJson,
    SITE_V1_DIR,
    writeJson,
    yearsToFetch,
    ZONES_DATA_DIR,
} from './files.ts';

export const ATTRIBUTION = [
    'Prayer times: JAKIM e-solat (e-solat.gov.my)',
    'Zone boundaries: Department of Statistics Malaysia (DOSM), Open Data Licence',
    'Zone boundaries: geoBoundaries (CC BY 4.0)',
];

/** A known typo in e-solat's data, fixed only while e-solat still publishes the typo. */
interface Correction {
    zone: string;
    date: string;
    prayer: Prayer;
    published: string;
    corrected: string;
    reason: string;
}

function applyCorrections(zone: string, days: PrayerDay[], corrections: Correction[]): void {
    for (const fix of corrections.filter(correction => correction.zone === zone)) {
        const day = days.find(candidate => candidate.date === fix.date);
        if (!day) continue;
        if (day[fix.prayer] !== fix.published) {
            throw new Error(
                `corrections.json: e-solat now has ${fix.prayer} ${day[fix.prayer]} on ${fix.date}, ` +
                    `not ${fix.published}; remove or update the correction`
            );
        }
        day[fix.prayer] = fix.corrected;
    }
}

function toZoneInfo(zone: EsolatZone): ZoneInfo {
    return {
        code: zone.code,
        state: zone.code.slice(0, 3),
        stateName: zone.stateName,
        districts: splitDescription(zone.description),
    };
}

async function main(): Promise<void> {
    const {values} = parseArgs({options: {zone: {type: 'string'}, year: {type: 'string'}}});
    const thisYear = currentMytYear();
    const years = values.year ? [Number(values.year)] : yearsToFetch();
    const corrections = await readJson<Correction[]>(CORRECTIONS_FILE);
    const past = corrections.filter(fix => Number(fix.date.slice(0, 4)) < thisYear);
    if (past.length > 0) {
        const entries = past.map(fix => `${fix.zone} ${fix.date}`).join(', ');
        throw new Error(`corrections.json: ${entries} no longer fetched; remove`);
    }

    const esolatZones = await fetchZoneList();
    await writeJson(LIVE_ZONE_LIST_FILE, esolatZones, true);
    const overrides = await readJson<Record<string, YearOverrides>>(
        `${ZONES_DATA_DIR}/overrides.json`
    );
    const targets = years.map(year => ({
        year,
        zones: zonesOfYear(esolatZones, overrides[year]?.zones).filter(
            zone => !values.zone || zone.code === values.zone
        ),
    }));
    if (targets.every(({zones}) => zones.length === 0))
        throw new Error(`No zone ${values.zone} in ${years.join(' or ')}`);

    const bearings = new Map<string, string | undefined>();
    const publishedYears: number[] = [];
    const failures: string[] = [];
    for (const {year, zones} of targets) {
        const published: ZoneInfo[] = [];
        for (const zone of zones) {
            const {code} = zone;
            try {
                const days = normalizeDays(await fetchYear(code, year));
                console.log(`${year}/${code}: ${days ? `${days.length} days` : 'no data'}`);
                if (!days) continue;
                applyCorrections(code, days, corrections);
                if (!bearings.has(code)) bearings.set(code, (await fetchMonth(code)).bearing);
                const zoneYear = buildZoneYear(code, year, days, bearings.get(code));
                await writeJson(`${SITE_V1_DIR}/${year}/${code}.json`, zoneYear);
                published.push(toZoneInfo(zone));
            } catch (error) {
                failures.push(`${year}/${code}: ${error instanceof Error ? error.message : error}`);
                console.error(`${year}/${code} FAILED`);
            }
        }
        if (published.length === 0) continue;
        await writeJson(`${SITE_V1_DIR}/${year}/zones.json`, published);
        publishedYears.push(year);
    }
    if (publishedYears.length === 0) failures.push('No zone has data');

    const meta: Meta = {
        generatedAt: new Date().toISOString(),
        years: publishedYears,
        zonesVersion: process.env.GITHUB_SHA ?? 'local',
        source: 'e-solat.gov.my',
        attribution: ATTRIBUTION,
    };
    await writeJson(`${SITE_V1_DIR}/meta.json`, meta);

    if (failures.length > 0) {
        console.error(`\n${failures.length} zone(s) failed:\n${failures.join('\n')}`);
        process.exitCode = 1;
    }
}

await main();
