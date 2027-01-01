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
import {zoneArea} from '../shared/area.ts';
import {DETECT_TIMEOUT_SECONDS, isDetectPending, type DetectFailure} from '../shared/prayer.ts';
import type {ZoneInfo} from '../shared/schema.ts';

/** The extension's detection window, plus 15 s to load the zone polygons. */
const DETECT_ANSWER_SECONDS = DETECT_TIMEOUT_SECONDS + 15;

/** In the desktop's clock format (Settings → Date & Time), like the top-bar clock. */
function formatTime(unixTime: number): string {
    const desktopSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    const format =
        desktopSettings.get_string('clock-format') === '24h'
            ? /* Translators: time of the last detection, see https://docs.gtk.org/glib/method.DateTime.format.html */
              _('%-d %B, %H:%M')
            : /* Translators: time of the last detection in 12-hour format, e.g. "6 December, 4:28 PM" */
              _('%-d %B, %-l:%M %p');
    return GLib.DateTime.new_from_unix_local(unixTime).format(format) ?? '';
}

function failureText(reason: DetectFailure): string {
    const texts: Record<DetectFailure, string> = {
        'no-location': _('Could not detect: no location received'),
        approximate: _(
            'Could not detect: location only approximate (as from an IP address); choose the zone manually'
        ),
        unavailable: _('Could not detect: location service unavailable'),
        'no-zone-data': _('Could not detect: zone boundaries could not be loaded'),
    };
    return texts[reason];
}

export class ZonePage extends Adw.PreferencesPage {
    static {
        GObject.registerClass({GTypeName: 'WaktuSolatZonePage'}, this);
    }

    _settings: Gio.Settings;
    _locationSettings: Gio.Settings;
    _zoneData: ZoneData;
    _logger: Logger;
    _settingsHandlerIds: number[];
    _locationHandlerId: number;
    _autoRow: Adw.SwitchRow;
    _detectRow: Adw.ActionRow;
    _detectSpinner: Adw.Spinner;
    _detectButton: Gtk.Button;
    _answerTimeoutId = 0;
    _zoneGroup: Adw.PreferencesGroup;
    _zoneRow: Adw.ComboRow;
    _zones: ZoneInfo[] = [];
    _zonesYear = 0;
    _cancellable = new Gio.Cancellable();

    constructor(settings: Gio.Settings, zoneData: ZoneData, logger: Logger) {
        super({title: _('Zone'), icon_name: 'mark-location-symbolic'});
        this._settings = settings;
        this._locationSettings = new Gio.Settings({schema_id: 'org.gnome.system.location'});
        this._zoneData = zoneData;
        this._logger = logger;

        const locationGroup = new Adw.PreferencesGroup({title: _('Location')});
        this.add(locationGroup);

        this._autoRow = new Adw.SwitchRow({
            title: _('Detect Zone Automatically'),
            use_markup: false,
        });
        settings.bind('auto-detect', this._autoRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        locationGroup.add(this._autoRow);

        this._detectRow = new Adw.ActionRow({title: _('Last Detection')});
        this._detectSpinner = new Adw.Spinner({valign: Gtk.Align.CENTER});
        this._detectRow.add_suffix(this._detectSpinner);
        this._detectButton = new Gtk.Button({label: _('Detect Now'), valign: Gtk.Align.CENTER});
        this._detectButton.connect('clicked', () =>
            settings.set_int64('detect-requested', unixNow())
        );
        this._detectRow.add_suffix(this._detectButton);
        locationGroup.add(this._detectRow);

        this._zoneGroup = new Adw.PreferencesGroup({title: _('Zone')});
        this.add(this._zoneGroup);

        this._zoneRow = new Adw.ComboRow({
            title: _('Zone'),
            use_markup: false,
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
        this._zoneRow.connect('notify::selected', () => this._chooseZone());
        this._zoneGroup.add(this._zoneRow);

        this._settingsHandlerIds = [
            settings.connect('changed::last-detected', () => this._showLastDetected()),
            settings.connect('changed::detect-requested', () => this._showLastDetected()),
            settings.connect('changed::zone', () => this._selectZone()),
            // Written by the Shell when a code has moved: it then has a newer zone list.
            settings.connect('changed::zone-area', () => this._loadZones()),
            settings.connect('changed::auto-detect', () => this._selectZone()),
        ];
        this._locationHandlerId = this._locationSettings.connect('changed::enabled', () =>
            this._showLocationServices()
        );
        this._showLocationServices();
        this._showLastDetected();
        this._loadZones();
    }

    destroy(): void {
        if (this._answerTimeoutId) GLib.Source.remove(this._answerTimeoutId);
        this._answerTimeoutId = 0;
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
        const requested = this._settings.get_int64('detect-requested');
        const unanswered = isDetectPending(requested, time);
        const waited = unixNow() - requested;
        const detecting = unanswered && waited >= 0 && waited < DETECT_ANSWER_SECONDS;
        this._detectSpinner.visible = detecting;
        this._detectButton.sensitive = !detecting;
        if (this._answerTimeoutId) GLib.Source.remove(this._answerTimeoutId);
        this._answerTimeoutId = 0;
        if (detecting) {
            this._answerTimeoutId = GLib.timeout_add_seconds(
                GLib.PRIORITY_DEFAULT,
                DETECT_ANSWER_SECONDS - waited,
                () => {
                    this._answerTimeoutId = 0;
                    this._showLastDetected();
                    return GLib.SOURCE_REMOVE;
                }
            );
            this._detectRow.subtitle = _('Detecting your location…');
        } else if (unanswered)
            this._detectRow.subtitle = _('No answer from the extension yet; is it turned on?');
        else if (time === 0) this._detectRow.subtitle = _('Not detected yet');
        else if (time < 0)
            this._detectRow.subtitle = failureText(
                this._settings.get_string('detect-failure') as DetectFailure
            );
        else if (this._settings.get_boolean('detected-unpublished'))
            this._detectRow.subtitle = _("Detected, but this area's zone is not published yet");
        else this._detectRow.subtitle = formatTime(time);
    }

    async _loadZones(): Promise<void> {
        const year = malaysiaNow().get_year();
        let zones: ZoneInfo[];
        try {
            zones = await this._zoneData.getZoneList(year, this._cancellable);
        } catch (error) {
            if (!isCancelled(error)) this._logger.error(`Could not load the zone list: ${error}`);
            return;
        }

        // A new model selects its first row, which must not choose that zone.
        this._zones = [];
        this._zoneRow.model = Gtk.StringList.new(
            zones.map(zone => `${zone.code} · ${zone.stateName} · ${zone.districts.join(', ')}`)
        );
        this._zones = zones;
        this._zonesYear = year;
        this._selectZone();
    }

    _chooseZone(): void {
        const info = this._zones[this._zoneRow.selected];
        if (!info || info.code === this._settings.get_string('zone')) return;
        // Before zone, so that the scheduler can tell if the code has moved from this area.
        this._settings.set_string('zone-area', zoneArea(this._zonesYear, info));
        this._settings.set_string('zone', info.code);
    }

    _selectZone(): void {
        const zone = this._settings.get_string('zone');
        const index = this._zones.findIndex(info => info.code === zone);
        this._zoneRow.selected = index >= 0 ? index : Gtk.INVALID_LIST_POSITION;
        if (index < 0 && this._zones.length > 0)
            this._zoneGroup.description = _(
                '%s has no prayer times this year; choose another zone.'
            ).format(zone);
        else if (this._settings.get_boolean('auto-detect'))
            this._zoneGroup.description = _('Set from your location.');
        else this._zoneGroup.description = '';
    }
}
