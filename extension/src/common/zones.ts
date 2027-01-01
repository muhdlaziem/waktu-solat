// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import type Gio from 'gi://Gio';

import {indexZones, type IndexedZone} from '../shared/pip.ts';
import type {ZoneCollection, ZoneInfo} from '../shared/schema.ts';
import {readJsonFile} from './cache.ts';
import type {DataSource} from './source.ts';

export interface IndexedZoneMap {
    zones: ZoneInfo[];
    polygons: IndexedZone[];
}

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

    async getZoneList(year: number, cancellable: Gio.Cancellable): Promise<ZoneInfo[]> {
        const zones = await this._source.getZoneList(year, cancellable);
        return zones ?? this._readBundled<ZoneInfo[]>(year, 'zones.json', cancellable);
    }

    /** The polygons, indexed for zoneForFix, and the zone list they belong to. */
    async getZoneMap(year: number, cancellable: Gio.Cancellable): Promise<IndexedZoneMap> {
        const {zones, polygons} = (await this._source.getZoneMap(year, cancellable)) ?? {
            zones: await this._readBundled<ZoneInfo[]>(year, 'zones.json', cancellable),
            polygons: await this._readBundled<ZoneCollection>(year, 'zones.geojson', cancellable),
        };
        return {zones, polygons: indexZones(polygons)};
    }

    _readBundled<T>(year: number, name: string, cancellable: Gio.Cancellable): Promise<T> {
        return readJsonFile<T>(this._bundledDir.get_child(`${year}`).get_child(name), cancellable);
    }
}
