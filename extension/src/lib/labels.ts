// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import type {Prayer, ZoneInfo} from '../shared/schema.ts';

export function prayerName(prayer: Prayer): string {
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
