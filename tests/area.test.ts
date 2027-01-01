// SPDX-License-Identifier: GPL-2.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';

import {areaChanged, zoneArea} from '../extension/src/shared/area.ts';

const zone = (code: string, ...districts: string[]) => ({
    code,
    state: 'SGR',
    stateName: 'Selangor',
    districts,
});
const seen = zoneArea(2026, zone('SGR02', 'Kuala Selangor', 'Sabak Bernam'));

test('areaChanged: the same code covers other districts in another year', () => {
    assert.equal(areaChanged(seen, 2027, zone('SGR02', 'Gombak')), true);
});

test('areaChanged ignores the same districts, another code and a first run', () => {
    assert.equal(areaChanged(seen, 2027, zone('SGR02', 'Kuala Selangor', 'Sabak Bernam')), false);
    assert.equal(areaChanged(seen, 2027, zone('SGR06', 'Sabak Bernam')), false);
    assert.equal(areaChanged('', 2027, zone('SGR02', 'Gombak')), false);
});

test('areaChanged ignores e-solat rewording its list within a year', () => {
    assert.equal(areaChanged(seen, 2026, zone('SGR02', 'K. Selangor', 'Sabak Bernam')), false);
});

test('areaChanged: a code given to other districts within a year', () => {
    const kuching = zoneArea(2027, zone('SWK08', 'Kuching', 'Bau', 'Lundu', 'Sematan'));
    assert.equal(areaChanged(kuching, 2027, zone('SWK08', 'Mukah', 'Dalat', 'Sibu')), true);
    assert.equal(areaChanged(kuching, 2027, zone('SWK12', 'Siburan', 'Kuching', 'Bau')), false);
});
