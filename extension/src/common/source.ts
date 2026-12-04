// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';

import type {ZoneYear} from '../shared/schema.ts';
import {isCancelled, readCache, writeCache} from './cache.ts';
import {fetchEsolatYear} from './esolat.ts';
import {HttpError, sendJson} from './http.ts';

const USER_AGENT = 'waktu-solat-gnome-extension (+https://github.com/muhdlaziem/waktu-solat)';
const REQUEST_TIMEOUT_SECONDS = 30;
const MAX_CACHE_AGE_SECONDS = 7 * 24 * 60 * 60;

export type YearFileName = 'zones.json' | 'zones.geojson';

/**
 * Prayer times and zone files, from a local cache refreshed weekly from the published data.
 * Owns its HTTP session: destroy() cancels every request in flight.
 */
export class DataSource {
    baseUrl: string;
    _session: Soup.Session;
    _cancellable: Gio.Cancellable;

    constructor(baseUrl: string) {
        this.baseUrl = baseUrl;
        this._session = new Soup.Session({
            user_agent: USER_AGENT,
            timeout: REQUEST_TIMEOUT_SECONDS,
        });
        this._cancellable = new Gio.Cancellable();
    }

    destroy(): void {
        this._cancellable.cancel();
        this._session.abort();
    }

    /** Fresh cache, then the published file, then e-solat, then a stale cache. */
    async getZoneYear(zone: string, year: number): Promise<ZoneYear | null> {
        const cacheName = `${year}-${zone}.json`;
        const cached = await readCache<ZoneYear>(cacheName, this._cancellable);
        if (cached && cached.ageSeconds < MAX_CACHE_AGE_SECONDS) return cached.data;

        const published = await this._fetchPublished<ZoneYear>(`${year}/${zone}.json`);
        const fetched =
            published && published.zone === zone && published.year === year
                ? published
                : await this._fetchFromEsolat(zone, year);
        if (!fetched) return cached?.data ?? null;
        await writeCache(cacheName, fetched, this._cancellable);
        return fetched;
    }

    /** Fresh cache, then the published file, then a stale cache. */
    async getYearFile<T>(year: number, name: YearFileName): Promise<T | null> {
        const cacheName = `${year}-${name}`;
        const cached = await readCache<T>(cacheName, this._cancellable);
        if (cached && cached.ageSeconds < MAX_CACHE_AGE_SECONDS) return cached.data;

        const fetched = await this._fetchPublished<T>(`${year}/${name}`);
        if (!fetched) return cached?.data ?? null;
        await writeCache(cacheName, fetched, this._cancellable);
        return fetched;
    }

    async _fetchPublished<T>(path: string): Promise<T | null> {
        const base = this.baseUrl.endsWith('/') ? this.baseUrl : `${this.baseUrl}/`;
        const message = Soup.Message.new('GET', `${base}${path}`);
        try {
            return await sendJson<T>(this._session, message, this._cancellable);
        } catch (error) {
            if (isCancelled(error)) throw error;
            if (!(error instanceof HttpError && error.status === Soup.Status.NOT_FOUND))
                console.warn(`Could not fetch ${base}${path}: ${error}`);
            return null;
        }
    }

    async _fetchFromEsolat(zone: string, year: number): Promise<ZoneYear | null> {
        try {
            return await fetchEsolatYear(this._session, zone, year, this._cancellable);
        } catch (error) {
            if (isCancelled(error)) throw error;
            console.warn(`Could not fetch ${zone} ${year} from e-solat: ${error}`);
            return null;
        }
    }
}
