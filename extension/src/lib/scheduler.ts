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
import type {ZoneData} from '../common/zones.ts';
import {areaChanged, zoneArea} from '../shared/area.ts';
import {menuDay, nextPrayer, prayersOfDay} from '../shared/prayer.ts';
import type {MytNow, PanelFormat} from '../shared/prayer.ts';
import {retryDelayMinutes} from '../shared/retry.ts';
import {PRAYERS} from '../shared/schema.ts';
import type {Prayer, PrayerDay, ZoneInfo, ZoneYear} from '../shared/schema.ts';
import type {Indicator} from './indicator.ts';
import {noTimesThisYear, zoneLabel} from './labels.ts';
import type {ZoneDetector} from './location.ts';
import type {Notifier} from './notifier.ts';

const PREFETCH_NEXT_YEAR_FROM_DAY = 15;

/**
 * Keeps the indicator and notifications current. Loads the zone's prayer times on start, zone
 * change, day change and resume from suspend, and re-renders at every minute boundary.
 */
export class Scheduler {
    _settings: Gio.Settings;
    /** GNOME's interface settings, for `clock-format` (Settings → Date & Time). */
    _desktopSettings: Gio.Settings;
    _locationSettings: Gio.Settings;
    _source: DataSource;
    _zoneData: ZoneData;
    _indicator: Indicator;
    _notifier: Notifier;
    _detector: ZoneDetector;
    _timerId = 0;
    _retryId = 0;
    _retryCount = 0;
    /** Cancels the refresh in flight, if any; a new refresh replaces it. */
    _cancellable: Gio.Cancellable | null = null;
    _date = '';
    /** The zone's times for this year, and from 15 December for next year if it covers the same area. */
    _zoneYears: ZoneYear[] = [];
    /** The zone's entry in this year's zone list, for its district names. */
    _zoneInfo: ZoneInfo | null = null;
    _status: string | null = null;

    constructor(
        settings: Gio.Settings,
        source: DataSource,
        zoneData: ZoneData,
        indicator: Indicator,
        notifier: Notifier,
        detector: ZoneDetector
    ) {
        this._settings = settings;
        this._source = source;
        this._zoneData = zoneData;
        this._indicator = indicator;
        this._notifier = notifier;
        this._detector = detector;

        const render = () => this._renderNow();
        const refresh = () => this._refresh();
        this._settings.connectObject(
            'changed::zone',
            refresh,
            'changed::data-base-url',
            refresh,
            'changed::auto-detect',
            refresh,
            'changed::show-imsak',
            render,
            'changed::show-dhuha',
            render,
            'changed::panel-format',
            render,
            this
        );
        this._desktopSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._desktopSettings.connectObject('changed::clock-format', render, this);
        // A notice held back while following the location is due once it stops.
        this._locationSettings = new Gio.Settings({schema_id: 'org.gnome.system.location'});
        this._locationSettings.connectObject('changed::enabled', refresh, this);
        LoginManager.getLoginManager().connectObject(
            'prepare-for-sleep',
            (_manager: unknown, aboutToSuspend: boolean) => {
                if (aboutToSuspend) this._notifier.stopSound();
                else this._onResume();
            },
            this
        );
        this._tick();
    }

    destroy(): void {
        if (this._timerId) GLib.Source.remove(this._timerId);
        if (this._retryId) GLib.Source.remove(this._retryId);
        this._settings.disconnectObject(this);
        this._desktopSettings.disconnectObject(this);
        this._locationSettings.disconnectObject(this);
        LoginManager.getLoginManager().disconnectObject(this);
        this._cancellable?.cancel();
    }

    /** Shows everything on `indicator`, which replaces the previous one (moved in the top bar). */
    setIndicator(indicator: Indicator): void {
        this._indicator = indicator;
        this._renderNow();
    }

