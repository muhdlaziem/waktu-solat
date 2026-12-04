// SPDX-License-Identifier: GPL-2.0-or-later

// tsc drops blank lines; this puts them back between declarations in dist/ so the compiled
// JavaScript reads like the sources. Run with --fix after tsc, before prettier.
export default [
    {
        files: ['dist/**/*.js'],
        linterOptions: {reportUnusedDisableDirectives: 'off'},
        rules: {
            'lines-between-class-members': [
                'error',
                {
                    enforce: [
                        {blankLine: 'always', prev: '*', next: 'method'},
                        {blankLine: 'always', prev: 'method', next: '*'},
                    ],
                },
            ],
            'padding-line-between-statements': [
                'error',
                {blankLine: 'always', prev: 'import', next: '*'},
                {blankLine: 'any', prev: 'import', next: 'import'},
                {blankLine: 'always', prev: '*', next: ['class', 'function', 'export']},
                {blankLine: 'always', prev: ['class', 'function', 'export'], next: '*'},
            ],
        },
    },
];
