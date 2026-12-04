// SPDX-License-Identifier: GPL-2.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';

import {
    buildZoneYear,
    checkDayOrder,
    coversYear,
    decodeEntities,
    EsolatError,
    normalizeDays,
    toHourMinute,
    toIsoDate,
} from '../extension/src/shared/normalize.ts';
import type {PrayerDay, RawEsolatResponse} from '../extension/src/shared/schema.ts';
import {readFixture} from './helpers.ts';

test('toIsoDate maps every Malay month abbreviation', () => {
    const months = [
        'Jan',
        'Feb',
        'Mac',
        'Apr',
        'Mei',
        'Jun',
        'Jul',
        'Ogos',
        'Sep',
        'Okt',
        'Nov',
        'Dis',
    ];
    months.forEach((month, i) => {
        assert.equal(toIsoDate(`07-${month}-2026`), `2026-${String(i + 1).padStart(2, '0')}-07`);
    });
});

test('toIsoDate rejects English and malformed dates', () => {
    assert.throws(() => toIsoDate('07-Aug-2026'), EsolatError);
    assert.throws(() => toIsoDate('2026-08-07'), EsolatError);
});

test('toHourMinute drops seconds', () => {
    assert.equal(toHourMinute('05:43:00'), '05:43');
    assert.equal(toHourMinute('20:17'), '20:17');
    assert.throws(() => toHourMinute('5:43'), EsolatError);
});

test('decodeEntities decodes the bearing', () => {
    assert.equal(decodeEntities('292&#176; 31&#8242; 16&#8243;'), '292° 31′ 16″');
    assert.equal(decodeEntities('A &amp; B &#xB0;'), 'A & B °');
    assert.equal(decodeEntities('&unknown;'), '&unknown;');
});

test('normalizeDays converts a real month response', () => {
    const raw = readFixture<RawEsolatResponse>('esolat-month-WLY01.json');
    const days = normalizeDays(raw);
    assert.deepEqual(days?.[0], {
        date: '2026-12-01',
        hijri: '1448-06-21',
        imsak: '05:42',
        fajr: '05:52',
        syuruk: '07:03',
        dhuha: '07:28',
        dhuhr: '13:05',
        asr: '16:27',
        maghrib: '19:02',
        isha: '20:16',
    });
});

test('normalizeDays accepts a full real year', () => {
    const days = normalizeDays(readFixture<RawEsolatResponse>('esolat-duration-WLY01-2026.json'));
    assert.equal(days?.length, 365);
    assert.equal(days?.[0].date, '2026-01-01');
    assert.equal(days?.[364].date, '2026-12-31');
});

test('coversYear needs 1 January to 31 December', () => {
    const days = normalizeDays(readFixture<RawEsolatResponse>('esolat-duration-WLY01-2026.json'));
    assert.ok(days);
    assert.equal(coversYear(days, 2026), true);
    assert.equal(coversYear(days, 2027), false);
    assert.equal(coversYear(days.slice(0, 181), 2026), false);
    assert.equal(coversYear(days.slice(1), 2026), false);
    assert.equal(coversYear([], 2026), false);
});

test('normalizeDays returns null for NO_RECORD', () => {
    const raw = readFixture<RawEsolatResponse>('esolat-duration-SGR01-2027-norecord.json');
    assert.equal(normalizeDays(raw), null);
});

test('normalizeDays rejects other statuses', () => {
    assert.throws(
        () => normalizeDays({prayerTime: [], status: 'ERROR', zone: 'WLY01'}),
        EsolatError
    );
});

test('checkDayOrder rejects times out of order', () => {
    const day: PrayerDay = {
        date: '2026-12-03',
        hijri: '1448-06-23',
        imsak: '05:43',
        fajr: '05:53',
        syuruk: '07:04',
        dhuha: '07:29',
        dhuhr: '16:28',
        asr: '13:06',
        maghrib: '19:03',
        isha: '20:17',
    };
    assert.throws(() => checkDayOrder(day), /dhuhr 16:28 is not before asr 13:06/);
});

test('checkDayOrder lets imsak equal fajr but not follow it', () => {
    const day: PrayerDay = {
        date: '2026-01-01',
        hijri: '1447-07-12',
        imsak: '06:16',
        fajr: '06:16',
        syuruk: '07:30',
        dhuha: '07:50',
        dhuhr: '13:25',
        asr: '16:45',
        maghrib: '19:16',
        isha: '20:31',
    };
    assert.doesNotThrow(() => checkDayOrder(day));
    assert.throws(() => checkDayOrder({...day, imsak: '16:54'}), /imsak 16:54 is not before/);
    assert.throws(() => checkDayOrder({...day, syuruk: '06:16'}), /fajr 06:16 is not before/);
});

test('buildZoneYear decodes the bearing, null when missing, and checks the dates', () => {
    const month = readFixture<RawEsolatResponse>('esolat-month-WLY01.json');
    const days = normalizeDays(month) ?? [];
    const zoneYear = buildZoneYear('WLY01', 2026, days, month.bearing);
    assert.equal(zoneYear.bearing, '292° 31′ 16″');
    assert.equal(zoneYear.tz, 'Asia/Kuala_Lumpur');
    assert.equal(buildZoneYear('KDH06', 2026, days, undefined).bearing, null);
    assert.throws(() => buildZoneYear('WLY01', 2027, days, undefined), /outside 2027/);
    assert.throws(
        () => buildZoneYear('WLY01', 2026, [days[1], days[0]], undefined),
        /out of order/
    );
});
