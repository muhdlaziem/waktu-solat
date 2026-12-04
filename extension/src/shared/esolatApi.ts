// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

/** e-solat's prayer time API, as both the pipeline and the extension's direct client call it. */
export const ESOLAT_API_URL = 'https://www.e-solat.gov.my/index.php';

/** Query parameters. `duration` takes a date range by POST; `month` is the current month. */
export function takwimQuery(period: 'duration' | 'month', zone: string): Record<string, string> {
    return {r: 'esolatApi/TakwimSolat', period, zone};
}

/** POST form fields covering all of `year` in one `duration` request. */
export function yearRange(year: number): Record<string, string> {
    return {datestart: `${year}-01-01`, dateend: `${year}-12-31`};
}
