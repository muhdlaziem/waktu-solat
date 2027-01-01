// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Geoclue from 'gi://Geoclue?version=2.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {isCancelled} from '../common/cache.ts';
import type {Logger} from '../common/cache.ts';
import {malaysiaNow, unixNow} from '../common/clock.ts';
import type {IndexedZoneMap, ZoneData} from '../common/zones.ts';
import {zoneArea} from '../shared/area.ts';
import {zoneForFix} from '../shared/pip.ts';
import {retryDelayMinutes} from '../shared/retry.ts';
import {DETECT_TIMEOUT_SECONDS, isDetectPending, type DetectFailure} from '../shared/prayer.ts';
import type {Position} from '../shared/schema.ts';

Gio._promisify(Geoclue.ClientProxy.prototype, 'call_start', 'call_start_finish');

const BUS_NAME = 'org.freedesktop.GeoClue2';
/** GeoClue lets this desktop ID locate without asking (see /etc/geoclue/geoclue.conf). */
const DESKTOP_ID = 'org.gnome.Shell';
/**
 * Wi-Fi and cell positioning. CITY is GeoIP only; GPS sources are EXACT, so GeoClue never starts
 * them for this client (a following client would keep the GNSS powered for no better zone).
 */
const ACCURACY = Geoclue.AccuracyLevel.STREET;
/**
 * GeoClue reports a new location only this far from the last one, so standing still costs
 * nothing. It ignores accuracy: a precise fix this close to a rough one is dropped too, so it is
 * set only after a detection.
 */
const DISTANCE_THRESHOLD_METRES = 1000;
/** Catches GeoIP if GeoClue's labels change: Wi-Fi fixes are well under this, GeoIP about 25 km. */
const MAX_ACCURACY_KM = 10;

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
    /** GeoClue's label for the source: "WiFi", "3GPP", "GeoIP (ichnaea)"... */
    description: string;
}

/**
 * GeoIP, from GeoClue's IP source or from a Wi-Fi lookup the service answered by IP ("ipf
 * fallback (from WiFi data)"). Its accuracy is the service's guess: an address can locate to
 * another state, where a 25 km circle may still fit inside one zone (Kota Kinabalu, Miri...).
 */
