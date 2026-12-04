// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import type Gio from 'gi://Gio';
import {gettext as _, ngettext} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import {dueNotifications} from '../shared/prayer.ts';
import type {MytNow} from '../shared/prayer.ts';
import type {Prayer, PrayerDay} from '../shared/schema.ts';
import {noTimesThisYear, prayerName} from './labels.ts';

/** Prayer-time notifications and reminders, each at most once a day. */
export class Notifier {
    _settings: Gio.Settings;
    _openPreferences: () => void;
    _source: MessageTray.Source | null = null;
    _notifiedDate = '';
    /** `<prayer>:<minutes before>` of today's notifications already shown. */
    _notified = new Set<string>();

    constructor(settings: Gio.Settings, openPreferences: () => void) {
        this._settings = settings;
        this._openPreferences = openPreferences;
    }

    destroy(): void {
        this._source?.destroy(MessageTray.NotificationDestroyedReason.SOURCE_CLOSED);
    }

    /** Notifies each of `prayers` whose time is `now`, and reminds of those due in the set minutes. */
    notifyDue(zoneLabel: string, day: PrayerDay, now: MytNow, prayers: readonly Prayer[]): void {
        if (!this._settings.get_boolean('notify')) return;
        if (this._notifiedDate !== day.date) {
            this._notifiedDate = day.date;
            this._notified.clear();
        }

        const reminderMinutes = this._settings.get_int('notify-before-minutes');
        const due = dueNotifications(day, now.minutes, prayers, reminderMinutes);
        for (const {prayer, minutesBefore} of due) {
            const key = `${prayer}:${minutesBefore}`;
            if (this._notified.has(key)) continue;
            this._notified.add(key);

            let body = zoneLabel;
            if (minutesBefore > 0) {
                const inMinutes = ngettext('In %d minute', 'In %d minutes', minutesBefore);
                body = `${inMinutes.format(minutesBefore)} · ${body}`;
            }
            this._show(`${prayerName(prayer, day.date)} ${day[prayer]}`, body);
        }
    }

    /**
     * Tells a user who picks their zone by hand, once, that it has no times this year. Stored
     * in a setting: every screen unlock enables the extension again.
     */
    notifyZoneRetired(zone: string, year: number): void {
        const zoneYear = `${zone} ${year}`;
        if (this._settings.get_string('retired-notified') === zoneYear) return;
        this._settings.set_string('retired-notified', zoneYear);

        const notification = this._show(
            noTimesThisYear(zone, year),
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
