// SPDX-License-Identifier: GPL-2.0-or-later

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import {parseZoneOptions, splitDescription, zonesOfYear} from '../pipeline/esolat.ts';

const html = readFileSync(new URL('./fixtures/esolat-inputzone.html', import.meta.url), 'utf8');

test('parseZoneOptions reads every zone with its state', () => {
    const zones = parseZoneOptions(html);
    assert.equal(zones.length, 60);
    assert.deepEqual(zones[0], {
        code: 'JHR01',
        stateName: 'Johor',
        description: 'Pulau Aur dan Pulau Pemanggil',
    });
    assert.deepEqual(
        zones.find(zone => zone.code === 'WLY01'),
        {code: 'WLY01', stateName: 'Wilayah Persekutuan', description: 'Kuala Lumpur, Putrajaya'}
    );
});

test('parseZoneOptions fails loudly when the dropdown is gone', () => {
    assert.throws(() => parseZoneOptions('<html></html>'), /no #inputzone/);
});

test('splitDescription keeps parenthesised lists together and tidies spaces', () => {
    assert.deepEqual(
        splitDescription('Daerah Rompin, (Mukim Rompin, Mukim Endau, Mukim Pontian)'),
        ['Daerah Rompin', '(Mukim Rompin, Mukim Endau, Mukim Pontian)']
    );
    assert.deepEqual(splitDescription('Gunung Kinabalu Ketinggian 4,101 m, Ranau'), [
        'Gunung Kinabalu Ketinggian 4,101 m',
        'Ranau',
    ]);
    assert.deepEqual(splitDescription('Kuala Kangsar, Sg. Siput , Ipoh'), [
        'Kuala Kangsar',
        'Sg. Siput',
        'Ipoh',
    ]);
});

test('zonesOfYear replaces every zone of a state that changes that year', () => {
    const zone = (code: string, stateName: string) => ({code, stateName, description: code});
    const others = [zone('SBH01', 'Sabah'), zone('SWK01', 'Sarawak')];
    const three = ['SGR01', 'SGR02', 'SGR03'].map(code => zone(code, 'Selangor (3)'));
    const four = ['SGR01', 'SGR02', 'SGR03', 'SGR04'].map(code => zone(code, 'Selangor (4)'));
    const withOthers = (selangor: typeof three) => [others[0], ...selangor, others[1]];

    assert.deepEqual(zonesOfYear(withOthers(three), four), withOthers(four));
    assert.deepEqual(zonesOfYear(withOthers(four), three), withOthers(three));
    assert.deepEqual(zonesOfYear(withOthers(three)), withOthers(three));
});
