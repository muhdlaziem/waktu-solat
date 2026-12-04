// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import type Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';

import {buildZoneYear, normalizeDays} from '../shared/normalize.ts';
import type {RawEsolatResponse, ZoneYear} from '../shared/schema.ts';
import {sendJson} from './http.ts';

const API_URL = 'https://www.e-solat.gov.my/index.php';

function apiUrl(period: 'duration' | 'month', zone: string): string {
    return `${API_URL}?${Soup.form_encode_hash({r: 'esolatApi/TakwimSolat', period, zone})}`;
}

/**
 * Fetches a full year straight from e-solat: one request for the times, one for the qibla
 * bearing, which only the month view returns. Null when e-solat has no data for the year.
 */
export async function fetchEsolatYear(
    session: Soup.Session,
    zone: string,
    year: number,
    cancellable: Gio.Cancellable
): Promise<ZoneYear | null> {
    const range = Soup.form_encode_hash({datestart: `${year}-01-01`, dateend: `${year}-12-31`});
    const yearMessage = Soup.Message.new_from_encoded_form('POST', apiUrl('duration', zone), range);
    const days = normalizeDays(
        await sendJson<RawEsolatResponse>(session, yearMessage, cancellable)
    );
    if (!days) return null;

    const monthMessage = Soup.Message.new('GET', apiUrl('month', zone));
    const month = await sendJson<RawEsolatResponse>(session, monthMessage, cancellable);
    return buildZoneYear(zone, year, days, month.bearing);
}
