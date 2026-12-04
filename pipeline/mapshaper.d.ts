// SPDX-License-Identifier: GPL-2.0-or-later

declare module 'mapshaper' {
    const mapshaper: {
        applyCommands(
            commands: string,
            input: Record<string, unknown>
        ): Promise<Record<string, string>>;
    };
    export default mapshaper;
}
