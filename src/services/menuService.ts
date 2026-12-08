import { call, isTauri } from "./backend";

/** Rebuilds the native app and tray menus for the current language. */
export async function refreshMenus(language?: string): Promise<void> {
  if (!isTauri()) return;
  try {
    await call("refresh_menus", { language: language ?? null });
  } catch {
    // Menu refresh is cosmetic; never interrupt the UI for it.
  }
}
