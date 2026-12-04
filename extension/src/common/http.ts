// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async');

export class HttpError extends Error {
    status: number;

    constructor(status: number, url: string) {
        super(`HTTP ${status} from ${url}`);
        this.status = status;
    }
}

export async function sendJson<T>(
    session: Soup.Session,
    message: Soup.Message,
    cancellable: Gio.Cancellable
): Promise<T> {
    const bytes = await session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, cancellable);
    const status = message.get_status();
    if (status !== Soup.Status.OK) throw new HttpError(status, message.get_uri().to_string());
    return JSON.parse(new TextDecoder().decode(bytes.get_data() ?? undefined)) as T;
}
