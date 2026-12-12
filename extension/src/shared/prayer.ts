// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import {PRAYERS} from './schema.ts';
import type {Prayer, PrayerDay} from './schema.ts';

const MINUTES_PER_DAY = 24 * 60;

/** What the top bar shows; the values of the `panel-format` setting. */
export const PANEL_FORMATS = ['name-countdown', 'name-time', 'countdown'] as const;

export type PanelFormat = (typeof PANEL_FORMATS)[number];

/** Where in the top bar the indicator sits; the values of the `panel-position` setting. */
export const PANEL_POSITIONS = ['left', 'center', 'right'] as const;

export type PanelPosition = (typeof PANEL_POSITIONS)[number];

/** The prayers that can play a sound, in day order. */
export const SOUND_PRAYERS = ['imsak', 'fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;

export type SoundPrayer = (typeof SOUND_PRAYERS)[number];

/** The setting holding the sound file of `prayer`; the schema has one for each sound prayer. */
export function soundFileKey(prayer: Prayer): string {
    return `notify-sound-file-${prayer}`;
}

/** Why the last zone detection failed; the values of the `detect-failure` setting. */
export type DetectFailure = 'no-location' | 'approximate' | 'unavailable' | 'no-zone-data';

/** How long a new location client gives GeoIP for a Wi-Fi or cell fix to follow. */
export const DETECT_TIMEOUT_SECONDS = 15;

/**
 * Whether a "Detect now" made at `requested` is still unanswered by `lastDetected`, the
 * `last-detected` setting (minus the time when the detection failed).
 */
export function isDetectPending(requested: number, lastDetected: number): boolean {
    return requested > Math.abs(lastDetected);
}

/** The current moment in Malaysia time: ISO calendar date and minutes since midnight. */
export interface MytNow {
    date: string;
    minutes: number;
}

export interface UpcomingPrayer {
    prayer: Prayer;
    date: string;
    time: string;
    minutesUntil: number;
}

export function minutesOf(time: string): number {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
}

export function addDays(isoDate: string, count: number): string {
    const [year, month, day] = isoDate.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + count)).toISOString().slice(0, 10);
}

export function isFriday(isoDate: string): boolean {
    const [year, month, day] = isoDate.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay() === 5;
}

/** Whether an ISO Hijri date (`1447-09-01`) falls in Ramadan, the ninth month. */
export function isRamadan(hijri: string): boolean {
    return Number(hijri.split('-')[1]) === 9;
}

/**
 * Whether `prayer` plays a sound on `day`: the five daily prayers, called with the azan, and
 * Imsak in Ramadan, when it marks the start of the fast.
 */
export function hasSound(prayer: Prayer, day: PrayerDay): boolean {
    return prayer === 'imsak'
        ? isRamadan(day.hijri)
        : SOUND_PRAYERS.includes(prayer as SoundPrayer);
}

/**
 * The prayers shown on `day`, from `prayers`. Imsak is added during Ramadan, when it marks the
 * start of the fast, and left out where it equals fajr (Perlis).
 */
export function prayersOfDay(day: PrayerDay, prayers: readonly Prayer[]): Prayer[] {
    const shown: readonly Prayer[] = isRamadan(day.hijri) ? [...prayers, 'imsak'] : prayers;
    return PRAYERS.filter(
        prayer => shown.includes(prayer) && (prayer !== 'imsak' || day.imsak !== day.fajr)
    );
}

export interface DueNotification {
    prayer: Prayer;
    /** 0 at the prayer time itself, else the reminder's minutes before it. */
    minutesBefore: number;
}

/**
 * The notifications due at `nowMinutes`: each of `prayers` at its time and, when `minutesBefore`
 * is above 0, a reminder that many minutes earlier.
 */
export function dueNotifications(
    day: PrayerDay,
    nowMinutes: number,
    prayers: readonly Prayer[],
    minutesBefore: number
): DueNotification[] {
    const offsets = minutesBefore > 0 ? [minutesBefore, 0] : [0];
    return prayersOfDay(day, prayers).flatMap(prayer =>
        offsets
            .filter(offset => minutesOf(day[prayer]) - offset === nowMinutes)
            .map(offset => ({prayer, minutesBefore: offset}))
    );
}

/**
 * Finds the first of `prayers` (in day order) after `now`, looking into the next day
 * once today's are over. Returns null when the next day's times are not in `days`.
 */
export function nextPrayer(
    days: readonly PrayerDay[],
    now: MytNow,
    prayers: readonly Prayer[]
): UpcomingPrayer | null {
    const today = days.find(day => day.date === now.date);
    if (today) {
        for (const prayer of prayersOfDay(today, prayers)) {
            const minutesUntil = minutesOf(today[prayer]) - now.minutes;
            if (minutesUntil > 0)
                return {prayer, date: now.date, time: today[prayer], minutesUntil};
        }
    }

    const tomorrowDate = addDays(now.date, 1);
    const tomorrow = days.find(day => day.date === tomorrowDate);
    if (!tomorrow) return null;
    const [prayer] = prayersOfDay(tomorrow, prayers);
    if (!prayer) return null;

    const minutesUntil = MINUTES_PER_DAY - now.minutes + minutesOf(tomorrow[prayer]);
    return {prayer, date: tomorrowDate, time: tomorrow[prayer], minutesUntil};
}

export interface MenuDay {
    /** The day the menu lists: today, or tomorrow once today's last shown prayer has passed. */
    day: PrayerDay;
    isTomorrow: boolean;
    /** The prayers of `day` whose time has come. */
    passed: Prayer[];
    /** Today's Gregorian date, which turns at midnight even when `day` is tomorrow. */
    date: string;
    /** The Hijri date, which turns at Maghrib: the Islamic day starts at sunset. */
    hijri: string;
}

/** What the menu shows at `now`, given the `next` prayer; null when that day is not in `days`. */
export function menuDay(
    days: readonly PrayerDay[],
    now: MytNow,
    next: UpcomingPrayer | null
): MenuDay | null {
    const today = days.find(day => day.date === now.date);
    const tomorrow = days.find(day => day.date === addDays(now.date, 1));
    const isTomorrow = next !== null && next.date !== now.date;
    const day = isTomorrow ? tomorrow : today;
    if (!day) return null;

    const passed = isTomorrow
        ? []
        : PRAYERS.filter(prayer => minutesOf(day[prayer]) <= now.minutes);
    const afterMaghrib = today !== undefined && now.minutes >= minutesOf(today.maghrib);
    const hijri = (afterMaghrib && tomorrow ? tomorrow : day).hijri;
    return {day, isTomorrow, passed, date: now.date, hijri};
}
