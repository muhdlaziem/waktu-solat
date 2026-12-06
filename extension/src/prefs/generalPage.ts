// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';
import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {PANEL_FORMATS, PANEL_POSITIONS} from '../shared/prayer.ts';
import type {PanelFormat, PanelPosition} from '../shared/prayer.ts';

export class GeneralPage extends Adw.PreferencesPage {
    static {
        GObject.registerClass({GTypeName: 'WaktuSolatGeneralPage'}, this);
    }

    _settings: Gio.Settings;
    _settingsHandlerId: number;
    _soundFileRow: Adw.ActionRow;
    _resetSoundButton: Gtk.Button;

    constructor(settings: Gio.Settings) {
        super({title: _('General'), icon_name: 'preferences-system-symbolic'});
        this._settings = settings;

        const prayersGroup = new Adw.PreferencesGroup({title: _('Prayer Times')});
        this.add(prayersGroup);

        const imsakRow = new Adw.SwitchRow({
            title: _('Include Imsak'),
            subtitle: _('Shortly before Fajr; always shown during Ramadan'),
        });
        settings.bind('show-imsak', imsakRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        prayersGroup.add(imsakRow);

        const dhuhaRow = new Adw.SwitchRow({
            title: _('Include Dhuha'),
            subtitle: _('Mid-morning, after sunrise'),
        });
        settings.bind('show-dhuha', dhuhaRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        prayersGroup.add(dhuhaRow);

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

        const positionRow = new Adw.ComboRow({
            title: _('Position'),
            model: Gtk.StringList.new([_('Left'), _('Center'), _('Right')]),
            selected: PANEL_POSITIONS.indexOf(
                settings.get_string('panel-position') as PanelPosition
            ),
        });
        positionRow.connect('notify::selected', () =>
            settings.set_string('panel-position', PANEL_POSITIONS[positionRow.selected])
        );
        panelGroup.add(positionRow);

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

        const soundRow = new Adw.ExpanderRow({
            title: _('Play a Sound'),
            subtitle: _('At the five daily prayers, not with reminders'),
            show_enable_switch: true,
            expanded: true,
        });
        settings.bind('notify-sound', soundRow, 'enable-expansion', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('notify', soundRow, 'sensitive', Gio.SettingsBindFlags.GET);
        notifyGroup.add(soundRow);

        this._soundFileRow = new Adw.ActionRow({title: _('Sound'), use_markup: false});
        const chooseButton = new Gtk.Button({label: _('Choose…'), valign: Gtk.Align.CENTER});
        chooseButton.connect('clicked', () => this._chooseSoundFile());
        this._soundFileRow.add_suffix(chooseButton);
        this._resetSoundButton = new Gtk.Button({
            icon_name: 'edit-undo-symbolic',
            tooltip_text: _('Use the System Alarm Sound'),
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        this._resetSoundButton.connect('clicked', () => settings.reset('notify-sound-file'));
        this._soundFileRow.add_suffix(this._resetSoundButton);
        soundRow.add_row(this._soundFileRow);

        const dataGroup = new Adw.PreferencesGroup({
            title: _('Data'),
            description: _('Not affiliated with or endorsed by JAKIM or DOSM.'),
        });
        this.add(dataGroup);

        dataGroup.add(
            new Adw.ActionRow({
                title: _('Prayer times'),
                subtitle: 'JAKIM e-solat',
                css_classes: ['property'],
            })
        );
        dataGroup.add(
            new Adw.ActionRow({
                title: _('Zone boundaries'),
                subtitle: 'DOSM (Open Data Licence), geoBoundaries (CC BY 4.0)',
                css_classes: ['property'],
            })
        );

        const sourceRow = new Adw.ExpanderRow({title: _('Data Source'), use_markup: false});
        settings.bind('data-base-url', sourceRow, 'subtitle', Gio.SettingsBindFlags.GET);
        const urlRow = new Adw.EntryRow({
            title: _('Data URL'),
            text: settings.get_string('data-base-url'),
            show_apply_button: true,
        });
        urlRow.connect('apply', () => settings.set_string('data-base-url', urlRow.text));
        sourceRow.add_row(urlRow);
        dataGroup.add(sourceRow);

        this._settingsHandlerId = settings.connect('changed::notify-sound-file', () =>
            this._showSoundFile()
        );
        this._showSoundFile();
    }

    destroy(): void {
        this._settings.disconnect(this._settingsHandlerId);
    }

    _showSoundFile(): void {
        const path = this._settings.get_string('notify-sound-file');
        this._soundFileRow.subtitle = path ? GLib.path_get_basename(path) : _('System alarm sound');
        this._resetSoundButton.visible = path !== '';
    }

    _chooseSoundFile(): void {
        const dialog = new Gtk.FileDialog({
            title: _('Choose a Sound'),
            default_filter: new Gtk.FileFilter({name: _('Audio'), mime_types: ['audio/*']}),
        });
        const path = this._settings.get_string('notify-sound-file');
        if (path) dialog.initial_file = Gio.File.new_for_path(path);
        else dialog.initial_folder = Gio.File.new_for_path('/usr/share/sounds');
        dialog.open(this.get_root() as Gtk.Window, null, (_dialog, result) => {
            try {
                const chosen = dialog.open_finish(result).get_path();
                if (chosen) this._settings.set_string('notify-sound-file', chosen);
            } catch (error) {
                const dismissed =
                    error instanceof GLib.Error &&
                    error.matches(Gtk.DialogError, Gtk.DialogError.DISMISSED);
                if (!dismissed) throw error;
            }
        });
    }
}
