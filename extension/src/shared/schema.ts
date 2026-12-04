// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

export const PRAYERS = [
    'imsak',
    'fajr',
    'syuruk',
    'dhuha',
    'dhuhr',
    'asr',
    'maghrib',
    'isha',
] as const;

export type Prayer = (typeof PRAYERS)[number];

/** A JAKIM zone code such as `WLY01`. */
export function isZoneCode(code: string): boolean {
    return /^[A-Z]{3}\d{2}$/.test(code);
}

export type PrayerDay = {date: string; hijri: string} & Record<Prayer, string>;

export interface ZoneYear {
    zone: string;
    year: number;
    tz: 'Asia/Kuala_Lumpur';
    /** Qibla bearing; null for the zones e-solat publishes none for. */
    bearing: string | null;
    days: PrayerDay[];
}

export interface ZoneInfo {
    code: string;
    state: string;
    stateName: string;
    districts: string[];
}

export interface Meta {
    generatedAt: string;
    years: number[];
    zonesVersion: string;
    source: string;
    attribution: string[];
}

export type Position = [lon: number, lat: number];

export type Ring = Position[];

export type PolygonCoordinates = Ring[];

export interface ZoneProperties {
    name: string;
    state: string;
    jakim_code: string | null;
}

export interface ZoneFeature {
    type: 'Feature';
    properties: ZoneProperties;
    geometry:
        | {type: 'Polygon'; coordinates: PolygonCoordinates}
        | {type: 'MultiPolygon'; coordinates: PolygonCoordinates[]};
}

export interface ZoneCollection {
    type: 'FeatureCollection';
    features: ZoneFeature[];
}

export type RawPrayerTime = {hijri: string; date: string; day: string} & Record<Prayer, string>;

export interface RawEsolatResponse {
    prayerTime: RawPrayerTime[] | {data: string[]};
    status: string;
    zone: string;
    bearing?: string;
}
