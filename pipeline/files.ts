// SPDX-License-Identifier: GPL-2.0-or-later

import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

function repoPath(relative: string): string {
    return fileURLToPath(new URL(`../${relative}`, import.meta.url));
}

export const SITE_V1_DIR = repoPath('site/v1');
export const CACHE_DIR = repoPath('.cache');
export const ZONES_DATA_DIR = repoPath('pipeline/zones');
export const CORRECTIONS_FILE = repoPath('pipeline/corrections.json');
export const BUNDLED_DATA_DIR = repoPath('extension/static/data');
export const LIVE_ZONE_LIST_FILE = `${CACHE_DIR}/esolat-zones.json`;

export async function writeJson(path: string, data: unknown, pretty = false): Promise<void> {
    await mkdir(dirname(path), {recursive: true});
    await writeFile(path, pretty ? `${JSON.stringify(data, null, 2)}\n` : JSON.stringify(data));
}

export async function readJson<T>(path: string): Promise<T> {
    return JSON.parse(await readFile(path, 'utf8')) as T;
}

export function currentMytYear(now = new Date()): number {
    const format = new Intl.DateTimeFormat('en', {timeZone: 'Asia/Kuala_Lumpur', year: 'numeric'});
    return Number(format.format(now));
}

/**
 * This year and, from October, when JAKIM starts to publish it, next year. Before that e-solat can
 * hold half of it: in January 2027 it answered HTTP 500 for Terengganu's 2028.
 */
export function yearsToFetch(now = new Date()): number[] {
    const format = new Intl.DateTimeFormat('en', {timeZone: 'Asia/Kuala_Lumpur', month: 'numeric'});
    const year = currentMytYear(now);
    return Number(format.format(now)) >= 10 ? [year, year + 1] : [year];
}
