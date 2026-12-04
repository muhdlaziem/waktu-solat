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

/** GeoClue lets this desktop ID locate without asking (see /etc/geoclue/geoclue.conf). */
const DESKTOP_ID = 'org.gnome.Shell';
/** Wi-Fi positioning; CITY is GeoIP only, about 25 km, which spans several Klang Valley zones. */
const ACCURACY = Geoclue.AccuracyLevel.STREET;
/**
 * GeoClue reports a new location only this far from the last one, so standing still costs
 * nothing. It ignores accuracy: a precise fix this close to a rough one is dropped too.
 */
const DISTANCE_THRESHOLD_METRES = 1000;
const TIMEOUT_SECONDS = 15;

function connectGeoclue(cancellable: Gio.Cancellable): Promise<Geoclue.Simple> {
    return new Promise((resolve, reject) => {
        Geoclue.Simple.new_with_thresholds(
            DESKTOP_ID,
            ACCURACY,
            0,
            DISTANCE_THRESHOLD_METRES,
            cancellable,
            (_object, result) => {
                try {
                    resolve(Geoclue.Simple.new_with_thresholds_finish(result));
                } catch (error) {
                    reject(error);
                }
            }
        );
    });
}

/**
 * Keeps the zone matching the location. While auto-detect and Location Services are on, a
 * GeoClue client stays connected and each move it reports is checked against the zone
 * polygons. "Detect now" (`last-detected` set to 0) checks the current location, connecting
 * for one fix when no client is running.
 */
export class ZoneDetector {
    _settings: Gio.Settings;
    _locationSettings: Gio.Settings;
    _zoneData: ZoneData;
    _cancellable: Gio.Cancellable;
    _connecting: Gio.Cancellable | null = null;
    _simple: Geoclue.Simple | null = null;
    _timeoutId = 0;

    constructor(settings: Gio.Settings, zoneData: ZoneData) {
        this._settings = settings;
        this._locationSettings = new Gio.Settings({schema_id: 'org.gnome.system.location'});
        this._zoneData = zoneData;
        this._cancellable = new Gio.Cancellable();
        this._settings.connectObject(
            'changed::auto-detect',
            () => this._sync(),
            'changed::last-detected',
            () => {
                if (this._settings.get_int64('last-detected') === 0) this._detectNow();
            },
            this
        );
        this._locationSettings.connectObject('changed::enabled', () => this._sync(), this);
        this._sync();
    }

    destroy(): void {
        if (this._timeoutId) GLib.Source.remove(this._timeoutId);
        this._timeoutId = 0;
        this._settings.disconnectObject(this);
        this._locationSettings.disconnectObject(this);
        this._disconnect();
        this._cancellable.cancel();
    }

    /** Checks the current location again, e.g. against a new year's zones. */
    recheck(): void {
        const location = this._simple?.get_location();
        if (location) this._check(location);
        else this._sync();
    }

    _following(): boolean {
        return (
            this._settings.get_boolean('auto-detect') &&
            this._locationSettings.get_boolean('enabled')
        );
    }

    _sync(): void {
        if (!this._following()) this._disconnect();
        else if (!this._simple && !this._connecting) this._connect();
    }

    _detectNow(): void {
        if (this._following()) this.recheck();
        else if (!this._connecting) this._connect();
    }

    /** Waits for the first fix, however long it takes; after 15 s that counts as a failure. */
    async _connect(): Promise<void> {
        const cancellable = new Gio.Cancellable();
        this._connecting = cancellable;
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TIMEOUT_SECONDS, () => {
            this._timeoutId = 0;
            console.warn(`No location after ${TIMEOUT_SECONDS} s`);
            this._recordFailure();
            return GLib.SOURCE_REMOVE;
        });

        let simple: Geoclue.Simple;
        try {
            simple = await connectGeoclue(cancellable);
        } catch (error) {
            if (isCancelled(error)) return; // by _disconnect(), which has cleaned up
            console.warn(`Could not get the location: ${error}`);
            this._recordFailure();
            this._endConnecting();
            return;
        }

        this._endConnecting();
        if (this._following()) {
            this._simple = simple;
            simple.connectObject('notify::location', () => this.recheck(), this);
        } else {
            simple.get_client()!.call_stop(null, null);
        }
        this._check(simple.get_location()!);
    }

    _endConnecting(): void {
        if (this._timeoutId) GLib.Source.remove(this._timeoutId);
        this._timeoutId = 0;
        this._connecting = null;
    }

    _disconnect(): void {
        this._connecting?.cancel();
        this._endConnecting();
        if (!this._simple) return;
        this._simple.disconnectObject(this);
        this._simple.get_client()!.call_stop(null, null);
        this._simple = null;
    }

    /**
     * Keeps the current zone when the location is outside every zone or not coded yet, and
     * when it is too rough to tell zones apart.
     */
    async _check(location: Geoclue.Location): Promise<void> {
        const accuracyKm = location.accuracy / 1000;
        try {
            const codes = await this._zoneData.locate(
                malaysiaNow().get_year(),
                [location.longitude, location.latitude],
                accuracyKm,
                this._cancellable
            );
            if (codes.length > 1) {
                const candidates = codes.map(code => code ?? 'unpublished').join(', ');
                console.warn(
                    `Location accurate only to ${Math.round(accuracyKm)} km (${candidates})`
                );
                this._recordFailure();
                return;
            }
            const [code] = codes;
            if (code) this._settings.set_string('zone', code);
            this._settings.set_int64('last-detected', unixNow());
        } catch (error) {
            if (isCancelled(error)) return;
            console.warn(`Could not detect the zone: ${error}`);
            this._recordFailure();
        }
    }

    /**
     * Stores minus the time of the attempt: never 0, so that "Detect now" setting 0 is always a
     * change.
     */
    _recordFailure(): void {
        this._settings.set_int64('last-detected', -unixNow());
    }
}
