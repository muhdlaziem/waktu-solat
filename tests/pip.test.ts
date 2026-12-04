// SPDX-License-Identifier: GPL-2.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';

import {findZone, indexZones, zonesWithin} from '../extension/src/shared/pip.ts';
import type {Ring, ZoneCollection, ZoneFeature} from '../extension/src/shared/schema.ts';

function square(minLon: number, minLat: number, size: number): Ring {
    return [
        [minLon, minLat],
        [minLon + size, minLat],
        [minLon + size, minLat + size],
        [minLon, minLat + size],
        [minLon, minLat],
    ];
}

function feature(code: string, geometry: ZoneFeature['geometry']): ZoneFeature {
    return {type: 'Feature', properties: {name: code, state: 'TST', jakim_code: code}, geometry};
}

// A district with an enclave (like Sepang around Putrajaya), plus a zone made of two islands.
const zones = indexZones({
    type: 'FeatureCollection',
    features: [
        feature('OUTER', {
            type: 'Polygon',
            coordinates: [square(101, 3, 1), square(101.4, 3.4, 0.2)],
        }),
        feature('ENCLAVE', {type: 'Polygon', coordinates: [square(101.4, 3.4, 0.2)]}),
        feature('ISLANDS', {
            type: 'MultiPolygon',
            coordinates: [[square(104, 2, 0.1)], [square(104.5, 2.5, 0.1)]],
        }),
    ],
} satisfies ZoneCollection);

test('finds the polygon containing the point', () => {
    assert.equal(findZone(zones, [101.1, 3.1])?.jakim_code, 'OUTER');
});

test('a point in a hole belongs to the enclave, not the surrounding district', () => {
    assert.equal(findZone(zones, [101.5, 3.5])?.jakim_code, 'ENCLAVE');
});

test('every part of a MultiPolygon counts', () => {
    assert.equal(findZone(zones, [104.05, 2.05])?.jakim_code, 'ISLANDS');
    assert.equal(findZone(zones, [104.55, 2.55])?.jakim_code, 'ISLANDS');
});

test('a point just off the coast resolves to the nearest edge', () => {
    // About 5.5 km east of OUTER's east edge (lon 102), far from the islands.
    assert.equal(findZone(zones, [102.05, 3.5])?.jakim_code, 'OUTER');
});

test('picks the nearer of two zones when both are within range', () => {
    // Two coastal zones 0.2° (about 22 km) apart, with sea between them.
    const coast = indexZones({
        type: 'FeatureCollection',
        features: [
            feature('WEST', {type: 'Polygon', coordinates: [square(101, 3, 1)]}),
            feature('EAST', {type: 'Polygon', coordinates: [square(102.2, 3, 1)]}),
        ],
    });
    assert.equal(findZone(coast, [102.08, 3.5])?.jakim_code, 'WEST');
    assert.equal(findZone(coast, [102.15, 3.5])?.jakim_code, 'EAST');
});

test('returns null beyond the limit', () => {
    assert.equal(findZone(zones, [103, 3.5]), null);
    assert.equal(findZone(zones, [102.05, 3.5], 1), null);
});

function codesWithin(point: [number, number], radiusKm: number): (string | null)[] {
    return zonesWithin(zones, point, radiusKm).map(zone => zone.jakim_code);
}

test('a precise fix inside a zone gives only that zone', () => {
    assert.deepEqual(codesWithin([101.1, 3.1], 0.05), ['OUTER']);
});

test('a rough fix lists every zone within its accuracy, the zone at the point first', () => {
    // 0.1° (about 11 km) west of the enclave, as GeoIP near Putrajaya would be.
    assert.deepEqual(codesWithin([101.3, 3.5], 25), ['OUTER', 'ENCLAVE']);
    assert.deepEqual(codesWithin([101.3, 3.5], 5), ['OUTER']);
    assert.deepEqual(codesWithin([101.5, 3.5], 25), ['ENCLAVE', 'OUTER']);
});

test('districts that share a code count once', () => {
    const halves = indexZones({
        type: 'FeatureCollection',
        features: [
            feature('SAME', {type: 'Polygon', coordinates: [square(101, 3, 0.5)]}),
            feature('SAME', {type: 'Polygon', coordinates: [square(101.5, 3, 0.5)]}),
        ],
    });
    assert.deepEqual(
        zonesWithin(halves, [101.49, 3.2], 10).map(zone => zone.jakim_code),
        ['SAME']
    );
});

test('nothing within reach gives no zones', () => {
    assert.deepEqual(codesWithin([103, 3.5], 25), []);
});
