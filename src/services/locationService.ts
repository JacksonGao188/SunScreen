import { call } from "./backend";

export interface SystemLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export const locationService = {
  /** Requests macOS Location Services permission when needed, then a position. */
  getCurrentLocation(): Promise<SystemLocation> {
    return call("get_system_location");
  },

  /** Opens System Settings → Privacy & Security → Location Services. */
  openLocationSettings(): Promise<void> {
    return call("open_location_settings");
  },
};
