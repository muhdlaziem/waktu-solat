// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Geoclue from 'gi://Geoclue?version=2.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {isCancelled} from '../common/cache.ts';
import {malaysiaNow, unixNow} from '../common/clock.ts';
import type {ZoneData} from '../common/zones.ts';
import type {Position} from '../shared/schema.ts';

/** GeoClue lets this desktop ID locate without asking (see /etc/geoclue/geoclue.conf). */
const DESKTOP_ID = 'org.gnome.Shell';
/** Wi-Fi positioning; CITY is GeoIP only, about 25 km, which spans several Klang Valley zones. */
const ACCURACY = Geoclue.AccuracyLevel.STREET;
const TIMEOUT_SECONDS = 15;
const DETECT_INTERVAL_SECONDS = 24 * 60 * 60;

function connectGeoclue(cancellable: Gio.Cancellable): Promise<Geoclue.Simple> {
    return new Promise((resolve, reject) => {
        Geoclue.Simple.new(DESKTOP_ID, ACCURACY, cancellable, (_object, result) => {
            try {
                resolve(Geoclue.Simple.new_finish(result));
            } catch (error) {
                reject(error);
            }
        });
    });
}

interface Fix {
    point: Position;
    accuracyKm: number;
}

/** One location fix; the GeoClue client is stopped right after. */
async function currentFix(cancellable: Gio.Cancellable): Promise<Fix> {
    const simple = await connectGeoclue(cancellable);
    const location = simple.get_location()!;
    simple.get_client()!.call_stop(null, null);
    return {point: [location.longitude, location.latitude], accuracyKm: location.accuracy / 1000};
}

/**
 * Sets the zone from the current location: on creation and when auto-detect is turned on, if
 * the last attempt, failed or not, is over a day old, and whenever `last-detected` is set to 0
 * ("Detect now").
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
        const lastAttempt = Math.abs(this._settings.get_int64('last-detected'));
        const elapsed = unixNow() - lastAttempt;
        if (this._settings.get_boolean('auto-detect') && elapsed > DETECT_INTERVAL_SECONDS)
            this.detect();
    }

    /**
     * Keeps the current zone when the location is unknown, outside every zone or not coded yet,
     * and when it is too rough to tell zones apart (GeoIP is good to about 25 km).
     */
    async detect(): Promise<void> {
        if (this._cancellable) return;
        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TIMEOUT_SECONDS, () => {
            this._timeoutId = 0;
            console.warn('Location lookup timed out');
            this._recordFailure();
            cancellable.cancel();
            return GLib.SOURCE_REMOVE;
        });

        try {
            const {point, accuracyKm} = await currentFix(cancellable);
            const year = malaysiaNow().get_year();
            const zones = await this._zoneData.locate(year, point, accuracyKm, cancellable);
            if (zones.length > 1) {
                const codes = zones.map(zone => zone.jakim_code ?? 'unpublished').join(', ');
                console.warn(`Location accurate only to ${Math.round(accuracyKm)} km (${codes})`);
                this._recordFailure();
                return;
            }
            const [zone] = zones;
            if (zone?.jakim_code) this._settings.set_string('zone', zone.jakim_code);
            this._settings.set_int64('last-detected', unixNow());
        } catch (error) {
            if (isCancelled(error)) return;
            console.warn(`Could not detect the zone: ${error}`);
            this._recordFailure();
        } finally {
            if (this._timeoutId) GLib.Source.remove(this._timeoutId);
            this._timeoutId = 0;
            this._cancellable = null;
        }
    }

    /**
     * Stores minus the time of the attempt: retried after a day like a success, and never 0, so
     * that "Detect now" setting 0 always signals a change.
     */
    _recordFailure(): void {
        this._settings.set_int64('last-detected', -unixNow());
    }
}
