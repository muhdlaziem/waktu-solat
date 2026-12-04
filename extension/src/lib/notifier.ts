// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import {gettext as _, ngettext} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import {dueNotifications} from '../shared/prayer.ts';
import type {MytNow} from '../shared/prayer.ts';
import type {Prayer, PrayerDay} from '../shared/schema.ts';
import {noTimesThisYear, prayerName} from './labels.ts';

/**
 * The prayer-time sound: Shell plays a notification's sound only when it shows the banner (not
 * in Do Not Disturb), and this one stops when the notification is dismissed: a file can be a
 * whole adhan.
 */
class PrayerSound extends MessageTray.Sound {
    static {
        GObject.registerClass({GTypeName: 'WaktuSolatSound'}, this);
    }

    _file: Gio.File | null;
    _cancellable = new Gio.Cancellable();

    constructor(file: Gio.File | null) {
        super();
        this._file = file;
    }

    play(): void {
        const player = global.display.get_sound_player();
        if (this._file) player.play_from_file(this._file, _('Waktu Solat'), this._cancellable);
        else player.play_from_theme('alarm-clock-elapsed', _('Waktu Solat'), this._cancellable);
    }

    stop(): void {
        this._cancellable.cancel();
    }
}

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
            const sound = minutesBefore === 0 ? this._prayerSound() : null;
            this._show(`${prayerName(prayer, day.date)} ${day[prayer]}`, body, sound);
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

    _prayerSound(): PrayerSound | null {
        if (!this._settings.get_boolean('notify-sound')) return null;
        const path = this._settings.get_string('notify-sound-file');
        return new PrayerSound(path ? Gio.File.new_for_path(path) : null);
    }

    _show(title: string, body: string, sound: PrayerSound | null = null): MessageTray.Notification {
        const source = this._ensureSource();
        const notification = new MessageTray.Notification({source, title, body, sound});
        if (sound) notification.connect('destroy', () => sound.stop());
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
