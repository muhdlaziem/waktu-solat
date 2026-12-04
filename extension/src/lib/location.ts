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
import {zonesWithin, type IndexedZone} from '../shared/pip.ts';
import type {Position} from '../shared/schema.ts';

Gio._promisify(Geoclue.ClientProxy.prototype, 'call_start', 'call_start_finish');

const BUS_NAME = 'org.freedesktop.GeoClue2';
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
const RECONNECT_DELAYS_MINUTES = [1, 5, 15, 60];

type ProxyClass<T> = new (properties: Partial<Gio.DBusProxy.ConstructorProps>) => T;

/** Builds a GeoClue D-Bus proxy, as the generated `*_proxy_new_for_bus()` functions do. */
function geoclueProxy<T extends Gio.DBusProxy>(
    Proxy: ProxyClass<T>,
    objectPath: string,
    interfaceName: string,
    cancellable: Gio.Cancellable
): Promise<T> {
    const proxy = new Proxy({
        g_bus_type: Gio.BusType.SYSTEM,
        g_name: BUS_NAME,
        g_object_path: objectPath,
        g_interface_name: `${BUS_NAME}.${interfaceName}`,
    });
    return new Promise((resolve, reject) => {
        proxy.init_async(GLib.PRIORITY_DEFAULT, cancellable, (_object, result) => {
            try {
                proxy.init_finish(result);
                resolve(proxy);
            } catch (error) {
                reject(error);
            }
        });
    });
}

