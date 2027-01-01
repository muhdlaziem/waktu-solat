// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import {unixNow} from './clock.ts';

Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.File.prototype, 'query_info_async');
Gio._promisify(Gio.File.prototype, 'make_directory_async');
Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');
Gio._promisify(Gio.File.prototype, 'delete_async');

const CACHE_DIR_NAME = 'waktu-solat@muhdlaziem.github.io';

/** The extension's logger (`getLogger()`), which prefixes each message with its name. */
export type Logger = Pick<Console, 'warn' | 'error'>;

export interface CachedFile<T> {
    data: T;
    ageSeconds: number;
}

function isIOError(error: unknown, code: number): boolean {
    return error instanceof GLib.Error && error.matches(Gio.IOErrorEnum, code);
}

export function isCancelled(error: unknown): boolean {
    return isIOError(error, Gio.IOErrorEnum.CANCELLED);
}

function cacheDir(): Gio.File {
    return Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_cache_dir(), CACHE_DIR_NAME]));
}

async function makeDirectory(dir: Gio.File, cancellable: Gio.Cancellable): Promise<void> {
    try {
        await dir.make_directory_async(GLib.PRIORITY_DEFAULT, cancellable);
    } catch (error) {
        if (isIOError(error, Gio.IOErrorEnum.EXISTS)) return;
        if (!isIOError(error, Gio.IOErrorEnum.NOT_FOUND)) throw error;
        await makeDirectory(dir.get_parent()!, cancellable);
        await dir.make_directory_async(GLib.PRIORITY_DEFAULT, cancellable);
    }
}

export async function readJsonFile<T>(file: Gio.File, cancellable: Gio.Cancellable): Promise<T> {
    const [contents] = await file.load_contents_async(cancellable);
    return JSON.parse(new TextDecoder().decode(contents)) as T;
}

/** Returns null when the cache has no such file or it cannot be read. */
export async function readCache<T>(
    name: string,
    logger: Logger,
    cancellable: Gio.Cancellable
): Promise<CachedFile<T> | null> {
    const file = cacheDir().resolve_relative_path(name);
    try {
        const info = await file.query_info_async(
            Gio.FILE_ATTRIBUTE_TIME_MODIFIED,
            Gio.FileQueryInfoFlags.NONE,
            GLib.PRIORITY_DEFAULT,
            cancellable
        );
        const data = await readJsonFile<T>(file, cancellable);
        const modified = info.get_modification_date_time()!.to_unix();
        return {data, ageSeconds: unixNow() - modified};
    } catch (error) {
        if (isCancelled(error)) throw error;
        if (!isIOError(error, Gio.IOErrorEnum.NOT_FOUND))
            logger.warn(`Ignoring unreadable cache file ${file.get_path()}: ${error}`);
        return null;
    }
}

export async function writeCache(
    name: string,
    data: unknown,
    logger: Logger,
    cancellable: Gio.Cancellable
): Promise<void> {
    const file = cacheDir().resolve_relative_path(name);
    try {
        await makeDirectory(file.get_parent()!, cancellable);
        const bytes = new GLib.Bytes(new TextEncoder().encode(JSON.stringify(data)));
        await file.replace_contents_bytes_async(
            bytes,
            null,
            false,
            Gio.FileCreateFlags.REPLACE_DESTINATION,
            cancellable
        );
    } catch (error) {
        if (isCancelled(error)) throw error;
        logger.warn(`Could not write cache file ${file.get_path()}: ${error}`);
    }
}

export async function deleteCache(
    name: string,
    logger: Logger,
    cancellable: Gio.Cancellable
): Promise<void> {
    const file = cacheDir().resolve_relative_path(name);
    try {
        await file.delete_async(GLib.PRIORITY_DEFAULT, cancellable);
    } catch (error) {
        if (isCancelled(error)) throw error;
        if (!isIOError(error, Gio.IOErrorEnum.NOT_FOUND))
            logger.warn(`Could not delete cache file ${file.get_path()}: ${error}`);
    }
}
