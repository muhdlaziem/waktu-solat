// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import type Gio from 'gi://Gio';

import {indexZones, zonesWithin} from '../shared/pip.ts';
import type {Position, ZoneCollection, ZoneInfo, ZoneProperties} from '../shared/schema.ts';
import {readJsonFile} from './cache.ts';
import type {DataSource, YearFileName} from './source.ts';

/**
 * The zone list and polygons for a year, from the data source or, failing that, the copy
 * bundled with the extension (the latest year when it was built).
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

    /** The zones within `accuracyKm` of `point`, the zone at `point` first (see zonesWithin). */
    async locate(
        year: number,
        point: Position,
        accuracyKm: number,
        cancellable: Gio.Cancellable
    ): Promise<ZoneProperties[]> {
        const zones = await this._load<ZoneCollection>(year, 'zones.geojson', cancellable);
        return zonesWithin(indexZones(zones), point, accuracyKm);
    }

    async _load<T>(year: number, name: YearFileName, cancellable: Gio.Cancellable): Promise<T> {
        const fetched = await this._source.getYearFile<T>(year, name, cancellable);
        if (fetched !== null) return fetched;
        return readJsonFile<T>(this._bundledDir.get_child(name), cancellable);
    }
}
