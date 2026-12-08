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

import {PANEL_FORMATS, PANEL_POSITIONS, SOUND_PRAYERS} from '../shared/prayer.ts';
import type {PanelFormat, PanelPosition} from '../shared/prayer.ts';
import type {Prayer} from '../shared/schema.ts';

export class GeneralPage extends Adw.PreferencesPage {
    static {
        GObject.registerClass({GTypeName: 'WaktuSolatGeneralPage'}, this);
    }

    _settings: Gio.Settings;
    _settingsHandlerIds: number[] = [];
    _preview: {media: Gtk.MediaFile; button: Gtk.Button} | null = null;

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
            subtitle: _('At the five daily prayers and Imsak in Ramadan; not with reminders'),
            show_enable_switch: true,
            expanded: true,
        });
        settings.bind('notify-sound', soundRow, 'enable-expansion', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('notify', soundRow, 'sensitive', Gio.SettingsBindFlags.GET);
        notifyGroup.add(soundRow);

        const prayerNames: Partial<Record<Prayer, string>> = {
            imsak: _('Imsak in Ramadan'),
            fajr: _('Fajr'),
            dhuhr: _('Dhuhr'),
            asr: _('Asr'),
            maghrib: _('Maghrib'),
            isha: _('Isha'),
        };
        for (const prayer of SOUND_PRAYERS) {
            const key = `notify-sound-file-${prayer}`;
            soundRow.add_row(this._soundFileRow(key, prayerNames[prayer]));
        }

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
    }

    destroy(): void {
        for (const id of this._settingsHandlerIds) this._settings.disconnect(id);
        this._stopPreview();
    }

    /** A row with the file of the sound setting `key`, and buttons to play, choose and reset it. */
    _soundFileRow(key: string, title: string | undefined): Adw.ActionRow {
        const row = new Adw.ActionRow({title, use_markup: false});
        const previewButton = new Gtk.Button({
            icon_name: 'media-playback-start-symbolic',
            tooltip_text: _('Play'),
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        previewButton.connect('clicked', () => this._togglePreview(key, previewButton));
        row.add_suffix(previewButton);
        const chooseButton = new Gtk.Button({label: _('Choose…'), valign: Gtk.Align.CENTER});
        chooseButton.connect('clicked', () => this._chooseSoundFile(key));
        row.add_suffix(chooseButton);
        const resetButton = new Gtk.Button({
            icon_name: 'edit-undo-symbolic',
            tooltip_text: _('Use the System Alarm Sound'),
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        resetButton.connect('clicked', () => this._settings.reset(key));
        row.add_suffix(resetButton);

        const showFile = () => {
            const path = this._settings.get_string(key);
            row.subtitle = path ? GLib.path_get_basename(path) : _('System alarm sound');
            resetButton.visible = path !== '';
            // The alarm comes from the sound theme, which only the Shell plays.
            previewButton.visible = path !== '';
            if (this._preview?.button === previewButton) this._stopPreview();
        };
        this._settingsHandlerIds.push(this._settings.connect(`changed::${key}`, showFile));
        showFile();
        return row;
    }

    _chooseSoundFile(key: string): void {
        const dialog = new Gtk.FileDialog({
            title: _('Choose a Sound'),
            default_filter: new Gtk.FileFilter({name: _('Audio'), mime_types: ['audio/*']}),
        });
        const path = this._settings.get_string(key);
        const soundPaths = SOUND_PRAYERS.map(prayer =>
            this._settings.get_string(`notify-sound-file-${prayer}`)
        );
        // Choosing a file for each prayer from one folder starts in that folder.
        const otherPath = soundPaths.find(file => file !== '');
        if (path) dialog.initial_file = Gio.File.new_for_path(path);
        else if (otherPath) dialog.initial_folder = Gio.File.new_for_path(otherPath).get_parent();
        else dialog.initial_folder = Gio.File.new_for_path('/usr/share/sounds');
        dialog.open(this.get_root() as Gtk.Window, null, (_dialog, result) => {
            try {
                const chosen = dialog.open_finish(result).get_path();
                if (chosen) this._settings.set_string(key, chosen);
            } catch (error) {
                const dismissed =
                    error instanceof GLib.Error &&
                    error.matches(Gtk.DialogError, Gtk.DialogError.DISMISSED);
                if (!dismissed) throw error;
            }
        });
    }

    /** Plays the file of the sound setting `key`, or stops it if `button` started it. */
    _togglePreview(key: string, button: Gtk.Button): void {
        const wasPlaying = this._preview?.button === button;
        this._stopPreview();
        if (wasPlaying) return;

        const file = Gio.File.new_for_path(this._settings.get_string(key));
        const media = Gtk.MediaFile.new_for_file(file);
        media.connect('notify::ended', () => {
            if (this._preview?.media === media) this._stopPreview();
        });
        media.connect('notify::error', () => {
            if (this._preview?.media !== media) return;
            this._stopPreview();
            /* Translators: %s is a file name */
            const title = _('Cannot play %s').format(file.get_basename());
            const window = this.get_root() as Adw.PreferencesWindow;
            window.add_toast(new Adw.Toast({title, use_markup: false}));
        });
        media.play();
        button.icon_name = 'media-playback-stop-symbolic';
        button.tooltip_text = _('Stop');
        this._preview = {media, button};
    }

    _stopPreview(): void {
        if (!this._preview) return;
        const {media, button} = this._preview;
        this._preview = null;
        media.clear();
        button.icon_name = 'media-playback-start-symbolic';
        button.tooltip_text = _('Play');
    }
}