/** The object path of a new GeoClue client. Not cancellable: whoever calls it must delete it. */
function createClient(manager: Geoclue.ManagerProxy): Promise<string> {
    return new Promise((resolve, reject) => {
        manager.call_create_client(null, (_manager, result) => {
            try {
                const [, path] = manager.call_create_client_finish(result);
                resolve(path);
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

/**
 * A GeoClue client of our own, reporting every location, the first included, until destroyed.
 * Not Geoclue.Simple: it gets its client with GetClient, which shares one client with all of
 * Shell (its weather too), and in GJS it drops updates until garbage collection runs.
 */
class LocationClient {
    /** The latest location; null until the first. */
    fix: Fix | null = null;
    _onFix: (fix: Fix) => void;
    _onError: (error: unknown) => void;
    _cancellable: Gio.Cancellable;
    _manager: Geoclue.ManagerProxy | null = null;
    _path: string | null = null;
    _client: Geoclue.ClientProxy | null = null;

    constructor(onFix: (fix: Fix) => void, onError: (error: unknown) => void) {
        this._onFix = onFix;
        this._onError = onError;
        this._cancellable = new Gio.Cancellable();
        this._start();
    }

    destroy(): void {
        this._client?.disconnectObject(this);
        this._cancellable.cancel();
        if (this._path) this._manager!.call_delete_client(this._path, null, null);
    }

    async _start(): Promise<void> {
        try {
            const manager = await geoclueProxy(
                Geoclue.ManagerProxy,
                '/org/freedesktop/GeoClue2/Manager',
                'Manager',
                this._cancellable
            );
            this._manager = manager;
            const path = await createClient(manager);
            if (this._cancellable.is_cancelled()) {
                manager.call_delete_client(path, null, null);
                return;
            }
            this._path = path;

            const client = await geoclueProxy(
                Geoclue.ClientProxy,
                path,
                'Client',
                this._cancellable
            );
            this._client = client;
            client.desktop_id = DESKTOP_ID;
            client.requested_accuracy_level = ACCURACY;
            client.distance_threshold = DISTANCE_THRESHOLD_METRES;
            client.connectObject(
                'location-updated',
                (_client: Geoclue.ClientProxy, _old: string, newPath: string) =>
                    this._read(newPath),
                this
            );
            await client.call_start(this._cancellable);
        } catch (error) {
            if (!this._cancellable.is_cancelled()) this._onError(error);
        }
    }

    async _read(path: string): Promise<void> {
        try {
            const location = await geoclueProxy(
                Geoclue.LocationProxy,
                path,
                'Location',
                this._cancellable
            );
            this.fix = {
                point: [location.longitude, location.latitude],
                accuracyKm: location.accuracy / 1000,
            };
            this._onFix(this.fix);
        } catch (error) {
            if (!this._cancellable.is_cancelled()) this._onError(error);
        }
    }
}

/**
 * Keeps the zone matching the location. While auto-detect and Location Services are on, a
 * GeoClue client stays connected and each move it reports is checked against the zone
 * polygons. "Detect now" (`last-detected` set to 0) connects a new client, which GeoClue gives
 * its best location whatever the old client's threshold held back; when not following, it
 * stops after that fix.
 */
export class ZoneDetector {
    _settings: Gio.Settings;
    _locationSettings: Gio.Settings;
    _zoneData: ZoneData;
    _client: LocationClient | null = null;
    /** The zone check in flight; disconnecting cancels it, so that it cannot set the zone later. */
    _checkCancellable: Gio.Cancellable | null = null;
    _zones: {year: number; zones: IndexedZone[]} | null = null;
    _timeoutId = 0;
    _reconnectId = 0;
    _reconnectCount = 0;

    constructor(settings: Gio.Settings, zoneData: ZoneData) {
        this._settings = settings;
        this._locationSettings = new Gio.Settings({schema_id: 'org.gnome.system.location'});
        this._zoneData = zoneData;
        this._settings.connectObject(
            'changed::auto-detect',
            () => this._sync(),
            'changed::last-detected',
            () => {
                if (this._settings.get_int64('last-detected') === 0) this._detectNow();
            },
            'changed::data-base-url',
            () => {
                this._zones = null;
            },
            this
        );
        this._locationSettings.connectObject('changed::enabled', () => this._sync(), this);
        if (this._isDetectPending()) this._connect();
        else this._sync();
    }

    destroy(): void {
        if (this._timeoutId) GLib.Source.remove(this._timeoutId);
        this._timeoutId = 0;
        if (this._reconnectId) GLib.Source.remove(this._reconnectId);
        this._reconnectId = 0;
        this._settings.disconnectObject(this);
        this._locationSettings.disconnectObject(this);
        this._disconnect();
    }

    isFollowing(): boolean {
        return (
            this._settings.get_boolean('auto-detect') &&
            this._locationSettings.get_boolean('enabled')
        );
    }

    /** Checks the current location again, e.g. against a new year's zones. */
    recheck(): void {
        const fix = this._client?.fix;
        if (fix) this._check(fix);
        else if (this.isFollowing()) this._sync();
    }

    _sync(): void {
        if (!this.isFollowing()) this._disconnect();
        else if (!this._client) this._connect();
    }

    _detectNow(): void {
        this._disconnect();
        this._connect();
    }

    /**
     * A stored 0 is a "Detect now" that no detector answered: made while the extension was
     * disabled, or cut short by the lock screen. Prefs writing 0 again would change nothing, so
     * it is answered here. The default, also 0, means never detected.
     */
    _isDetectPending(): boolean {
        return this._settings.get_user_value('last-detected')?.get_int64() === 0;
    }

    /** Waits for the first fix, however long it takes; after 15 s that counts as a failure. */
    _connect(): void {
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TIMEOUT_SECONDS, () => {
            this._timeoutId = 0;
            console.warn(`No location after ${TIMEOUT_SECONDS} s`);
            this._recordFailure();
            return GLib.SOURCE_REMOVE;
        });
        this._client = new LocationClient(
            fix => this._onFix(fix),
            error => this._onError(error)
        );
    }

    _onFix(fix: Fix): void {
        if (this._timeoutId) GLib.Source.remove(this._timeoutId);
        this._timeoutId = 0;
        this._reconnectCount = 0;
        if (!this.isFollowing()) this._disconnect();
        this._check(fix);
    }

    _onError(error: unknown): void {
        console.warn(`Could not get the location: ${error}`);
        this._recordFailure();
        this._disconnect();
        if (this.isFollowing()) this._reconnectLater();
    }

    /** Connects again after 1, 5 and 15 minutes, then every hour, until a fix arrives. */
    _reconnectLater(): void {
        const delays = RECONNECT_DELAYS_MINUTES;
        const delay = delays[Math.min(this._reconnectCount, delays.length - 1)];
        this._reconnectCount++;
        if (this._reconnectId) GLib.Source.remove(this._reconnectId);
        this._reconnectId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, delay * 60, () => {
            this._reconnectId = 0;
            this._sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    _disconnect(): void {
        if (this._timeoutId) GLib.Source.remove(this._timeoutId);
        this._timeoutId = 0;
        if (this._reconnectId) GLib.Source.remove(this._reconnectId);
        this._reconnectId = 0;
        this._checkCancellable?.cancel();
        this._checkCancellable = null;
        this._client?.destroy();
        this._client = null;
        this._zones = null;
    }

    /**
     * Keeps the current zone when the location is outside every zone or not coded yet, and
     * when it is too rough to tell zones apart.
     */
    async _check({point, accuracyKm}: Fix): Promise<void> {
        this._checkCancellable?.cancel();
        const cancellable = new Gio.Cancellable();
        this._checkCancellable = cancellable;
        try {
            const zones = await this._zonesFor(malaysiaNow().get_year(), cancellable);
            const codes = zonesWithin(zones, point, accuracyKm);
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

    /** The year's zones, kept while following so that each move does not load them again. */
    async _zonesFor(year: number, cancellable: Gio.Cancellable): Promise<IndexedZone[]> {
        if (this._zones?.year === year) return this._zones.zones;
        const zones = await this._zoneData.getZones(year, cancellable);
        if (this.isFollowing()) this._zones = {year, zones};
        return zones;
    }

    /**
     * Stores minus the time of the attempt: never 0, so that "Detect now" setting 0 is always a
     * change.
     */
    _recordFailure(): void {
        this._settings.set_int64('last-detected', -unixNow());
    }
}
