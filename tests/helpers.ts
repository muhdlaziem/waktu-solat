// SPDX-License-Identifier: GPL-2.0-or-later

import {readFileSync} from 'node:fs';

export function readFixture<T>(name: string): T {
    return JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')) as T;
}
