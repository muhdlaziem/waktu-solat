// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import {gettext as _, ngettext} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import type {Logger} from '../common/cache.ts';
import {dueNotifications, hasSound, soundFileKey} from '../shared/prayer.ts';
import type {MytNow} from '../shared/prayer.ts';
import type {Prayer, PrayerDay, ZoneInfo} from '../shared/schema.ts';
import {formatClock, noTimesThisYear, prayerName} from './labels.ts';

/** Shell holds banners back while a window is fullscreen; a sound that late is skipped. */
const MAX_DELAY_MS = 60 * 1000;

/**
 * The prayer-time sound. Shell plays a notification's sound only when it shows the banner (not in
 * Do Not Disturb). A chosen file plays through GStreamer, which reads MP3 as well as WAV and Ogg,
 * or through Shell's own player (WAV and Ogg only) where GStreamer is missing; a file that cannot
 * play falls back to the alarm. It stops when the notification is dismissed or its Stop button
 * pressed: a file can be a whole azan.
 */
class PrayerSound extends MessageTray.Sound {
    static {
        GObject.registerClass({GTypeName: 'WaktuSolatSound'}, this);
    }

    _file: Gio.File | null;
    _logger: Logger;
    _createdAt = Date.now();
    _cancellable = new Gio.Cancellable();
    _stopPlayback: (() => void) | null = null;

    constructor(file: Gio.File | null, logger: Logger) {
        super();
        this._file = file;
        this._logger = logger;
    }

    play(): void {
        if (Date.now() - this._createdAt > MAX_DELAY_MS) return;
        if (this._file) this._playFile(this._file);
        else this._playAlarm();
    }

    stop(): void {
        this._cancellable.cancel();
        this._stopFile();
    }

    _playAlarm(): void {
        const player = global.display.get_sound_player();
        player.play_from_theme('alarm-clock-elapsed', _('Waktu Solat'), this._cancellable);
    }

    _playFile(file: Gio.File): void {
        this._playWithGstreamer(file).catch((error: unknown) => {
            this._logger.warn(`GStreamer failed (${String(error)}); Shell plays only WAV and Ogg`);
            const player = global.display.get_sound_player();
            player.play_from_file(file, _('Waktu Solat'), this._cancellable);
        });
    }

    _stopFile(): void {
        this._stopPlayback?.();
        this._stopPlayback = null;
    }

    async _playWithGstreamer(file: Gio.File): Promise<void> {
        // Imported here, so that a system without GStreamer still loads the extension.
        const {default: Gst} = await import('gi://Gst?version=1.0');
        if (this._cancellable.is_cancelled()) return;

        Gst.init([]);
        const playbin = Gst.ElementFactory.make('playbin', null);
        if (!playbin) throw new Error('no playbin element');
        playbin.set_property('uri', file.get_uri());
        // A video track must never open a window from inside the compositor.
        playbin.set_property('video-sink', Gst.ElementFactory.make('fakesink', null));

        const bus = playbin.get_bus()!;
        bus.add_watch(GLib.PRIORITY_DEFAULT, (_bus, message) => {
            if (message.type === Gst.MessageType.EOS) this._stopFile();
            if (message.type === Gst.MessageType.ERROR) {
                const [error] = message.parse_error();
                this._logger.warn(`Cannot play ${file.get_path()}: ${error?.message}`);
                this._stopFile();
                this._playAlarm();
            }
            return GLib.SOURCE_CONTINUE;
        });
        this._stopPlayback = () => {
            bus.remove_watch();
            playbin.set_state(Gst.State.NULL);
        };
        playbin.set_state(Gst.State.PLAYING);
    }
}

/** Prayer-time notifications and reminders, each at most once a day. */
export class Notifier {
    _settings: Gio.Settings;
    _openPreferences: () => void;
    _logger: Logger;
    _source: MessageTray.Source | null = null;
    _sound: PrayerSound | null = null;

    constructor(settings: Gio.Settings, openPreferences: () => void, logger: Logger) {
        this._settings = settings;
        this._openPreferences = openPreferences;
        this._logger = logger;
    }

    destroy(): void {
        this._source?.destroy(MessageTray.NotificationDestroyedReason.SOURCE_CLOSED);
    }

    /** Stops the prayer sound, before a suspend that does not lock the screen (and so disable us). */
    stopSound(): void {
        this._sound?.stop();
    }

    /** Notifies each of `prayers` whose time is `now`, and reminds of those due in the set minutes. */
    notifyDue(zoneLabel: string, day: PrayerDay, now: MytNow, prayers: readonly Prayer[]): void {
        if (!this._settings.get_boolean('notify')) return;
        const reminderMinutes = this._settings.get_int('notify-before-minutes');
        const due = dueNotifications(day, now.minutes, prayers, reminderMinutes);
        // In a setting: unlocking the screen within the minute enables the extension again.
        const minute = `${day.date} ${now.minutes}`;
        if (due.length === 0 || this._settings.get_string('notified-minute') === minute) return;
        this._settings.set_string('notified-minute', minute);

        for (const {prayer, minutesBefore} of due) {
            let body = zoneLabel;
            if (minutesBefore > 0) {
                const inMinutes = ngettext('In %d minute', 'In %d minutes', minutesBefore);
                body = `${inMinutes.format(minutesBefore)} · ${body}`;
            }
            const sound = minutesBefore === 0 ? this._prayerSound(prayer, day) : null;
            this._show(`${prayerName(prayer, day.date)} ${formatClock(day[prayer])}`, body, sound);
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

        this._askForZone(noTimesThisYear(zone, year));
    }

    notifyAreaChanged(zone: string, info: ZoneInfo): void {
        /* Translators: a zone code and its districts, e.g. "Zone SGR01 now covers Hulu Selangor" */
        this._askForZone(_('Zone %s now covers %s').format(zone, info.districts.join(', ')));
    }

    _askForZone(title: string): void {
        const notification = this._show(title, _('Choose your zone in the Waktu Solat settings.'));
        notification.connect('activated', () => this._openPreferences());
    }

    _prayerSound(prayer: Prayer, day: PrayerDay): PrayerSound | null {
        if (!hasSound(prayer, day) || !this._settings.get_boolean('notify-sound')) return null;
        const path = this._settings.get_string(soundFileKey(prayer));
        return new PrayerSound(path ? Gio.File.new_for_path(path) : null, this._logger);
    }

    _show(title: string, body: string, sound: PrayerSound | null = null): MessageTray.Notification {
        const source = this._ensureSource();
        const notification = new MessageTray.Notification({source, title, body, sound});
        if (sound) {
            this._sound = sound;
            notification.connect('destroy', () => sound.stop());
            notification.addAction(_('Stop'), () => sound.stop());
        }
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
