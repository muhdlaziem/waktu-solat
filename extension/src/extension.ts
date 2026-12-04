// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {DataSource} from './common/source.ts';
import {ZoneData} from './common/zones.ts';
import {Indicator} from './lib/indicator.ts';
import {ZoneDetector} from './lib/location.ts';
import {Notifier} from './lib/notifier.ts';
import {Scheduler} from './lib/scheduler.ts';

export default class WaktuSolatExtension extends Extension {
    _source: DataSource | null = null;
    _zoneData: ZoneData | null = null;
    _indicator: Indicator | null = null;
    _notifier: Notifier | null = null;
    _detector: ZoneDetector | null = null;
    _scheduler: Scheduler | null = null;

    enable(): void {
        const settings = this.getSettings();
        const openPreferences = () => this.openPreferences();

        this._source = new DataSource(settings.get_string('data-base-url'));
        this._zoneData = new ZoneData(this._source, this.dir);
        this._indicator = new Indicator(openPreferences);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        this._notifier = new Notifier(settings, openPreferences);
        this._detector = new ZoneDetector(settings, this._zoneData);
        this._scheduler = new Scheduler(
            settings,
            this._source,
            this._indicator,
            this._notifier,
            this._detector
        );
    }

    disable(): void {
        this._scheduler!.destroy();
        this._scheduler = null;
        this._detector!.destroy();
        this._detector = null;
        this._notifier!.destroy();
        this._notifier = null;
        this._indicator!.destroy();
        this._indicator = null;
        this._zoneData!.destroy();
        this._zoneData = null;
        this._source!.destroy();
        this._source = null;
    }
}
