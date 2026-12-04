// SPDX-License-Identifier: GPL-2.0-or-later

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import {parseZoneOptions, splitDescription} from '../pipeline/esolat.ts';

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
    assert.deepEqual(splitDescription('Kuala Kangsar, Sg. Siput , Ipoh'), [
        'Kuala Kangsar',
        'Sg. Siput',
        'Ipoh',
    ]);
});
