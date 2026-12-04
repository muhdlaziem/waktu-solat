// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';
import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {PANEL_FORMATS} from '../shared/prayer.ts';
import type {PanelFormat} from '../shared/prayer.ts';

export class GeneralPage extends Adw.PreferencesPage {
    static {
        GObject.registerClass({GTypeName: 'WaktuSolatGeneralPage'}, this);
    }

    constructor(settings: Gio.Settings) {
        super({title: _('General'), icon_name: 'preferences-system-symbolic'});

        const panelGroup = new Adw.PreferencesGroup({title: _('Top Bar')});
        this.add(panelGroup);

        const formatRow = new Adw.ComboRow({
            title: _('Show'),
            model: Gtk.StringList.new([
                _('Next prayer and time left'),
                _('Next prayer and its time'),
                _('Time left only'),
            ]),
            selected: PANEL_FORMATS.indexOf(settings.get_string('panel-format') as PanelFormat),
        });
        formatRow.connect('notify::selected', () =>
            settings.set_string('panel-format', PANEL_FORMATS[formatRow.selected])
        );
        panelGroup.add(formatRow);

        const imsakRow = new Adw.SwitchRow({
            title: _('Include Imsak'),
            subtitle: _('Shortly before Fajr; the end of the pre-dawn meal when fasting'),
        });
        settings.bind('show-imsak', imsakRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        panelGroup.add(imsakRow);

        const dhuhaRow = new Adw.SwitchRow({
            title: _('Include Dhuha'),
            subtitle: _('Mid-morning, after sunrise'),
        });
        settings.bind('show-dhuha', dhuhaRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        panelGroup.add(dhuhaRow);

        const notifyGroup = new Adw.PreferencesGroup({title: _('Notifications')});
        this.add(notifyGroup);

        const notifyRow = new Adw.SwitchRow({title: _('Notify at Prayer Times')});
        settings.bind('notify', notifyRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        notifyGroup.add(notifyRow);

        const beforeRow = new Adw.SpinRow({
            title: _('Reminder'),
            subtitle: _('Minutes before each prayer, as well as at the time; 0 for none'),
            adjustment: new Gtk.Adjustment({lower: 0, upper: 60, step_increment: 1}),
        });
        settings.bind('notify-before-minutes', beforeRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('notify', beforeRow, 'sensitive', Gio.SettingsBindFlags.GET);
        notifyGroup.add(beforeRow);
    }
}