    _tick(): void {
        const now = malaysiaNow();
        const myt = toMytNow(now);
        if (myt.date !== this._date) {
            const newYear = this._date !== '' && !this._date.startsWith(String(now.get_year()));
            this._date = myt.date;
            if (newYear) this._detector.recheck();
            this._refresh();
        }

        this._render(myt);
        const today = this._days().find(day => day.date === myt.date);
        if (today) this._notifier.notifyDue(this._zoneLabel(), today, myt, this._shownPrayers());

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
            this._zoneInfo = null;
            this._status = null;
            this._render(toMytNow(now));
        }

        let current, next, retired;
        try {
            current = await this._source.getZoneYear(zone, year, cancellable);
            next = prefetch
                ? await this._source.getPublishedZoneYear(zone, year + 1, cancellable)
                : null;
            retired = !current && (await this._source.isRetired(zone, year, cancellable));
        } catch (error) {
            if (isCancelled(error)) return;
            throw error;
        }

        if (current) {
            this._zoneYears = [current];
            this._status = null;
            this._retryCount = 0;
        } else {
            this._explainMissing(zone, year, retired);
        }
        this._renderNow();

        // After the times: fetching the zone lists must not hold them back.
        const [zoneInfo, nextInfo] = await Promise.all([
            this._findZone(zone, year, cancellable),
            next ? this._findZone(zone, year + 1, cancellable) : null,
        ]);
        if (cancellable.is_cancelled()) return;
        this._zoneInfo = zoneInfo;
        if (zoneInfo) this._checkArea(year, zoneInfo);
        // Next year the code may cover other districts, as Selangor's do in 2027, so its times
        // show early only when both years' lists confirm the area.
        const sameArea =
            zoneInfo && nextInfo && !areaChanged(zoneArea(year, zoneInfo), year + 1, nextInfo);
        if (current && next && sameArea) this._zoneYears = [current, next];
        this._renderNow();
    }

    /**
     * Tells a user who picks their zone by hand, once, when its code starts to cover other
     * districts. When following the location, detection sets the right zone instead.
     */
    _checkArea(year: number, info: ZoneInfo): void {
        const seen = this._settings.get_string('zone-area');
        if (areaChanged(seen, year, info)) {
            if (this._detector.isFollowing()) {
                this._detector.recheck();
                return;
            }
            this._notifier.notifyAreaChanged(info);
        }
        const area = zoneArea(year, info);
        if (area !== seen) this._settings.set_string('zone-area', area);
    }

    /** The zone's entry in the year's zone list; null when the list cannot be loaded. */
    async _findZone(
        zone: string,
        year: number,
        cancellable: Gio.Cancellable
    ): Promise<ZoneInfo | null> {
        try {
            const zones = await this._zoneData.getZoneList(year, cancellable);
            return zones.find(info => info.code === zone) ?? null;
        } catch {
            return null;
        }
    }

    /** A zone missing from this year's zone list gets no retries; anything else is retried. */
    _explainMissing(zone: string, year: number, retired: boolean): void {
        if (retired) {
            this._status = noTimesThisYear(zone, year);
            if (this._detector.isFollowing()) this._detector.recheck();
            else this._notifier.notifyZoneRetired(zone, year);
            return;
        }

        this._status = _('Could not load prayer times; retrying');
        const delay = retryDelayMinutes(this._retryCount);
        this._retryCount++;
        if (this._retryId) GLib.Source.remove(this._retryId);
        this._retryId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, delay * 60, () => {
            this._retryId = 0;
            this._refresh();
            return GLib.SOURCE_REMOVE;
        });
    }

    _renderNow(): void {
        this._render(toMytNow(malaysiaNow()));
    }

    _render(myt: MytNow): void {
        const days = this._days();
        const shown = this._shownPrayers();
        const next = nextPrayer(days, myt, shown);
        const listed = menuDay(days, myt, next);
        this._indicator.update({
            zone: this._zoneLabel(),
            date: myt.date,
            listed,
            prayers: listed ? prayersOfDay(listed.day, shown) : [],
            next,
            bearing: this._zoneYears[0]?.bearing ?? null,
            status: this._status,
            format: this._settings.get_string('panel-format') as PanelFormat,
        });
    }

    _zone(): string {
        return this._settings.get_string('zone');
    }

    _zoneLabel(): string {
        return zoneLabel(this._zone(), this._zoneInfo);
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
