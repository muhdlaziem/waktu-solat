// SPDX-License-Identifier: GPL-2.0-or-later

// Copies every published year's zone list and polygons from site/v1/ into the extension, where
// they are bundled as the fallback for when neither the cache nor the network has them.

import {copyFile, mkdir, rm} from 'node:fs/promises';

import type {Meta} from '../extension/src/shared/schema.ts';
import {BUNDLED_DATA_DIR, readJson, SITE_V1_DIR} from './files.ts';

const meta = await readJson<Meta>(`${SITE_V1_DIR}/meta.json`);
await rm(BUNDLED_DATA_DIR, {recursive: true, force: true});
for (const year of meta.years) {
    await mkdir(`${BUNDLED_DATA_DIR}/${year}`, {recursive: true});
    for (const file of ['zones.json', 'zones.geojson'])
        await copyFile(`${SITE_V1_DIR}/${year}/${file}`, `${BUNDLED_DATA_DIR}/${year}/${file}`);
}
console.log(`Bundled zones.json and zones.geojson for ${meta.years.join(', ')}.`);
