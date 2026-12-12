// SPDX-License-Identifier: GPL-2.0-or-later

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import {normalizeDays} from '../extension/src/shared/normalize.ts';
import {
    addDays,
    dueNotifications,
    hasSound,
    isDetectPending,
    isFriday,
    isRamadan,
    menuDay,
    minutesOf,
    nextPrayer,
    prayersOfDay,
    SOUND_PRAYERS,
    soundFileKey,
} from '../extension/src/shared/prayer.ts';
import {PRAYERS} from '../extension/src/shared/schema.ts';
import type {PrayerDay, RawEsolatResponse} from '../extension/src/shared/schema.ts';
import {readFixture} from './helpers.ts';

const days2026 =
    normalizeDays(readFixture<RawEsolatResponse>('esolat-duration-WLY01-2026.json')) ?? [];
const firstDay2027: PrayerDay = {
    date: '2027-01-01',
    hijri: '1448-07-23',
    imsak: '06:00',
    fajr: '06:10',
    syuruk: '07:20',
    dhuha: '07:45',
    dhuhr: '13:20',
    asr: '16:44',
    maghrib: '19:17',
    isha: '20:32',
};
const withoutImsakDhuha = PRAYERS.filter(prayer => prayer !== 'imsak' && prayer !== 'dhuha');

