// SPDX-License-Identifier: GPL-2.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

const RETRY_DELAYS_MINUTES = [1, 5, 15, 60];

/** Minutes to wait before retry number `attempt` (counted from 0): 1, 5, 15, then hourly. */
export function retryDelayMinutes(attempt: number): number {
    return RETRY_DELAYS_MINUTES[Math.min(attempt, RETRY_DELAYS_MINUTES.length - 1)];
}
