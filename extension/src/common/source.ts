// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {coversYear} from '../shared/normalize.ts';
import {isZoneCode} from '../shared/schema.ts';
import type {ZoneCollection, ZoneInfo, ZoneYear} from '../shared/schema.ts';
import {deleteCache, isCancelled, readCache, writeCache} from './cache.ts';
import type {Logger} from './cache.ts';
import {fetchEsolatYear} from './esolat.ts';
import {HttpError, sendJson} from './http.ts';

const USER_AGENT = 'waktu-solat-gnome-extension (+https://github.com/muhdlaziem/waktu-solat)';
const REQUEST_TIMEOUT_SECONDS = 30;
const MAX_CACHE_AGE_SECONDS = 7 * 24 * 60 * 60;

/** A year's polygons and the zone list they were published with, cached as one file. */
export interface ZoneMap {
    zones: ZoneInfo[];
    polygons: ZoneCollection;
}

/**
 * Prayer times and zone files, from a local cache refreshed weekly from the published data.
 * Every request takes the caller's cancellable; destroy() aborts the HTTP session.
 */
export class DataSource {
    _settings: Gio.Settings;
    _logger: Logger;
    _session: Soup.Session;

    constructor(settings: Gio.Settings, logger: Logger) {
        this._settings = settings;
        this._logger = logger;
        this._session = new Soup.Session({
            user_agent: USER_AGENT,
            timeout: REQUEST_TIMEOUT_SECONDS,
        });
    }

    destroy(): void {
        this._session.abort();
    }

    /**
     * The published file, or a cached one of any age. With neither for the whole year, e-solat,
     * which comes last because its times have no zone list to show that the code has moved to
     * another area. It is not asked when Pages' zone list for the year leaves the zone out: then
     * e-solat has nothing either, and asking on every refresh is wasted load on it.
     *
     * Null for anything but a zone code. Codes come from published data (auto-detect, the
     * prefs list) and become a cache file name and a URL path.
     */
    async getZoneYear(
        zone: string,
        year: number,
        cancellable: Gio.Cancellable
    ): Promise<ZoneYear | null> {
        if (!isZoneCode(zone)) return null;
        const published = await this.getPublishedZoneYear(zone, year, cancellable);
        if (published && coversYear(published.days, year)) return published;
        if (await this.isRetired(zone, year, cancellable)) return published;
        return this._cached(`${year}-${zone}.json`, cancellable, () =>
            this._fetchFromEsolat(zone, year, cancellable)
        );
    }

    /** Cache and Pages only, for prefetching a year that may not be published yet. */
    getPublishedZoneYear(
        zone: string,
        year: number,
        cancellable: Gio.Cancellable
    ): Promise<ZoneYear | null> {
        if (!isZoneCode(zone)) return Promise.resolve(null);
        return this._cached(`${year}-${zone}.json`, cancellable, () =>
            this._fetchPublishedZoneYear(zone, year, cancellable)
        );
    }

    /** True when the published zone list for `year` exists and leaves `zone` out. */
    async isRetired(zone: string, year: number, cancellable: Gio.Cancellable): Promise<boolean> {
        const zones = await this.getZoneList(year, cancellable);
        return zones !== null && !zones.some(info => info.code === zone);
    }

    getZoneList(year: number, cancellable: Gio.Cancellable): Promise<ZoneInfo[] | null> {
        return this._cached(`${year}-zones.json`, cancellable, async () => {
            const zones = await this._fetchPublished<ZoneInfo[]>(`${year}/zones.json`, cancellable);
            if (zones) await this._saveZoneList(year, zones, cancellable);
            return zones;
        });
    }

    getZoneMap(year: number, cancellable: Gio.Cancellable): Promise<ZoneMap | null> {
        return this._cached(`${year}-map.json`, cancellable, async () => {
            const published = await this._fetchYearFile<ZoneCollection>(
                year,
                'zones.geojson',
                cancellable
            );
            return published && {zones: published.zones, polygons: published.file};
        });
    }

