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

import {isCancelled} from '../common/cache.ts';
import type {Logger} from '../common/cache.ts';
import {malaysiaNow, unixNow} from '../common/clock.ts';
import type {ZoneData} from '../common/zones.ts';
import type {ZoneInfo} from '../shared/schema.ts';

function formatTime(unixTime: number): string {
    /* Translators: time of the last detection, see https://docs.gtk.org/glib/method.DateTime.format.html */
    const format = _('%-d %B, %H:%M');
    return GLib.DateTime.new_from_unix_local(unixTime).format(format) ?? '';
}

export class ZonePage extends Adw.PreferencesPage {
    static {
        GObject.registerClass({GTypeName: 'WaktuSolatZonePage'}, this);
    }

    _settings: Gio.Settings;
    _locationSettings: Gio.Settings;
    _logger: Logger;
    _settingsHandlerIds: number[];
    _locationHandlerId: number;
    _autoRow: Adw.SwitchRow;
    _detectRow: Adw.ActionRow;
    _zoneGroup: Adw.PreferencesGroup;
    _zoneRow: Adw.ComboRow;
    _codes: string[] = [];
    _cancellable = new Gio.Cancellable();

    constructor(settings: Gio.Settings, zoneData: ZoneData, logger: Logger) {
        super({title: _('Zone'), icon_name: 'mark-location-symbolic'});
        this._settings = settings;
        this._locationSettings = new Gio.Settings({schema_id: 'org.gnome.system.location'});
        this._logger = logger;

        const locationGroup = new Adw.PreferencesGroup({title: _('Location')});
        this.add(locationGroup);

        this._autoRow = new Adw.SwitchRow({title: _('Detect Zone Automatically')});
        settings.bind('auto-detect', this._autoRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        locationGroup.add(this._autoRow);

        this._detectRow = new Adw.ActionRow({title: _('Last Detection')});
        const detectButton = new Gtk.Button({label: _('Detect Now'), valign: Gtk.Align.CENTER});
        detectButton.connect('clicked', () => settings.set_int64('detect-requested', unixNow()));
        this._detectRow.add_suffix(detectButton);
        locationGroup.add(this._detectRow);

        this._zoneGroup = new Adw.PreferencesGroup({title: _('Zone')});
        this.add(this._zoneGroup);

        this._zoneRow = new Adw.ComboRow({
            title: _('Zone'),
            use_subtitle: true,
            enable_search: true,
            search_match_mode: Gtk.StringFilterMatchMode.SUBSTRING,
            expression: Gtk.PropertyExpression.new(Gtk.StringObject.$gtype, null, 'string'),
        });
        settings.bind(
            'auto-detect',
            this._zoneRow,
            'sensitive',
            Gio.SettingsBindFlags.GET | Gio.SettingsBindFlags.INVERT_BOOLEAN
        );
        this._zoneGroup.add(this._zoneRow);

        const dataGroup = new Adw.PreferencesGroup({
            title: _('Data'),
            description: _('Not affiliated with or endorsed by JAKIM or DOSM.'),
        });
        this.add(dataGroup);

        const urlRow = new Adw.EntryRow({
            title: _('Data URL'),
            text: settings.get_string('data-base-url'),
            show_apply_button: true,
        });
        urlRow.connect('apply', () => settings.set_string('data-base-url', urlRow.text));
        dataGroup.add(urlRow);
        dataGroup.add(new Adw.ActionRow({title: _('Prayer times: JAKIM e-solat')}));
        dataGroup.add(
            new Adw.ActionRow({
                title: _('Zone boundaries: DOSM (Open Data Licence), geoBoundaries (CC BY 4.0)'),
            })
        );

        this._settingsHandlerIds = [
            settings.connect('changed::last-detected', () => this._showLastDetected()),
            settings.connect('changed::zone', () => this._selectZone()),
            settings.connect('changed::auto-detect', () => this._selectZone()),
        ];
        this._locationHandlerId = this._locationSettings.connect('changed::enabled', () =>
            this._showLocationServices()
        );
        this._showLocationServices();
        this._showLastDetected();
        this._loadZones(zoneData);
    }

    destroy(): void {
        for (const id of this._settingsHandlerIds) this._settings.disconnect(id);
        this._locationSettings.disconnect(this._locationHandlerId);
        this._cancellable.cancel();
    }

    /** Detection needs Location Services; without them it fails without telling why. */
    _showLocationServices(): void {
        this._autoRow.subtitle = this._locationSettings.get_boolean('enabled')
            ? _('Follows your location with Location Services')
            : _('Location Services are off (Settings → Privacy & Security → Location)');
    }

    _showLastDetected(): void {
        const time = this._settings.get_int64('last-detected');
        if (time === 0) this._detectRow.subtitle = _('Not detected yet');
        else if (time < 0)
            this._detectRow.subtitle = _('Could not detect: location unavailable or too imprecise');
        else this._detectRow.subtitle = formatTime(time);
    }

    async _loadZones(zoneData: ZoneData): Promise<void> {
        let zones: ZoneInfo[];
        try {
            zones = await zoneData.getZoneList(malaysiaNow().get_year(), this._cancellable);
        } catch (error) {
            if (!isCancelled(error)) this._logger.error(`Could not load the zone list: ${error}`);
            return;
        }

        this._codes = zones.map(zone => zone.code);
        this._zoneRow.model = Gtk.StringList.new(
            zones.map(zone => `${zone.code} · ${zone.stateName} · ${zone.districts.join(', ')}`)
        );
        this._selectZone();
        this._zoneRow.connect('notify::selected', () => {
            const code = this._codes[this._zoneRow.selected];
            if (code && code !== this._settings.get_string('zone'))
                this._settings.set_string('zone', code);
        });
    }

    _selectZone(): void {
        const zone = this._settings.get_string('zone');
        const index = this._codes.indexOf(zone);
        this._zoneRow.selected = index >= 0 ? index : Gtk.INVALID_LIST_POSITION;
        if (index < 0 && this._codes.length > 0)
            this._zoneGroup.description = _(
                '%s has no prayer times this year; choose another zone.'
            ).format(zone);
        else if (this._settings.get_boolean('auto-detect'))
            this._zoneGroup.description = _('Set from your location.');
        else this._zoneGroup.description = '';
    }
}
