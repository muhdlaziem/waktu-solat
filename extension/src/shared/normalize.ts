// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import {PRAYERS} from './schema.ts';
import type {PrayerDay, RawEsolatResponse, RawPrayerTime, ZoneYear} from './schema.ts';

const MALAY_MONTHS: Record<string, string> = {
    Jan: '01',
    Feb: '02',
    Mac: '03',
    Apr: '04',
    Mei: '05',
    Jun: '06',
    Jul: '07',
    Ogos: '08',
    Sep: '09',
    Okt: '10',
    Nov: '11',
    Dis: '12',
};

const NAMED_ENTITIES: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
};

export class EsolatError extends Error {}

export function toIsoDate(esolatDate: string): string {
    const match = /^(\d{2})-([A-Za-z]{3,4})-(\d{4})$/.exec(esolatDate);
    const month = match ? MALAY_MONTHS[match[2]] : undefined;
    if (!match || !month) throw new EsolatError(`Unexpected date "${esolatDate}"`);
    return `${match[3]}-${month}-${match[1]}`;
}

export function toHourMinute(esolatTime: string): string {
    const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(esolatTime);
    if (!match) throw new EsolatError(`Unexpected time "${esolatTime}"`);
    return `${match[1]}:${match[2]}`;
}

export function decodeEntities(text: string): string {
    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, body: string) => {
        if (body.startsWith('#x') || body.startsWith('#X'))
            return String.fromCodePoint(parseInt(body.slice(2), 16));
        if (body.startsWith('#')) return String.fromCodePoint(parseInt(body.slice(1), 10));
        return NAMED_ENTITIES[body.toLowerCase()] ?? entity;
    });
}

/** Imsak may equal fajr: Perlis publishes them as the same time. */
export function checkDayOrder(day: PrayerDay): void {
    for (let i = 1; i < PRAYERS.length; i++) {
        const before = PRAYERS[i - 1];
        const after = PRAYERS[i];
        const inOrder = before === 'imsak' ? day[before] <= day[after] : day[before] < day[after];
        if (!inOrder) {
            throw new EsolatError(
                `${day.date}: ${before} ${day[before]} is not before ${after} ${day[after]}`
            );
        }
    }
}

function normalizeDay(raw: RawPrayerTime): PrayerDay {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw.hijri))
        throw new EsolatError(`Unexpected hijri "${raw.hijri}"`);
    const day = {date: toIsoDate(raw.date), hijri: raw.hijri} as PrayerDay;
    for (const prayer of PRAYERS) day[prayer] = toHourMinute(raw[prayer]);
    return day;
}

/**
 * Returns null when e-solat has no record for the requested range. Converts formats only:
 * the pipeline checks prayer order before publishing, so one bad day upstream does not
 * discard a whole year here.
 */
export function normalizeDays(raw: RawEsolatResponse): PrayerDay[] | null {
    if (raw.status === 'NO_RECORD!') return null;
    if (raw.status !== 'OK!') throw new EsolatError(`e-solat status "${raw.status}"`);
    if (!Array.isArray(raw.prayerTime)) throw new EsolatError('e-solat prayerTime is not a list');
    return raw.prayerTime.map(normalizeDay);
}

/** True when `days` run from 1 January to 31 December of `year`. */
export function coversYear(days: PrayerDay[], year: number): boolean {
    return days[0]?.date === `${year}-01-01` && days.at(-1)?.date === `${year}-12-31`;
}

export function buildZoneYear(
    zone: string,
    year: number,
    days: PrayerDay[],
    rawBearing: string | undefined
): ZoneYear {
    const prefix = `${year}-`;
    const strays = days.filter(day => !day.date.startsWith(prefix));
    if (strays.length > 0) throw new EsolatError(`${zone}: ${strays[0].date} is outside ${year}`);
    for (let i = 1; i < days.length; i++) {
        if (days[i - 1].date >= days[i].date)
            throw new EsolatError(`${zone}: days out of order at ${days[i].date}`);
    }
    const bearing = rawBearing ? decodeEntities(rawBearing) : null;
    return {zone, year, tz: 'Asia/Kuala_Lumpur', bearing, days};
}