    /**
     * A cache younger than a week, else `fetch` (cached on success), else a cache of any age.
     * Each data URL has a cache folder of its own, so that changing the URL takes effect at once.
     */
    async _cached<T>(
        name: string,
        cancellable: Gio.Cancellable,
        fetch: () => Promise<T | null>
    ): Promise<T | null> {
        const cacheName = this._cacheName(name);
        const cached = await readCache<T>(cacheName, this._logger, cancellable);
        if (cached && cached.ageSeconds < MAX_CACHE_AGE_SECONDS) return cached.data;

        const fetched = await fetch();
        if (!fetched) return cached?.data ?? null;
        await writeCache(cacheName, fetched, this._logger, cancellable);
        return fetched;
    }

    async _fetchPublishedZoneYear(
        zone: string,
        year: number,
        cancellable: Gio.Cancellable
    ): Promise<ZoneYear | null> {
        const published = await this._fetchYearFile<ZoneYear>(year, `${zone}.json`, cancellable);
        const file = published?.file;
        const valid = file?.zone === zone && file.year === year && Array.isArray(file.days);
        return valid ? file : null;
    }

    /**
     * A published file of a year, only together with the year's zone list: a zone code can move to
     * another area within a year, and each cached file has an age of its own.
     */
    async _fetchYearFile<T>(
        year: number,
        name: string,
        cancellable: Gio.Cancellable
    ): Promise<{file: T; zones: ZoneInfo[]} | null> {
        const [file, zones] = await Promise.all([
            this._fetchPublished<T>(`${year}/${name}`, cancellable),
            this._fetchPublished<ZoneInfo[]>(`${year}/zones.json`, cancellable),
        ]);
        if (!file || !zones) return null;
        await this._saveZoneList(year, zones, cancellable);
        return {file, zones};
    }

    /** A list that differs from the cached one also drops the year's other cached files. */
    async _saveZoneList(
        year: number,
        zones: ZoneInfo[],
        cancellable: Gio.Cancellable
    ): Promise<void> {
        const cacheName = this._cacheName(`${year}-zones.json`);
        const cached = await readCache<ZoneInfo[]>(cacheName, this._logger, cancellable);
        if (cached && JSON.stringify(cached.data) !== JSON.stringify(zones)) {
            const codes = cached.data.map(info => info.code).filter(isZoneCode);
            const names = ['map.json', ...codes.map(code => `${code}.json`)];
            await Promise.all(
                names.map(name =>
                    deleteCache(this._cacheName(`${year}-${name}`), this._logger, cancellable)
                )
            );
        }
        await writeCache(cacheName, zones, this._logger, cancellable);
    }

    async _fetchPublished<T>(path: string, cancellable: Gio.Cancellable): Promise<T | null> {
        const url = `${this._baseUrl()}${path}`;
        try {
            return await sendJson<T>(this._session, Soup.Message.new('GET', url), cancellable);
        } catch (error) {
            if (isCancelled(error)) throw error;
            if (!(error instanceof HttpError && error.status === Soup.Status.NOT_FOUND))
                this._logger.warn(`Could not fetch ${url}: ${error}`);
            return null;
        }
    }

    _cacheName(name: string): string {
        return `${GLib.uri_escape_string(this._baseUrl(), null, false)}/${name}`;
    }

    _baseUrl(): string {
        const url = this._settings.get_string('data-base-url');
        return url.endsWith('/') ? url : `${url}/`;
    }

    async _fetchFromEsolat(
        zone: string,
        year: number,
        cancellable: Gio.Cancellable
    ): Promise<ZoneYear | null> {
        try {
            return await fetchEsolatYear(this._session, zone, year, cancellable);
        } catch (error) {
            if (isCancelled(error)) throw error;
            this._logger.warn(`Could not fetch ${zone} ${year} from e-solat: ${error}`);
            return null;
        }
    }
}
