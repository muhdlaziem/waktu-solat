// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import type Gio from 'gi://Gio';
import {gettext as _, ngettext} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import {minutesOf, prayersOfDay} from '../shared/prayer.ts';
import type {MytNow} from '../shared/prayer.ts';
import type {Prayer, PrayerDay} from '../shared/schema.ts';
import {prayerName} from './labels.ts';

/** Prayer-time notifications, each at most once per prayer per day. */
export class Notifier {
    _settings: Gio.Settings;
    _openPreferences: () => void;
    _source: MessageTray.Source | null = null;
    _notifiedDate = '';
    _notifiedPrayers = new Set<Prayer>();
    _retiredNotified = '';

    constructor(settings: Gio.Settings, openPreferences: () => void) {
        this._settings = settings;
        this._openPreferences = openPreferences;
    }

    destroy(): void {
        this._source?.destroy(MessageTray.NotificationDestroyedReason.SOURCE_CLOSED);
    }

    /** Notifies each of `prayers` whose time, less the minutes-before setting, is `now`. */
    notifyDue(zone: string, day: PrayerDay, now: MytNow, prayers: readonly Prayer[]): void {
        if (!this._settings.get_boolean('notify')) return;
        if (this._notifiedDate !== day.date) {
            this._notifiedDate = day.date;
            this._notifiedPrayers.clear();
        }

        const minutesBefore = this._settings.get_int('notify-before-minutes');
        for (const prayer of prayersOfDay(day, prayers)) {
            if (this._notifiedPrayers.has(prayer)) continue;
            if (minutesOf(day[prayer]) - minutesBefore !== now.minutes) continue;

            this._notifiedPrayers.add(prayer);
            const zoneText = _('Zone %s').format(zone);
            const body =
                minutesBefore > 0
                    ? `${ngettext('In %d minute', 'In %d minutes', minutesBefore).format(minutesBefore)} · ${zoneText}`
                    : zoneText;
            this._show(`${prayerName(prayer)} ${day[prayer]}`, body);
        }
    }

    /** Tells a user who picks their zone by hand, once, that it has no times this year. */
    notifyZoneRetired(zone: string, year: number): void {
        const key = `${zone} ${year}`;
        if (this._retiredNotified === key) return;
        this._retiredNotified = key;

        const notification = this._show(
            _('No %d prayer times for zone %s').format(year, zone),
            _('Choose your zone in the Waktu Solat settings.')
        );
        notification.connect('activated', () => this._openPreferences());
    }

    _show(title: string, body: string): MessageTray.Notification {
        const source = this._ensureSource();
        const notification = new MessageTray.Notification({source, title, body});
        source.addNotification(notification);
        return notification;
    }

    _ensureSource(): MessageTray.Source {
        if (!this._source) {
            this._source = new MessageTray.Source({
                title: _('Waktu Solat'),
                iconName: 'alarm-symbolic',
            });
            this._source.connect('destroy', () => (this._source = null));
            Main.messageTray.add(this._source);
        }
        return this._source;
    }
}
