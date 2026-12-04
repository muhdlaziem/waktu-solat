// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import type {PolygonCoordinates, Position, Ring, ZoneCollection, ZoneProperties} from './schema.ts';

const KM_PER_DEGREE_LAT = 110.574;
const KM_PER_DEGREE_LON_AT_EQUATOR = 111.32;
const NEAREST_LIMIT_KM = 20;

interface BBox {
    minLon: number;
    minLat: number;
    maxLon: number;
    maxLat: number;
}

export interface IndexedZone {
    properties: ZoneProperties;
    polygons: PolygonCoordinates[];
    bbox: BBox;
}

function bboxOf(polygons: PolygonCoordinates[]): BBox {
    const bbox = {minLon: Infinity, minLat: Infinity, maxLon: -Infinity, maxLat: -Infinity};
    for (const [lon, lat] of polygons.flatMap(polygon => polygon[0])) {
        bbox.minLon = Math.min(bbox.minLon, lon);
        bbox.minLat = Math.min(bbox.minLat, lat);
        bbox.maxLon = Math.max(bbox.maxLon, lon);
        bbox.maxLat = Math.max(bbox.maxLat, lat);
    }
    return bbox;
}

export function indexZones(collection: ZoneCollection): IndexedZone[] {
    return collection.features.map(feature => {
        const {geometry} = feature;
        const polygons =
            geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
        return {properties: feature.properties, polygons, bbox: bboxOf(polygons)};
    });
}

function bboxContains(bbox: BBox, [lon, lat]: Position, marginLon = 0, marginLat = 0): boolean {
    return (
        lon >= bbox.minLon - marginLon &&
        lon <= bbox.maxLon + marginLon &&
        lat >= bbox.minLat - marginLat &&
        lat <= bbox.maxLat + marginLat
    );
}

function ringContains(ring: Ring, [lon, lat]: Position): boolean {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [lonI, latI] = ring[i];
        const [lonJ, latJ] = ring[j];
        const crosses =
            latI > lat !== latJ > lat &&
            lon < ((lonJ - lonI) * (lat - latI)) / (latJ - latI) + lonI;
        if (crosses) inside = !inside;
    }
    return inside;
}

export function polygonContains([outer, ...holes]: PolygonCoordinates, point: Position): boolean {
    return ringContains(outer, point) && !holes.some(hole => ringContains(hole, point));
}

/** Distance in km from `point` to segment a-b, on a flat projection centred on `point`. */
function segmentDistanceKm(point: Position, a: Position, b: Position): number {
    const kmPerDegreeLon = KM_PER_DEGREE_LON_AT_EQUATOR * Math.cos((point[1] * Math.PI) / 180);
    const ax = (a[0] - point[0]) * kmPerDegreeLon;
    const ay = (a[1] - point[1]) * KM_PER_DEGREE_LAT;
    const bx = (b[0] - point[0]) * kmPerDegreeLon;
    const by = (b[1] - point[1]) * KM_PER_DEGREE_LAT;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    const t =
        lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared));
    return Math.hypot(ax + t * dx, ay + t * dy);
}

function edgeDistanceKm(zone: IndexedZone, point: Position): number {
    let nearest = Infinity;
    for (const ring of zone.polygons.flat()) {
        for (let i = 1; i < ring.length; i++)
            nearest = Math.min(nearest, segmentDistanceKm(point, ring[i - 1], ring[i]));
    }
    return nearest;
}

/**
 * Returns the zone containing `point`, or else the zone whose edge is nearest within
 * `limitKm` (points on the coast often fall just outside simplified polygons), or null.
 */
export function findZone(
    zones: readonly IndexedZone[],
    point: Position,
    limitKm = NEAREST_LIMIT_KM
): ZoneProperties | null {
    const hit = zones.find(
        zone =>
            bboxContains(zone.bbox, point) &&
            zone.polygons.some(polygon => polygonContains(polygon, point))
    );
    if (hit) return hit.properties;

    const marginLat = limitKm / KM_PER_DEGREE_LAT;
    const marginLon =
        limitKm / (KM_PER_DEGREE_LON_AT_EQUATOR * Math.cos((point[1] * Math.PI) / 180));
    let nearest: ZoneProperties | null = null;
    let nearestKm = limitKm;
    for (const zone of zones) {
        if (!bboxContains(zone.bbox, point, marginLon, marginLat)) continue;
        const distanceKm = edgeDistanceKm(zone, point);
        if (distanceKm <= nearestKm) {
            nearest = zone.properties;
            nearestKm = distanceKm;
        }
    }
    return nearest;
}
