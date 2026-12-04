// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Geoclue from 'gi://Geoclue?version=2.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {isCancelled} from '../common/cache.ts';
import {malaysiaNow} from '../common/clock.ts';
import type {ZoneData} from '../common/zones.ts';
import type {Position} from '../shared/schema.ts';

/** GeoClue lets this desktop ID locate without asking (see /etc/geoclue/geoclue.conf). */
const DESKTOP_ID = 'org.gnome.Shell';
const TIMEOUT_SECONDS = 15;
const DETECT_INTERVAL_SECONDS = 24 * 60 * 60;
/** `last-detected` after a failed detection, so that setting it to 0 always signals a change. */
const DETECTION_FAILED = -1;

function connectGeoclue(cancellable: Gio.Cancellable): Promise<Geoclue.Simple> {
    return new Promise((resolve, reject) => {
        Geoclue.Simple.new(
            DESKTOP_ID,
            Geoclue.AccuracyLevel.CITY,
            cancellable,
            (_object, result) => {
                try {
                    resolve(Geoclue.Simple.new_finish(result));
                } catch (error) {
                    reject(error);
                }
            }
        );
    });
}

/** One location fix; the GeoClue client is stopped right after. */
async function currentPosition(cancellable: Gio.Cancellable): Promise<Position> {
    const simple = await connectGeoclue(cancellable);
    const location = simple.get_location()!;
    simple.get_client()!.call_stop(null, null);
    return [location.longitude, location.latitude];
}

function unixNow(): number {
    return Math.floor(GLib.get_real_time() / GLib.USEC_PER_SEC);
}

/**
 * Sets the zone from the current location: on creation and when auto-detect is turned on, if
 * the last detection is over a day old, and whenever `last-detected` is set to 0 ("Detect now").
 */
export class ZoneDetector {
    _settings: Gio.Settings;
    _zoneData: ZoneData;
    _cancellable: Gio.Cancellable | null = null;
    _timeoutId = 0;

    constructor(settings: Gio.Settings, zoneData: ZoneData) {
        this._settings = settings;
        this._zoneData = zoneData;
        this._settings.connectObject(
            'changed::last-detected',
            () => {
                if (this._settings.get_int64('last-detected') === 0) this.detect();
            },
            'changed::auto-detect',
            () => this.detectIfDue(),
            this
        );
        this.detectIfDue();
    }

    destroy(): void {
        if (this._timeoutId) GLib.Source.remove(this._timeoutId);
        this._timeoutId = 0;
        this._settings.disconnectObject(this);
        this._cancellable?.cancel();
    }

    detectIfDue(): void {
        const elapsed = unixNow() - this._settings.get_int64('last-detected');
        if (this._settings.get_boolean('auto-detect') && elapsed > DETECT_INTERVAL_SECONDS)
            this.detect();
    }

    /** Keeps the current zone when the location is unknown, outside every zone or not coded yet. */
    async detect(): Promise<void> {
        if (this._cancellable) return;
        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TIMEOUT_SECONDS, () => {
            this._timeoutId = 0;
            console.warn('Location lookup timed out');
            this._settings.set_int64('last-detected', DETECTION_FAILED);
            cancellable.cancel();
            return GLib.SOURCE_REMOVE;
        });

        try {
            const position = await currentPosition(cancellable);
            const zone = await this._zoneData.locate(malaysiaNow().get_year(), position);
            if (zone?.jakim_code) this._settings.set_string('zone', zone.jakim_code);
            this._settings.set_int64('last-detected', unixNow());
        } catch (error) {
            if (isCancelled(error)) return;
            console.warn(`Could not detect the zone: ${error}`);
            this._settings.set_int64('last-detected', DETECTION_FAILED);
        } finally {
            if (this._timeoutId) GLib.Source.remove(this._timeoutId);
            this._timeoutId = 0;
            this._cancellable = null;
        }
    }
}
