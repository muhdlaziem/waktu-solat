// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as LoginManager from 'resource:///org/gnome/shell/misc/loginManager.js';

import {isCancelled} from '../common/cache.ts';
import {malaysiaNow, toMytNow} from '../common/clock.ts';
import type {DataSource} from '../common/source.ts';
import {nextPrayer, prayersOfDay} from '../shared/prayer.ts';
import type {MytNow, PanelFormat} from '../shared/prayer.ts';
import {PRAYERS} from '../shared/schema.ts';
import type {Prayer, PrayerDay, ZoneInfo, ZoneYear} from '../shared/schema.ts';
import type {Indicator} from './indicator.ts';
import {noTimesThisYear} from './labels.ts';
import type {ZoneDetector} from './location.ts';
import type {Notifier} from './notifier.ts';

const RETRY_DELAYS_MINUTES = [1, 5, 15, 60];
const PREFETCH_NEXT_YEAR_FROM_DAY = 15;

/**
 * Keeps the indicator and notifications current. Loads the zone's prayer times on start, zone
 * change, day change and resume from suspend, and re-renders at every minute boundary.
 */
export class Scheduler {
    _settings: Gio.Settings;
    _source: DataSource;
    _indicator: Indicator;
    _notifier: Notifier;
    _detector: ZoneDetector;
    _timerId = 0;
    _retryId = 0;
    _retryCount = 0;
    /** Cancels the refresh in flight, if any; a new refresh replaces it. */
    _cancellable: Gio.Cancellable | null = null;
    _date = '';
    /** The zone's times for this year, and for next year from 15 December. */
    _zoneYears: ZoneYear[] = [];
    _status: string | null = null;

    constructor(
        settings: Gio.Settings,
        source: DataSource,
        indicator: Indicator,
        notifier: Notifier,
        detector: ZoneDetector
    ) {
        this._settings = settings;
        this._source = source;
        this._indicator = indicator;
        this._notifier = notifier;
        this._detector = detector;

        const render = () => this._render(toMytNow(malaysiaNow()));
        this._settings.connectObject(
            'changed::zone',
            () => this._refresh(),
            'changed::data-base-url',
            () => this._refresh(),
            'changed::show-imsak',
            render,
            'changed::show-dhuha',
            render,
            'changed::panel-format',
            render,
            this
        );
        LoginManager.getLoginManager().connectObject(
            'prepare-for-sleep',
            (_manager: unknown, aboutToSuspend: boolean) => {
                if (!aboutToSuspend) this._onResume();
            },
            this
        );
        this._tick();
    }

    destroy(): void {
        if (this._timerId) GLib.Source.remove(this._timerId);
        if (this._retryId) GLib.Source.remove(this._retryId);
        this._settings.disconnectObject(this);
        LoginManager.getLoginManager().disconnectObject(this);
        this._cancellable?.cancel();
    }

    _tick(): void {
        const now = malaysiaNow();
        const myt = toMytNow(now);
        if (myt.date !== this._date) {
            const newYear = this._date !== '' && !this._date.startsWith(String(now.get_year()));
            this._date = myt.date;
            if (newYear && this._settings.get_boolean('auto-detect')) this._detector.detect();
            this._refresh();
        }

        this._render(myt);
        const today = this._days().find(day => day.date === myt.date);
        if (today) this._notifier.notifyDue(this._zone(), today, myt, this._shownPrayers());

        const msToNextMinute = Math.ceil((60 - now.get_seconds()) * 1000);
        if (this._timerId) GLib.Source.remove(this._timerId);
        this._timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, msToNextMinute, () => {
            this._timerId = 0;
            this._tick();
            return GLib.SOURCE_REMOVE;
        });
    }

    _onResume(): void {
        const dayChanged = toMytNow(malaysiaNow()).date !== this._date;
        this._tick();
        if (!dayChanged) this._refresh();
    }

    async _refresh(): Promise<void> {
        if (this._retryId) GLib.Source.remove(this._retryId);
        this._retryId = 0;
        this._cancellable?.cancel();
        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;

        const zone = this._zone();
        const now = malaysiaNow();
        const year = now.get_year();
        const prefetch =
            now.get_month() === 12 && now.get_day_of_month() >= PREFETCH_NEXT_YEAR_FROM_DAY;
        if (this._zoneYears[0]?.zone !== zone) {
            this._zoneYears = [];
            this._status = null;
            this._render(toMytNow(now));
        }

        let current, next, zones;
        try {
            current = await this._source.getZoneYear(zone, year, cancellable);
            next = prefetch ? await this._source.getZoneYear(zone, year + 1, cancellable) : null;
            zones = current
                ? null
                : await this._source.getYearFile<ZoneInfo[]>(year, 'zones.json', cancellable);
        } catch (error) {
            if (isCancelled(error)) return;
            throw error;
        }

        if (current) {
            this._zoneYears = next ? [current, next] : [current];
            this._status = null;
            this._retryCount = 0;
        } else {
            this._explainMissing(zone, year, zones);
        }
        this._render(toMytNow(malaysiaNow()));
    }

    /** A zone missing from this year's zone list gets no retries; anything else is retried. */
    _explainMissing(zone: string, year: number, zones: ZoneInfo[] | null): void {
        if (zones && !zones.some(info => info.code === zone)) {
            this._status = noTimesThisYear(zone, year);
            if (this._settings.get_boolean('auto-detect')) this._detector.detectIfDue();
            else this._notifier.notifyZoneRetired(zone, year);
            return;
        }

        this._status = _('Could not load prayer times; retrying');
        const delay =
            RETRY_DELAYS_MINUTES[Math.min(this._retryCount, RETRY_DELAYS_MINUTES.length - 1)];
        this._retryCount++;
        if (this._retryId) GLib.Source.remove(this._retryId);
        this._retryId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, delay * 60, () => {
            this._retryId = 0;
            this._refresh();
            return GLib.SOURCE_REMOVE;
        });
    }

    _render(myt: MytNow): void {
        const days = this._days();
        const shown = this._shownPrayers();
        const today = days.find(day => day.date === myt.date) ?? null;
        this._indicator.update({
            zone: this._zone(),
            today,
            prayers: today ? prayersOfDay(today, shown) : [],
            next: nextPrayer(days, myt, shown),
            bearing: this._zoneYears[0]?.bearing ?? null,
            status: this._status,
            format: this._settings.get_string('panel-format') as PanelFormat,
        });
    }

    _zone(): string {
        return this._settings.get_string('zone');
    }

    _days(): PrayerDay[] {
        return this._zoneYears.flatMap(file => file.days);
    }

    _shownPrayers(): Prayer[] {
        return PRAYERS.filter(
            prayer =>
                (prayer !== 'imsak' || this._settings.get_boolean('show-imsak')) &&
                (prayer !== 'dhuha' || this._settings.get_boolean('show-dhuha'))
        );
    }
}
