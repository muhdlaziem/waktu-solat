// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import GLib from 'gi://GLib';

import type {MytNow} from '../shared/prayer.ts';

const MALAYSIA_UTC_OFFSET_SECONDS = 8 * 60 * 60;

/** The current time in Malaysia, which is UTC+8 all year. */
export function malaysiaNow(): GLib.DateTime {
    return GLib.DateTime.new_now(GLib.TimeZone.new_offset(MALAYSIA_UTC_OFFSET_SECONDS));
}

export function unixNow(): number {
    return Math.floor(GLib.get_real_time() / GLib.USEC_PER_SEC);
}

export function toMytNow(time: GLib.DateTime): MytNow {
    return {date: time.format('%F')!, minutes: time.get_hour() * 60 + time.get_minute()};
}