test('minutesOf and addDays', () => {
    assert.equal(minutesOf('00:00'), 0);
    assert.equal(minutesOf('20:17'), 20 * 60 + 17);
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2028-02-28', 1), '2028-02-29');
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('before imsak the next prayer is imsak', () => {
    const next = nextPrayer(days2026, {date: '2026-12-03', minutes: 5 * 60}, PRAYERS);
    assert.deepEqual(next, {prayer: 'imsak', date: '2026-12-03', time: '05:43', minutesUntil: 43});
});

test('between dhuhr and asr the next prayer is asr', () => {
    const next = nextPrayer(days2026, {date: '2026-12-03', minutes: 14 * 60}, PRAYERS);
    assert.equal(next?.prayer, 'asr');
    assert.equal(next?.minutesUntil, 16 * 60 + 28 - 14 * 60);
});

test('at the exact prayer minute the next prayer moves on', () => {
    const next = nextPrayer(days2026, {date: '2026-12-03', minutes: minutesOf('16:28')}, PRAYERS);
    assert.equal(next?.prayer, 'maghrib');
});

test("after isha the next prayer is tomorrow's first shown prayer", () => {
    const now = {date: '2026-12-03', minutes: 22 * 60};
    const next = nextPrayer(days2026, now, withoutImsakDhuha);
    assert.deepEqual(next, {
        prayer: 'fajr',
        date: '2026-12-04',
        time: '05:53',
        minutesUntil: 2 * 60 + 5 * 60 + 53,
    });
});

test('after isha on 31 December the next prayer comes from next year', () => {
    const now = {date: '2026-12-31', minutes: 23 * 60};
    const next = nextPrayer([...days2026, firstDay2027], now, withoutImsakDhuha);
    assert.equal(next?.date, '2027-01-01');
    assert.equal(next?.time, '06:10');
    assert.equal(next?.minutesUntil, 60 + 6 * 60 + 10);
});

test('returns null when the next day is missing', () => {
    assert.equal(nextPrayer(days2026, {date: '2026-12-31', minutes: 23 * 60}, PRAYERS), null);
    assert.equal(nextPrayer([], {date: '2026-12-03', minutes: 0}, PRAYERS), null);
});

test('dueNotifications gives the reminder and the notification at the time', () => {
    const [day] = days2026.filter(d => d.date === '2026-12-03');
    const asr = minutesOf(day.asr);
    assert.deepEqual(dueNotifications(day, asr - 10, ['asr', 'maghrib'], 10), [
        {prayer: 'asr', minutesBefore: 10},
    ]);
    assert.deepEqual(dueNotifications(day, asr, ['asr'], 10), [{prayer: 'asr', minutesBefore: 0}]);
    assert.deepEqual(dueNotifications(day, asr - 10, ['asr'], 0), []);
    assert.deepEqual(dueNotifications(day, asr, ['dhuhr', 'maghrib'], 0), []);
});

test('where imsak equals fajr (Perlis), only fajr is shown', () => {
    const perlisDay = {...firstDay2027, date: '2026-12-04', imsak: '06:10'};
    assert.deepEqual(prayersOfDay(perlisDay, ['imsak', 'fajr', 'dhuhr']), ['fajr', 'dhuhr']);
    assert.deepEqual(prayersOfDay(firstDay2027, ['imsak', 'fajr']), ['imsak', 'fajr']);

    const next = nextPrayer([perlisDay], {date: '2026-12-04', minutes: 5 * 60}, PRAYERS);
    assert.equal(next?.prayer, 'fajr');
});

test('imsak is shown during Ramadan, except where it equals fajr', () => {
    const ramadanDay = days2026.find(day => day.hijri === '1447-09-01');
    assert.ok(ramadanDay);
    assert.deepEqual(prayersOfDay(ramadanDay, ['fajr', 'dhuhr']), ['imsak', 'fajr', 'dhuhr']);
    const perlisRamadanDay = {...ramadanDay, imsak: ramadanDay.fajr};
    assert.deepEqual(prayersOfDay(perlisRamadanDay, ['fajr', 'dhuhr']), ['fajr', 'dhuhr']);

    assert.equal(isRamadan('1447-09-30'), true);
    assert.equal(isRamadan('1447-10-01'), false);
});

test('the five daily prayers play a sound, and Imsak only in Ramadan', () => {
    assert.deepEqual(
        PRAYERS.filter(prayer => hasSound(prayer, firstDay2027)),
        ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']
    );
    const ramadanDay = {...firstDay2027, hijri: '1448-09-01'};
    assert.equal(hasSound('imsak', ramadanDay), true);
    assert.equal(hasSound('syuruk', ramadanDay), false);
    assert.equal(hasSound('dhuha', ramadanDay), false);

    const perlisRamadanDay = {...ramadanDay, imsak: ramadanDay.fajr};
    const due = dueNotifications(perlisRamadanDay, minutesOf('06:10'), withoutImsakDhuha, 0);
    assert.deepEqual(
        due.filter(({prayer}) => hasSound(prayer, perlisRamadanDay)),
        [{prayer: 'fajr', minutesBefore: 0}]
    );
});

test('the schema has a sound file setting for each sound prayer, and no other', () => {
    const schemaUrl = new URL(
        '../extension/static/schemas/org.gnome.shell.extensions.waktu-solat.gschema.xml',
        import.meta.url
    );
    const schema = readFileSync(schemaUrl, 'utf8');
    const keys = [...schema.matchAll(/<key name="(notify-sound-file-[a-z]+)"/g)].map(m => m[1]);
    assert.deepEqual(keys, SOUND_PRAYERS.map(soundFileKey));
});

test('isFriday', () => {
    assert.equal(isFriday('2026-12-04'), true);
    assert.equal(isFriday('2026-12-05'), false);
    assert.equal(isFriday('2027-01-01'), true);
});

test('menuDay turns the Hijri date at Maghrib and the Gregorian date at midnight', () => {
    const at = (date: string, time: string) => {
        const now = {date, minutes: minutesOf(time)};
        return menuDay(days2026, now, nextPrayer(days2026, now, withoutImsakDhuha));
    };

    const afternoon = at('2026-12-03', '15:05');
    assert.equal(afternoon?.day.date, '2026-12-03');
    assert.equal(afternoon?.isTomorrow, false);
    assert.deepEqual(afternoon?.passed, ['imsak', 'fajr', 'syuruk', 'dhuha', 'dhuhr']);
    assert.equal(afternoon?.date, '2026-12-03');
    assert.equal(afternoon?.hijri, '1448-06-23');

    const evening = at('2026-12-03', '19:30');
    assert.equal(evening?.day.date, '2026-12-03');
    assert.equal(evening?.passed.includes('maghrib'), true);
    assert.equal(evening?.passed.includes('isha'), false);
    assert.equal(evening?.date, '2026-12-03');
    assert.equal(evening?.hijri, '1448-06-24');

    const night = at('2026-12-03', '21:00');
    assert.equal(night?.day.date, '2026-12-04');
    assert.equal(night?.isTomorrow, true);
    assert.deepEqual(night?.passed, []);
    assert.equal(night?.date, '2026-12-03');
    assert.equal(night?.hijri, '1448-06-24');

    const afterMidnight = at('2026-12-04', '00:30');
    assert.equal(afterMidnight?.day.date, '2026-12-04');
    assert.equal(afterMidnight?.isTomorrow, false);
    assert.equal(afterMidnight?.date, '2026-12-04');
    assert.equal(afterMidnight?.hijri, '1448-06-24');
});

test('menuDay keeps today and its Hijri date when tomorrow is not loaded', () => {
    const now = {date: '2026-12-31', minutes: minutesOf('23:00')};
    const listed = menuDay(days2026, now, nextPrayer(days2026, now, PRAYERS));
    assert.equal(listed?.day.date, '2026-12-31');
    assert.equal(listed?.isTomorrow, false);
    assert.equal(listed?.hijri, listed?.day.hijri);
    assert.equal(menuDay([], now, null), null);
});

test('isDetectPending until last-detected is as new as the request, success or failure', () => {
    assert.equal(isDetectPending(0, 0), false);
    assert.equal(isDetectPending(100, 0), true);
    assert.equal(isDetectPending(100, 99), true);
    assert.equal(isDetectPending(100, -99), true);
    assert.equal(isDetectPending(100, 100), false);
    assert.equal(isDetectPending(100, -101), false);
});
