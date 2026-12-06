// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import type Gio from 'gi://Gio';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {DataSource} from './common/source.ts';
import {ZoneData} from './common/zones.ts';
import {Indicator} from './lib/indicator.ts';
import {ZoneDetector} from './lib/location.ts';
import {Notifier} from './lib/notifier.ts';
import {Scheduler} from './lib/scheduler.ts';
import type {PanelPosition} from './shared/prayer.ts';

export default class WaktuSolatExtension extends Extension {
    _settings: Gio.Settings | null = null;
    _source: DataSource | null = null;
    _indicator: Indicator | null = null;
    _notifier: Notifier | null = null;
    _detector: ZoneDetector | null = null;
    _scheduler: Scheduler | null = null;

    enable(): void {
        const settings = this.getSettings();
        const logger = this.getLogger();
        const openPreferences = () => this.openPreferences();

        this._settings = settings;
        this._source = new DataSource(settings, logger);
        this._indicator = this._addIndicator(openPreferences);
        this._notifier = new Notifier(settings, openPreferences, logger);
        const zoneData = new ZoneData(this._source, this.dir);
        this._detector = new ZoneDetector(settings, zoneData, logger);
        this._scheduler = new Scheduler(
            settings,
            this._source,
            zoneData,
            this._indicator,
            this._notifier,
            this._detector
        );
        // Shell has no call to move an indicator, so a new one takes its place.
        settings.connectObject(
            'changed::panel-position',
            () => {
                this._indicator!.destroy();
                this._indicator = this._addIndicator(openPreferences);
                this._scheduler!.setIndicator(this._indicator);
            },
            this
        );
    }

    disable(): void {
        this._settings!.disconnectObject(this);
        this._settings = null;
        this._scheduler!.destroy();
        this._scheduler = null;
        this._detector!.destroy();
        this._detector = null;
        this._notifier!.destroy();
        this._notifier = null;
        this._indicator!.destroy();
        this._indicator = null;
        this._source!.destroy();
        this._source = null;
    }

    /** A new indicator in the top bar, where the `panel-position` setting says. */
    _addIndicator(openPreferences: () => void): Indicator {
        const indicator = new Indicator(openPreferences);
        const box = this._settings!.get_string('panel-position') as PanelPosition;
        // On the left, after Activities (a negative index appends); elsewhere, first in the box.
        Main.panel.addToStatusArea(this.uuid, indicator, box === 'left' ? -1 : 0, box);
        return indicator;
    }
}
