// SPDX-License-Identifier: GPL-2.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';

import {retryDelayMinutes} from '../extension/src/shared/retry.ts';

test('retryDelayMinutes backs off to an hour and stays there', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 10].map(retryDelayMinutes), [1, 5, 15, 60, 60, 60]);
});
