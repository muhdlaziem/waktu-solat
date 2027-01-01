// SPDX-License-Identifier: GPL-2.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';

import {yearsToFetch} from '../pipeline/files.ts';

test('yearsToFetch adds next year from 1 October, Malaysia time', () => {
    assert.deepEqual(yearsToFetch(new Date('2026-12-31T16:00:00Z')), [2027]);
    assert.deepEqual(yearsToFetch(new Date('2027-09-30T15:59:59Z')), [2027]);
    assert.deepEqual(yearsToFetch(new Date('2027-09-30T16:00:00Z')), [2027, 2028]);
    assert.deepEqual(yearsToFetch(new Date('2027-12-31T15:59:59Z')), [2027, 2028]);
});
