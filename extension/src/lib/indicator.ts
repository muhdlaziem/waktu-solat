// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import type {MenuDay, PanelFormat, UpcomingPrayer} from '../shared/prayer.ts';
import {PRAYERS} from '../shared/schema.ts';
import type {Prayer} from '../shared/schema.ts';
import {formatClock, formatCountdown, formatHijri, formatQibla, prayerName} from './labels.ts';

export interface IndicatorState {
    /** The zone code and its districts. */
    zone: string;
    /** Today in Malaysia, shown even when there are no prayer times or the rows list tomorrow. */
    date: string;
    listed: MenuDay | null;
    /** The listed day's prayers to show, in order. */
    prayers: Prayer[];
    next: UpcomingPrayer | null;
    bearing: string | null;
    /** A problem to explain in the menu, such as no data for the zone this year. */
    status: string | null;
    format: PanelFormat;
}

interface PrayerRow {
    item: PopupMenu.PopupBaseMenuItem;
    name: St.Label;
    time: St.Label;
}

function panelText(next: UpcomingPrayer, format: PanelFormat): string {
    const countdown = formatCountdown(next.minutesUntil);
    if (format === 'countdown') return countdown;
    const name = prayerName(next.prayer, next.date);
    if (format === 'name-time') return `${name} ${formatClock(next.time)}`;
    /* Translators: prayer name and time left, e.g. "Asr in 1h 23m" */
    return _('%s in %s').format(name, countdown);
}

function formatDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-').map(Number);
    /* Translators: menu date, see https://docs.gtk.org/glib/method.DateTime.format.html */
    return GLib.DateTime.new_utc(year, month, day, 0, 0, 0).format(_('%A, %-d %B %Y')) ?? isoDate;
}

function addTextItem(menu: PopupMenu.PopupMenu): PopupMenu.PopupMenuItem {
    const item = new PopupMenu.PopupMenuItem('', {reactive: false});
    menu.addMenuItem(item);
    return item;
}

function setText(
    item: PopupMenu.PopupMenuItem | PopupMenu.PopupImageMenuItem,
    text: string | null
): void {
    item.visible = text !== null;
    item.label.text = text ?? '';
}

function addPrayerRow(menu: PopupMenu.PopupMenu): PrayerRow {
    const item = new PopupMenu.PopupBaseMenuItem({reactive: false});
    const name = new St.Label({x_expand: true});
    item.add_child(name);
    const time = new St.Label({style_class: 'waktu-solat-time'});
    item.add_child(time);
    menu.addMenuItem(item);
    return {item, name, time};
}

/** The top-bar button: the next prayer in the panel, today's times in the menu. */
export class Indicator extends PanelMenu.Button {
    static {
        GObject.registerClass({GTypeName: 'WaktuSolatIndicator'}, this);
    }

    _label: St.Label;
    _zoneItem: PopupMenu.PopupImageMenuItem;
    _tomorrowItem: PopupMenu.PopupMenuItem;
    _dateItem: PopupMenu.PopupMenuItem;
    _hijriItem: PopupMenu.PopupMenuItem;
    _statusItem: PopupMenu.PopupMenuItem;
    _rows: Map<Prayer, PrayerRow>;
    _bearingItem: PopupMenu.PopupMenuItem;

    constructor(openPreferences: () => void) {
        super(0.5, _('Prayer Times'));

        this._label = new St.Label({text: '—', y_align: Clutter.ActorAlign.CENTER});
        this.add_child(this._label);

        const menu = this.menu as PopupMenu.PopupMenu;
        this._dateItem = addTextItem(menu);
        this._dateItem.add_style_class_name('waktu-solat-date');
        this._hijriItem = addTextItem(menu);
        // Shell fills in the other params; the typings mark them all required, unlike PopupMenuItem's.
        const params = {reactive: false} as PopupMenu.PopupImageMenuItem.ConstructorProps;
        this._zoneItem = new PopupMenu.PopupImageMenuItem('', 'mark-location-symbolic', params);
        this._zoneItem.label.add_style_class_name('waktu-solat-zone');
        this._zoneItem.label.clutter_text.line_wrap = true;
        menu.addMenuItem(this._zoneItem);
        this._statusItem = addTextItem(menu);
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._tomorrowItem = addTextItem(menu);
        this._rows = new Map(PRAYERS.map(prayer => [prayer, addPrayerRow(menu)]));
        this._bearingItem = addTextItem(menu);
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction(_('Settings'), openPreferences);
    }

    update(state: IndicatorState): void {
        const {listed, next} = state;
        this._label.text = next ? panelText(next, state.format) : '—';

        setText(this._zoneItem, state.zone);
        setText(this._tomorrowItem, listed?.isTomorrow ? _('Tomorrow') : null);
        setText(this._dateItem, formatDate(state.date));
        setText(this._hijriItem, listed && formatHijri(listed.hijri));
        setText(this._statusItem, state.status);
        setText(this._bearingItem, state.bearing && formatQibla(state.bearing));

        for (const [prayer, row] of this._rows) {
            row.item.visible = state.prayers.includes(prayer);
            if (!listed) continue;
            row.name.text = prayerName(prayer, listed.day.date);
            row.time.text = formatClock(listed.day[prayer]);
            const isNext = next?.prayer === prayer && next.date === listed.day.date;
            row.item.setOrnament(isNext ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
            if (listed.passed.includes(prayer))
                row.item.remove_style_class_name('waktu-solat-upcoming');
            else row.item.add_style_class_name('waktu-solat-upcoming');
        }
    }
}
