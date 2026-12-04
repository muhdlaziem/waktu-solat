// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import type Adw from 'gi://Adw';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {DataSource} from './common/source.ts';
import {ZoneData} from './common/zones.ts';
import {GeneralPage} from './prefs/generalPage.ts';
import {ZonePage} from './prefs/zonePage.ts';

export default class WaktuSolatPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window: Adw.PreferencesWindow): Promise<void> {
        const settings = this.getSettings();
        const logger = this.getLogger();
        const source = new DataSource(settings, logger);
        const zonePage = new ZonePage(settings, new ZoneData(source, this.dir), logger);

        const generalPage = new GeneralPage(settings);

        window.add(zonePage);
        window.add(generalPage);
        window.connect('close-request', () => {
            zonePage.destroy();
            generalPage.destroy();
            source.destroy();
            return false;
        });
        return Promise.resolve();
    }
}
