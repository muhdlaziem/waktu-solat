// SPDX-License-Identifier: GPL-2.0-or-later

import {ESOLAT_API_URL, takwimQuery, yearRange} from '../extension/src/shared/esolatApi.ts';
import {decodeEntities} from '../extension/src/shared/normalize.ts';
import type {RawEsolatResponse} from '../extension/src/shared/schema.ts';

const BASE_URL = 'https://www.e-solat.gov.my/';
const USER_AGENT = 'waktu-solat-pipeline (+https://github.com/muhdlaziem/waktu-solat)';
const TIMEOUT_MS = 30_000;
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 2_000;
const REQUEST_INTERVAL_MS = 1_500;

let lastRequestAt = 0;

export interface EsolatZone {
    code: string;
    stateName: string;
    description: string;
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/** Spaces out every request, retries included, so the pipeline never hammers e-solat. */
async function waitTurn(): Promise<void> {
    await sleep(Math.max(0, lastRequestAt + REQUEST_INTERVAL_MS - Date.now()));
    lastRequestAt = Date.now();
}

async function requestText(url: string, init: RequestInit = {}): Promise<string> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        await waitTurn();
        try {
            const response = await fetch(url, {
                ...init,
                headers: {'User-Agent': USER_AGENT},
                signal: AbortSignal.timeout(TIMEOUT_MS),
            });
            const body = await response.text();
            if (response.ok) return body;
            lastError = new Error(`HTTP ${response.status} from ${url}: ${body.slice(0, 200)}`);
        } catch (error) {
            lastError = error;
        }
        if (attempt < ATTEMPTS) await sleep(RETRY_DELAY_MS * 2 ** (attempt - 1));
    }
    throw lastError;
}

async function requestJson(url: string, init: RequestInit = {}): Promise<RawEsolatResponse> {
    const body = await requestText(url, init);
    try {
        return JSON.parse(body) as RawEsolatResponse;
    } catch {
        throw new Error(`Expected JSON from ${url}, got: ${body.slice(0, 200)}`);
    }
}

/** Splits "A, B (C, D), E 4,101 m" on the commas outside parentheses and numbers. */
export function splitDescription(description: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let current = '';
    for (let i = 0; i < description.length; i++) {
        const char = description[i];
        const inNumber = /^\d,\d$/.test(description.slice(i - 1, i + 2));
        if (char === '(') depth++;
        else if (char === ')') depth--;
        if (char === ',' && depth === 0 && !inNumber) {
            parts.push(current);
            current = '';
        } else {
            current += char;
        }
    }
    parts.push(current);
    return parts.map(part => part.replace(/\s+/g, ' ').trim()).filter(part => part !== '');
}

/** Reads the zone dropdown (`<select id="inputzone">`) of e-solat's home page. */
export function parseZoneOptions(html: string): EsolatZone[] {
    const select = /<select[^>]*id="inputzone"[^>]*>([\s\S]*?)<\/select>/.exec(html);
    if (!select) throw new Error('e-solat home page has no #inputzone dropdown');

    const zones: EsolatZone[] = [];
    for (const group of select[1].matchAll(/<optgroup label="([^"]*)">([\s\S]*?)<\/optgroup>/g)) {
        const stateName = decodeEntities(group[1]).trim();
        for (const option of group[2].matchAll(
            /<option value=['"]([A-Z]{3}\d{2})['"][^>]*>([^<]*)/g
        )) {
            const code = option[1];
            const text = decodeEntities(option[2]).replace(/\s+/g, ' ').trim();
            const description = text.startsWith(`${code} - `) ? text.slice(code.length + 3) : text;
            zones.push({code, stateName, description});
        }
    }
    if (zones.length === 0) throw new Error('e-solat #inputzone dropdown lists no zones');
    return zones;
}

/**
 * A year's zones, by code: the listed ones, but only the `changed` ones for a state that has any.
 * e-solat's dropdown has no year and can lag behind the times it already serves for the next one.
 */
export function zonesOfYear(listed: EsolatZone[], changed: EsolatZone[] = []): EsolatZone[] {
    const stateOf = (zone: EsolatZone) => zone.code.slice(0, 3);
    const states = new Set(changed.map(stateOf));
    return [...listed.filter(zone => !states.has(stateOf(zone))), ...changed].sort((a, b) =>
        a.code.localeCompare(b.code)
    );
}

export async function fetchZoneList(): Promise<EsolatZone[]> {
    return parseZoneOptions(await requestText(BASE_URL));
}

function takwimUrl(period: 'duration' | 'month', zone: string): string {
    return `${ESOLAT_API_URL}?${new URLSearchParams(takwimQuery(period, zone))}`;
}

export function fetchYear(zone: string, year: number): Promise<RawEsolatResponse> {
    const body = new URLSearchParams(yearRange(year));
    return requestJson(takwimUrl('duration', zone), {method: 'POST', body});
}

/** The month endpoint is the only one that returns the qibla bearing. */
export function fetchMonth(zone: string): Promise<RawEsolatResponse> {
    return requestJson(takwimUrl('month', zone));
}
