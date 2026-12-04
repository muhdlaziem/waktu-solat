// SPDX-License-Identifier: GPL-2.0-or-later

// Copies the latest year's zone list and polygons from site/v1/ into the extension, where
// they are bundled as the fallback for when neither the cache nor the network has them.

import {copyFile} from 'node:fs/promises';

import type {Meta} from '../extension/src/shared/schema.ts';
import {BUNDLED_DATA_DIR, readJson, SITE_V1_DIR} from './files.ts';

const meta = await readJson<Meta>(`${SITE_V1_DIR}/meta.json`);
const year = Math.max(...meta.years);
for (const file of ['zones.json', 'zones.geojson'])
    await copyFile(`${SITE_V1_DIR}/${year}/${file}`, `${BUNDLED_DATA_DIR}/${file}`);
console.log(`Bundled ${year} zones.json and zones.geojson.`);
