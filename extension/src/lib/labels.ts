// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import GLib from 'gi://GLib';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {formatTime} from 'resource:///org/gnome/shell/misc/dateUtils.js';

import {isFriday} from '../shared/prayer.ts';
import type {Prayer, ZoneInfo} from '../shared/schema.ts';

/** The prayer's name on `isoDate`: Dhuhr is the Friday prayer on Fridays. */
export function prayerName(prayer: Prayer, isoDate: string): string {
    if (prayer === 'dhuhr' && isFriday(isoDate)) return _('Jumuah');
    const names: Record<Prayer, string> = {
        imsak: _('Imsak'),
        fajr: _('Fajr'),
        syuruk: _('Sunrise'),
        dhuha: _('Dhuha'),
        dhuhr: _('Dhuhr'),
        asr: _('Asr'),
        maghrib: _('Maghrib'),
        isha: _('Isha'),
    };
    return names[prayer];
}

/** A `HH:MM` prayer time as the top-bar clock would show it: `4:28 PM` or `16:28`. */
export function formatClock(time: string): string {
    const [hour, minute] = time.split(':').map(Number);
    // Any date will do; trim() drops the space that pads 1–9 o'clock in 12-hour format.
    return formatTime(GLib.DateTime.new_utc(2000, 1, 1, hour, minute, 0), {timeOnly: true}).trim();
}

/** Time left as `1h 23m`, `1h` on the hour, or `23m` under an hour; `1:23` would read as a clock time. */
export function formatCountdown(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    /* Translators: time left in minutes, e.g. "23m" */
    if (hours === 0) return _('%dm').format(minutes);
    /* Translators: time left in whole hours, e.g. "2h" */
    if (rest === 0) return _('%dh').format(hours);
    /* Translators: time left in hours and minutes, e.g. "1h 23m" */
    return _('%dh %dm').format(hours, rest);
}

/** `Qibla 292° 31′`: JAKIM's arc-seconds are more precision than anyone uses. */
export function formatQibla(bearing: string): string {
    return _('Qibla %s').format(bearing.replace(/\s*\d+″$/, ''));
}

/** `WLY01 · Kuala Lumpur, Putrajaya`, or just the code when the zone list has no entry for it. */
export function zoneLabel(code: string, info: ZoneInfo | null): string {
    return info ? `${code} · ${info.districts.join(', ')}` : _('Zone %s').format(code);
}

export function noTimesThisYear(zone: string, year: number): string {
    return _('No %d prayer times for zone %s yet').format(year, zone);
}

/** An ISO Hijri date (`1448-06-23`) as `23 Jumada al-Akhirah 1448`. */
export function formatHijri(hijri: string): string {
    const [year, month, day] = hijri.split('-').map(Number);
    const months = [
        _('Muharram'),
        _('Safar'),
        _('Rabi al-Awwal'),
        _('Rabi al-Thani'),
        _('Jumada al-Ula'),
        _('Jumada al-Akhirah'),
        _('Rajab'),
        _('Shaban'),
        _('Ramadan'),
        _('Shawwal'),
        _('Dhu al-Qadah'),
        _('Dhu al-Hijjah'),
    ];
    return `${day} ${months[month - 1]} ${year}`;
}
