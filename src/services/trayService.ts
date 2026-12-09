import { call, isTauri } from "./backend";

/**
 * Rebuilds the native tray menu from persisted settings so the smart
 * brightness checkmark and the active preset highlight stay accurate.
 */
export async function refreshTray(): Promise<void> {
  if (!isTauri()) return;
  try {
    await call("refresh_tray");
  } catch {
    // The tray is a convenience surface; never interrupt the UI for it.
  }
}
