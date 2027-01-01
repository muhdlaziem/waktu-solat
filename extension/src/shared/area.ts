// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import type {ZoneInfo} from './schema.ts';

/** What a zone covers in a year, as the `zone-area` setting stores it: `2027 SGR02 Gombak`. */
export function zoneArea(year: number, info: ZoneInfo): string {
    return `${year} ${info.code} ${info.districts.join(', ')}`;
}

/**
 * True when `seen`, a zoneArea, has the same code with other districts. Within a year e-solat also
 * rewords its list, so there only a list with no district in common counts.
 */
export function areaChanged(seen: string, year: number, info: ZoneInfo): boolean {
    const [seenYear, seenCode, ...words] = seen.split(' ');
    const seenDistricts = words.join(' ');
    if (seenCode !== info.code) return false;
    if (seenYear !== String(year)) return seenDistricts !== info.districts.join(', ');
    return !seenDistricts.split(', ').some(district => info.districts.includes(district));
}
