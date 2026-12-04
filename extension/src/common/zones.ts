// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import type Gio from 'gi://Gio';

import {indexZones, type IndexedZone} from '../shared/pip.ts';
import type {ZoneCollection, ZoneInfo} from '../shared/schema.ts';
import {readJsonFile} from './cache.ts';
import type {DataSource, YearFileName} from './source.ts';

/**
 * The zone list and polygons for a year, from the data source or, failing that, the copy
 * bundled with the extension, which has the years published when it was built. Another
 * year's copy is never used: zones change between years.
 */
export class ZoneData {
    _source: DataSource;
    _bundledDir: Gio.File;

    constructor(source: DataSource, extensionDir: Gio.File) {
        this._source = source;
        this._bundledDir = extensionDir.get_child('data');
    }

    getZoneList(year: number, cancellable: Gio.Cancellable): Promise<ZoneInfo[]> {
        return this._load<ZoneInfo[]>(year, 'zones.json', cancellable);
    }

    /** The polygons, indexed for zonesWithin. */
    async getZones(year: number, cancellable: Gio.Cancellable): Promise<IndexedZone[]> {
        return indexZones(await this._load<ZoneCollection>(year, 'zones.geojson', cancellable));
    }

    async _load<T>(year: number, name: YearFileName, cancellable: Gio.Cancellable): Promise<T> {
        const fetched = await this._source.getYearFile<T>(year, name, cancellable);
        if (fetched !== null) return fetched;
        return readJsonFile<T>(this._bundledDir.get_child(`${year}`).get_child(name), cancellable);
    }
}
