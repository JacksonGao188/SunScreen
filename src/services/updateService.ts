import { call } from "./backend";

/**
 * GitHub Releases update awareness.
 *
 * Each release publishes a `latest.json` manifest and signed update artifacts.
 * The Rust updater plugin compares versions, downloads the installer, verifies
 * its signature and installs it; the app then restarts automatically.
 */

const LAST_CHECK_KEY = "sunscreen:last-update-check";
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface UpdateInfo {
  currentVersion: string;
  version: string;
  notes?: string | null;
}

/** Returns the available update, or null when the app is up to date. */
export function checkForUpdates(): Promise<UpdateInfo | null> {
  return call("check_update");
}

/** Downloads and installs the available update, then restarts the app. */
export function installUpdate(): Promise<void> {
  return call("install_update");
}

/** Whether the automatic launch check is due (at most once per day). */
export function shouldAutoCheck(now = Date.now()): boolean {
  try {
    const last = Number(window.localStorage.getItem(LAST_CHECK_KEY) ?? 0);
    return !Number.isFinite(last) || last <= 0 || now - last >= CHECK_INTERVAL_MS;
  } catch {
    return true;
  }
}

/** Records a successful automatic check so it is not repeated until tomorrow. */
export function markUpdateChecked(now = Date.now()): void {
  try {
    window.localStorage.setItem(LAST_CHECK_KEY, String(now));
  } catch {
    // Storage can be unavailable in hardened environments; skipping is fine.
  }
}
