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
 * True when `seen`, a zoneArea, has the same code with other districts in another year. Within a
 * year only e-solat's wording changes.
 */
export function areaChanged(seen: string, year: number, info: ZoneInfo): boolean {
    const [seenYear, seenCode] = seen.split(' ');
    return (
        seenCode === info.code &&
        seenYear !== String(year) &&
        seen !== zoneArea(Number(seenYear), info)
    );
}