function isApproximate({accuracyKm, description}: Fix): boolean {
    return (
        accuracyKm > MAX_ACCURACY_KM ||
        description.startsWith('GeoIP') ||
        description.startsWith('ipf fallback')
    );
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

    /** From now on, reports only moves of at least the distance threshold. */
    reportMovesOnly(): void {
        // The proxy caches the value GeoClue reports back, so later fixes send nothing.
        if (this._client!.distance_threshold !== DISTANCE_THRESHOLD_METRES)
            this._client!.distance_threshold = DISTANCE_THRESHOLD_METRES;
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
                description: location.description ?? '',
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
 * polygons. "Detect now" (`detect-requested` set to the time) connects a new client. Each new
 * client waits for a Wi-Fi or cell fix; GeoIP, which GeoClue sends first, never decides. When not
 * following, the client stops after that detection.
 */
export class ZoneDetector {
    _settings: Gio.Settings;
    _locationSettings: Gio.Settings;
    _zoneData: ZoneData;
    _logger: Logger;
    _client: LocationClient | null = null;
    /** The zone check in flight; disconnecting cancels it, so that it cannot set the zone later. */
    _checkCancellable: Gio.Cancellable | null = null;
    _zoneMap: (IndexedZoneMap & {year: number; url: string}) | null = null;
    _timeoutId = 0;
    _reconnectId = 0;
    _reconnectCount = 0;

    constructor(settings: Gio.Settings, zoneData: ZoneData, logger: Logger) {
        this._settings = settings;
        this._locationSettings = new Gio.Settings({schema_id: 'org.gnome.system.location'});
        this._zoneData = zoneData;
        this._logger = logger;
        this._settings.connectObject(
            'changed::auto-detect',
            () => this._sync(),
            'changed::detect-requested',
            () => this._detectNow(),
            this
        );
        this._locationSettings.connectObject('changed::enabled', () => this._sync(), this);
        if (this._isDetectPending() || this.isFollowing()) this._connect();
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

    /** Checks the current location again, with the zones loaded anew: a code may have moved. */
    recheck(): void {
        this._zoneMap = null;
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
     * A "Detect now" newer than the last result: made while the extension was disabled, or cut
     * short by the lock screen.
     */
    _isDetectPending(): boolean {
        return isDetectPending(
            this._settings.get_int64('detect-requested'),
            this._settings.get_int64('last-detected')
        );
    }

    /**
     * Gives GeoIP 15 s for a Wi-Fi fix to follow, then checks the latest fix. With no fix
     * by then, records the failure and checks the first one that arrives, however late.
     */
    _connect(): void {
        if (this._timeoutId) GLib.Source.remove(this._timeoutId);
        this._timeoutId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            DETECT_TIMEOUT_SECONDS,
            () => {
                this._timeoutId = 0;
                const fix = this._client!.fix;
                if (fix) {
                    this._check(fix);
                } else {
                    this._logger.warn(`No location after ${DETECT_TIMEOUT_SECONDS} s`);
                    this._recordFailure('no-location');
                }
                return GLib.SOURCE_REMOVE;
            }
        );
        this._client = new LocationClient(
            fix => this._onFix(fix),
            error => this._onError(error)
        );
    }

    _onFix(fix: Fix): void {
        this._reconnectCount = 0;
        this._check(fix);
    }

    _onError(error: unknown): void {
        this._logger.warn(`Could not get the location: ${error}`);
        this._recordFailure('unavailable');
        this._disconnect();
        if (this.isFollowing()) this._reconnectLater();
    }

    /** Connects again after 1, 5 and 15 minutes, then every hour, until a fix arrives. */
    _reconnectLater(): void {
        const delay = retryDelayMinutes(this._reconnectCount);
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
        this._zoneMap = null;
    }

    /**
     * Keeps the current zone when the location is outside every zone or not coded yet, when it
     * is GeoIP, and while the current zone is within the fix's accuracy.
     */
    async _check(fix: Fix): Promise<void> {
        if (isApproximate(fix)) {
            // GeoIP comes first; the Wi-Fi fix may follow within the timeout.
            if (this._timeoutId) return;
            this._logger.warn(
                `Location only approximate: ${fix.description}, ${Math.round(fix.accuracyKm)} km`
            );
            this._recordFailure('approximate');
            this._endDetection();
            return;
        }
        this._checkCancellable?.cancel();
        const cancellable = new Gio.Cancellable();
        this._checkCancellable = cancellable;
        try {
            const year = malaysiaNow().get_year();
            const {zones, polygons} = await this._zoneMapFor(year, cancellable);
            const current = this._settings.get_string('zone');
            const code = zoneForFix(polygons, fix.point, fix.accuracyKm, current);
            const info = zones.find(zone => zone.code === code);
            // Before zone, so that the scheduler can tell if the code has moved from this area.
            if (info) this._settings.set_string('zone-area', zoneArea(year, info));
            if (code) this._settings.set_string('zone', code);
            // Before last-detected, which prefs watches.
            this._settings.set_boolean('detected-unpublished', code === null);
            this._settings.set_int64('last-detected', unixNow());
        } catch (error) {
            if (isCancelled(error)) return;
            this._logger.warn(`Could not detect the zone: ${error}`);
            this._recordFailure('no-zone-data');
        }
        this._endDetection();
    }

    /** A one-shot client stops after its detection; a following one then reports only moves. */
    _endDetection(): void {
        if (!this.isFollowing()) {
            this._disconnect();
            return;
        }
        if (this._timeoutId) GLib.Source.remove(this._timeoutId);
        this._timeoutId = 0;
        this._client!.reportMovesOnly();
    }

    /** The year's zones, kept while the client runs so that each fix does not load them again. */
    async _zoneMapFor(year: number, cancellable: Gio.Cancellable): Promise<IndexedZoneMap> {
        const url = this._settings.get_string('data-base-url');
        if (this._zoneMap?.year !== year || this._zoneMap.url !== url)
            this._zoneMap = {...(await this._zoneData.getZoneMap(year, cancellable)), year, url};
        return this._zoneMap;
    }

    /** Stores minus the time of the attempt, so that prefs can tell a failure from a success. */
    _recordFailure(reason: DetectFailure): void {
        // Before last-detected, which prefs watches.
        this._settings.set_string('detect-failure', reason);
        this._settings.set_int64('last-detected', -unixNow());
    }
}
