import { call } from "./backend";

/**
 * App Store update awareness.
 *
 * Mac App Store builds cannot download and install their own updates, so this
 * module only compares the bundled version against the version currently live
 * on the App Store. The user is then sent to the App Store, which performs the
 * actual update.
 */

const LOOKUP_URL = "https://itunes.apple.com/lookup";
const DEFAULT_BUNDLE_ID = "com.sunscreen.app";
const LAST_CHECK_KEY = "sunscreen:last-update-check";
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8_000;

/**
 * Language code -> App Store storefront. The storefront is only a first guess:
 * the lookup falls back to the US and China storefronts when a title is not
 * available in the preferred one.
 */
const STOREFRONTS: Record<string, string> = {
  "en-US": "us",
  "zh-CN": "cn",
  "zh-TW": "tw",
  "hi-IN": "in",
  "es-ES": "es",
  "ar-SA": "sa",
  "fr-FR": "fr",
  "bn-BD": "bd",
  "pt-BR": "br",
  "id-ID": "id",
  "ur-PK": "pk",
  "ru-RU": "ru",
  "de-DE": "de",
  "ja-JP": "jp",
  "pcm-NG": "ng",
  "ar-EG": "eg",
  "mr-IN": "in",
  "vi-VN": "vn",
  "te-IN": "in",
  "sw-KE": "ke",
  "ha-NG": "ng",
  "ko-KR": "kr",
};

export interface UpdateCheckResult {
  currentVersion: string;
  /** Null when the app is not listed in any storefront we could query. */
  latestVersion: string | null;
  updateAvailable: boolean;
}

interface LookupResponse {
  resultCount?: number;
  results?: Array<{ version?: unknown }>;
}

function versionParts(version: string): number[] {
  const parts = version
    .trim()
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((part) => Number.parseInt(part, 10))
    .filter((part) => Number.isFinite(part));
  return parts.length > 0 ? parts : [0];
}

/** Compares dotted App Store version numbers, e.g. "1.2.0" > "1.1.9". */
export function isNewerVersion(latest: string, current: string): boolean {
  const next = versionParts(latest);
  const installed = versionParts(current);
  const length = Math.max(next.length, installed.length);
  for (let index = 0; index < length; index += 1) {
    const left = next[index] ?? 0;
    const right = installed[index] ?? 0;
    if (left !== right) return left > right;
  }
  return false;
}

/** Storefronts to query, in order, for a given UI language. */
export function storefrontCandidates(language: string): string[] {
  const preferred = STOREFRONTS[language] ?? "us";
  return [...new Set([preferred, "us", "cn"])];
}

async function lookupVersion(
  bundleId: string,
  storefront: string,
  signal: AbortSignal,
): Promise<string | null> {
  const url = `${LOOKUP_URL}?bundleId=${encodeURIComponent(
    bundleId,
  )}&country=${encodeURIComponent(storefront)}`;
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) {
    throw new Error(`App Store lookup failed with HTTP ${response.status}.`);
  }
  const data = (await response.json()) as LookupResponse;
  const version = data.results?.[0]?.version;
  return typeof version === "string" && version.trim() !== ""
    ? version.trim()
    : null;
}

/**
 * Looks up the live App Store version for this bundle. Only the bundle id is
 * sent to Apple; no user data is involved.
 */
export async function checkForUpdates(options: {
  currentVersion: string;
  bundleId?: string;
  language?: string;
}): Promise<UpdateCheckResult> {
  const bundleId = options.bundleId?.trim() || DEFAULT_BUNDLE_ID;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    let latestVersion: string | null = null;
    for (const storefront of storefrontCandidates(options.language ?? "")) {
      latestVersion = await lookupVersion(bundleId, storefront, controller.signal);
      if (latestVersion) break;
    }

    return {
      currentVersion: options.currentVersion,
      latestVersion,
      updateAvailable: latestVersion
        ? isNewerVersion(latestVersion, options.currentVersion)
        : false,
    };
  } finally {
    clearTimeout(timeout);
  }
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

/** Opens the Mac App Store's Updates tab, where the user can install it. */
export async function openUpdatePage(): Promise<void> {
  await call("open_update_page");
}
