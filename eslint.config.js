// SPDX-License-Identifier: GPL-2.0-or-later

import {defineConfig} from 'eslint/config';
import gnome from 'eslint-config-gnome';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default defineConfig([
    {ignores: ['dist/', 'site/', '.cache/']},
    gnome.configs.recommended,
    tseslint.configs.recommended,
    prettier,
    {
        // e-solat is fetched one request at a time on purpose, to stay polite.
        files: ['pipeline/**/*.ts'],
        rules: {'no-await-in-loop': 'off'},
    },
]);
