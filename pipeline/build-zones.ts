// SPDX-License-Identifier: GPL-2.0-or-later

// Builds site/v1/{year}/zones.geojson for every year in site/v1/meta.json from DOSM district
// boundaries plus our tables in pipeline/zones/ (see pipeline/README.md).

import {createHash} from 'node:crypto';
import {mkdir, readFile, stat, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';

import mapshaper from 'mapshaper';

import {KM_PER_DEGREE_LAT, kmPerDegreeLonAt, polygonContains} from '../extension/src/shared/pip.ts';
import type {Meta, PolygonCoordinates, Position, Ring} from '../extension/src/shared/schema.ts';
import type {EsolatZone} from './esolat.ts';
import {CACHE_DIR, readJson, SITE_V1_DIR, ZONES_DATA_DIR} from './files.ts';

const STATE_CODES: Record<string, string> = {
    Johor: 'JHR',
    Kedah: 'KDH',
    Kelantan: 'KTN',
    Melaka: 'MLK',
    'Negeri Sembilan': 'NGS',
    Pahang: 'PHG',
    Perak: 'PRK',
    Perlis: 'PLS',
    'Pulau Pinang': 'PNG',
    Sabah: 'SBH',
    Sarawak: 'SWK',
    Selangor: 'SGR',
    Terengganu: 'TRG',
    'W.P. Kuala Lumpur': 'WLY',
    'W.P. Labuan': 'WLY',
    'W.P. Putrajaya': 'WLY',
};
const CIRCLE_SEGMENTS = 64;

type Geometry =
    | {type: 'Polygon'; coordinates: PolygonCoordinates}
    | {type: 'MultiPolygon'; coordinates: PolygonCoordinates[]};

interface Feature<P> {
    type: 'Feature';
    properties: P;
    geometry: Geometry;
}

interface Collection<P> {
    type: 'FeatureCollection';
    features: Feature<P>[];
}

interface ZoneFeatureProperties {
    key: string;
    name: string;
    state: string;
    jakim_code: string | null;
}

interface CutterProperties extends ZoneFeatureProperties {
    cut_id: number;
    host: string;
}

interface Source {
    url: string;
    sha256: string;
}

interface SplitBase {
    district: string;
    code: string;
    name: string;
}

type MukimSplit = SplitBase & {mukims: string[]};
type IslandSplit = SplitBase & {islandsAt: Position[]};
type Split = MukimSplit | IslandSplit;

interface SpecialZone {
    code: string;
    name: string;
    state: string;
    centre: Position;
    radiusKm: number;
    clipToState?: boolean;
}

export interface YearOverrides {
    districts?: Record<string, string | null>;
    zones?: EsolatZone[];
}

function sha256(bytes: Buffer): string {
    return createHash('sha256').update(bytes).digest('hex');
}

async function loadSource<P>(name: string, source: Source): Promise<Collection<P>> {
    const path = `${CACHE_DIR}/sources/${name}.geojson`;
    let bytes = await readFile(path).catch(() => null);
    if (!bytes || sha256(bytes) !== source.sha256) {
        const response = await fetch(source.url);
        if (!response.ok) throw new Error(`HTTP ${response.status} from ${source.url}`);
        bytes = Buffer.from(await response.arrayBuffer());
        if (sha256(bytes) !== source.sha256)
            throw new Error(`${name}: sha256 mismatch, upstream changed`);
        await mkdir(dirname(path), {recursive: true});
        await writeFile(path, bytes);
    }
    return JSON.parse(bytes.toString('utf8')) as Collection<P>;
}

function polygonsOf(geometry: Geometry): PolygonCoordinates[] {
    return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

function districtFeatures(
    dosm: Collection<{state: string; district: string}>,
    table: Record<string, string>,
    overrides: YearOverrides
): Feature<ZoneFeatureProperties>[] {
    const unused = new Set(Object.keys(table));
    const features = dosm.features.map(({properties, geometry}): Feature<ZoneFeatureProperties> => {
        const key = `${properties.state}|${properties.district}`;
        if (!(key in table)) throw new Error(`districts.json has no entry for ${key}`);
        unused.delete(key);
        const overridden = overrides.districts && key in overrides.districts;
        return {
            type: 'Feature',
            properties: {
                key,
                name: properties.district,
                state: STATE_CODES[properties.state],
                jakim_code: overridden ? overrides.districts![key] : table[key],
            },
            geometry,
        };
    });
    if (unused.size > 0) throw new Error(`districts.json lists unknown districts: ${[...unused]}`);
    return features;
}

/** Moves the polygon parts of a district that contain `islandsAt` into a feature of their own. */
function splitIslands(
    host: Feature<ZoneFeatureProperties>,
    split: IslandSplit
): Feature<ZoneFeatureProperties> {
    const parts = polygonsOf(host.geometry);
    const islands = parts.filter(part =>
        split.islandsAt.some(point => polygonContains(part, point))
    );
    for (const point of split.islandsAt) {
        if (!islands.some(part => polygonContains(part, point)))
            throw new Error(`splits.json: no part of ${split.district} contains ${point}`);
    }
    host.geometry = {
        type: 'MultiPolygon',
        coordinates: parts.filter(part => !islands.includes(part)),
    };
    return {
        type: 'Feature',
        properties: {
            key: `${split.district}|${split.code}`,
            name: split.name,
            state: host.properties.state,
            jakim_code: split.code,
        },
        geometry: {type: 'MultiPolygon', coordinates: islands},
    };
}

type CutterSpec = Omit<CutterProperties, 'cut_id'> & {geometries: Geometry[]};

/** Mukim and town polygons may overlap, so they stay separate until mapshaper unions them. */
function mukimCutter(
    mukims: Collection<{shapeName: string}>,
    split: MukimSplit,
    state: string
): CutterSpec {
    const geometries = split.mukims.flatMap(name => {
        const found = mukims.features.filter(feature => feature.properties.shapeName === name);
        if (found.length === 0) throw new Error(`splits.json: geoBoundaries has no ${name}`);
        return found.map(feature => feature.geometry);
    });
    return {
        key: `${split.district}|${split.code}`,
        name: split.name,
        state,
        jakim_code: split.code,
        host: `key === ${JSON.stringify(split.district)}`,
        geometries,
    };
}

function circle([lon, lat]: Position, radiusKm: number): Ring {
    const ring: Ring = [];
    for (let i = 0; i <= CIRCLE_SEGMENTS; i++) {
        const angle = (2 * Math.PI * (i % CIRCLE_SEGMENTS)) / CIRCLE_SEGMENTS;
        ring.push([
            lon + (radiusKm * Math.cos(angle)) / kmPerDegreeLonAt(lat),
            lat + (radiusKm * Math.sin(angle)) / KM_PER_DEGREE_LAT,
        ]);
    }
    return ring;
}

function checkSpecialZonesApart(zones: SpecialZone[]): void {
    for (const [i, a] of zones.entries()) {
        for (const b of zones.slice(i + 1)) {
            const dx = (a.centre[0] - b.centre[0]) * kmPerDegreeLonAt(a.centre[1]);
            const dy = (a.centre[1] - b.centre[1]) * KM_PER_DEGREE_LAT;
            if (a.code !== b.code && Math.hypot(dx, dy) < a.radiusKm + b.radiusKm)
                throw new Error(
                    `special.json: ${a.name} (${a.code}) overlaps ${b.name} (${b.code})`
                );
        }
    }
}

function specialCutter(zone: SpecialZone): CutterSpec {
    const state = STATE_CODES[zone.state];
    if (!state) throw new Error(`special.json: unknown state ${zone.state}`);
    return {
        key: `special|${zone.name}`,
        name: zone.name,
        state,
        jakim_code: zone.code,
        host: zone.clipToState === false ? 'true' : `state === ${JSON.stringify(state)}`,
        geometries: [{type: 'Polygon', coordinates: [circle(zone.centre, zone.radiusKm)]}],
    };
}

/**
 * Unions each cutter, clips it to its host area, erases it from the districts, then adds it.
 * DOSM and geoBoundaries draw the same border differently: remove-slivers drops the strips of
 * the district left along it, and findZone gives those places to the nearest zone.
 */
function cutCommands(specs: CutterSpec[]): string[] {
    return specs.flatMap(({host}, id) => [
        `-filter 'cut_id === ${id}' target=cutters + name=cut_${id}`,
        `-dissolve2 cut_id copy-fields=key,name,state,jakim_code target=cut_${id}`,
        `-filter '${host}' target=districts + name=host_${id}`,
        `-clip target=cut_${id} source=host_${id}`,
        `-erase target=districts source=cut_${id} remove-slivers`,
        `-merge-layers target=districts,cut_${id} force name=districts`,
    ]);
}

interface Inputs {
    dosm: Collection<{state: string; district: string}>;
    mukims: Collection<{shapeName: string}>;
    table: Record<string, string>;
    splits: Split[];
    special: SpecialZone[];
    overrides: Record<string, YearOverrides>;
}

async function loadInputs(): Promise<Inputs> {
    const sources = await readJson<Record<'districts' | 'mukims', Source>>(
        `${ZONES_DATA_DIR}/sources.json`
    );
    const special = await readJson<SpecialZone[]>(`${ZONES_DATA_DIR}/special.json`);
    checkSpecialZonesApart(special);
    return {
        dosm: await loadSource('districts', sources.districts),
        mukims: await loadSource('mukims', sources.mukims),
        table: await readJson(`${ZONES_DATA_DIR}/districts.json`),
        splits: await readJson(`${ZONES_DATA_DIR}/splits.json`),
        special,
        overrides: await readJson(`${ZONES_DATA_DIR}/overrides.json`),
    };
}

async function buildYear(year: number, inputs: Inputs): Promise<number> {
    const districts = districtFeatures(inputs.dosm, inputs.table, inputs.overrides[year] ?? {});
    const cutterSpecs: CutterSpec[] = [];
    for (const split of inputs.splits) {
        const host = districts.find(feature => feature.properties.key === split.district);
        if (!host) throw new Error(`splits.json: unknown district ${split.district}`);
        if ('islandsAt' in split) districts.push(splitIslands(host, split));
        else cutterSpecs.push(mukimCutter(inputs.mukims, split, host.properties.state));
    }
    cutterSpecs.push(...inputs.special.map(specialCutter));

    const cutters = cutterSpecs.flatMap(({geometries, ...properties}, id) =>
        geometries.map((geometry): Feature<CutterProperties> => ({
            type: 'Feature',
            properties: {...properties, cut_id: id},
            geometry,
        }))
    );
    // Simplifying after the cuts would flatten the small circles and mukims into chords.
    const commands = [
        '-i districts.json',
        '-simplify 10% keep-shapes',
        '-i cutters.json',
        ...cutCommands(cutterSpecs),
        '-filter-fields name,state,jakim_code target=districts',
        '-o format=geojson precision=0.0001 target=districts zones.geojson',
    ];
    const output = await mapshaper.applyCommands(commands.join('\n'), {
        'districts.json': {type: 'FeatureCollection', features: districts},
        'cutters.json': {type: 'FeatureCollection', features: cutters},
    });

    const built = JSON.parse(output['zones.geojson']) as Collection<{
        name: string;
        geometry: unknown;
    }>;
    const empty = built.features.filter(feature => !feature.geometry).map(f => f.properties.name);
    if (empty.length > 0) throw new Error(`${year}: features left without geometry: ${empty}`);

    const path = `${SITE_V1_DIR}/${year}/zones.geojson`;
    await writeFile(path, output['zones.geojson']);
    return (await stat(path)).size;
}

const meta = await readJson<Meta>(`${SITE_V1_DIR}/meta.json`);
const inputs = await loadInputs();
for (const year of meta.years) {
    const size = await buildYear(year, inputs);
    console.log(`${year}/zones.geojson: ${(size / 1024).toFixed(0)} KiB`);
}
