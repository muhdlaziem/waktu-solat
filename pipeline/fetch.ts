// SPDX-License-Identifier: GPL-2.0-or-later

// Fetches prayer times for every zone (or one, with --zone) for this year and next year
// from e-solat, and writes the v1 files into site/v1/.

import {parseArgs} from 'node:util';

import {buildZoneYear, normalizeDays} from '../extension/src/shared/normalize.ts';
import type {Meta, PrayerDay, ZoneInfo, ZoneYear} from '../extension/src/shared/schema.ts';
import {fetchMonth, fetchYear, fetchZoneList, splitDescription} from './esolat.ts';
import type {EsolatZone} from './esolat.ts';
import {currentMytYear, LIVE_ZONE_LIST_FILE, SITE_V1_DIR, writeJson} from './files.ts';

export const ATTRIBUTION = [
    'Prayer times: JAKIM e-solat (e-solat.gov.my)',
    'Zone boundaries: Department of Statistics Malaysia (DOSM), Open Data Licence',
    'Zone boundaries: geoBoundaries (CC BY 4.0)',
];

function toZoneInfo(zone: EsolatZone): ZoneInfo {
    return {
        code: zone.code,
        state: zone.code.slice(0, 3),
        stateName: zone.stateName,
        districts: splitDescription(zone.description),
    };
}

async function fetchZone(zone: string, years: number[]): Promise<ZoneYear[]> {
    const found: {year: number; days: PrayerDay[]}[] = [];
    for (const year of years) {
        const days = normalizeDays(await fetchYear(zone, year));
        if (days) found.push({year, days});
    }
    if (found.length === 0) return [];

    const {bearing} = await fetchMonth(zone);
    if (!bearing) throw new Error('month response has no bearing');
    return found.map(({year, days}) => buildZoneYear(zone, year, days, bearing));
}

async function main(): Promise<void> {
    const {values} = parseArgs({options: {zone: {type: 'string'}, year: {type: 'string'}}});
    const thisYear = currentMytYear();
    const years = values.year ? [Number(values.year)] : [thisYear, thisYear + 1];

    const esolatZones = await fetchZoneList();
    await writeJson(LIVE_ZONE_LIST_FILE, esolatZones, true);
    const targets = values.zone
        ? esolatZones.filter(zone => zone.code === values.zone)
        : esolatZones;
    if (targets.length === 0) throw new Error(`e-solat does not list zone ${values.zone}`);

    const zonesByYear = new Map<number, ZoneInfo[]>(years.map(year => [year, []]));
    const failures: string[] = [];
    for (const zone of targets) {
        try {
            const zoneYears = await fetchZone(zone.code, years);
            for (const zoneYear of zoneYears) {
                await writeJson(`${SITE_V1_DIR}/${zoneYear.year}/${zone.code}.json`, zoneYear);
                zonesByYear.get(zoneYear.year)?.push(toZoneInfo(zone));
            }
            const summary = zoneYears.map(({year, days}) => `${year}: ${days.length} days`);
            console.log(`${zone.code} ${summary.join(', ') || 'no data'}`);
        } catch (error) {
            failures.push(`${zone.code}: ${error instanceof Error ? error.message : error}`);
            console.error(`${zone.code} FAILED`);
        }
    }

    const publishedYears = years.filter(year => (zonesByYear.get(year) ?? []).length > 0);
    for (const year of publishedYears)
        await writeJson(`${SITE_V1_DIR}/${year}/zones.json`, zonesByYear.get(year));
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
