import type { AppInfo } from "@/types";
import { call } from "./backend";

export const settingsService = {
  getAll(): Promise<Record<string, string>> {
    return call("get_settings");
  },

  set(key: string, value: string): Promise<void> {
    return call("set_setting", { key, value });
  },

  appInfo(): Promise<AppInfo> {
    return call("get_app_info");
  },
};
