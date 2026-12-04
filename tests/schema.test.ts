// SPDX-License-Identifier: GPL-2.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';

import {isZoneCode} from '../extension/src/shared/schema.ts';

test('isZoneCode accepts JAKIM codes only', () => {
    for (const code of ['WLY01', 'SGR03', 'SWK09']) assert.equal(isZoneCode(code), true, code);
    for (const code of ['', 'wly01', 'WLY1', 'WLY001', 'WLY01 ', 'a/../../../.config/x', '..'])
        assert.equal(isZoneCode(code), false, code);
});
