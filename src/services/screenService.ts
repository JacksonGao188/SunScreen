import type { ScreenSample } from "@/types";
import { call } from "./backend";

export const screenService = {
  /** Aggregate near-white/near-black ratios for one display. */
  sample(platformId: string): Promise<ScreenSample> {
    return call("sample_screen", { platformId });
  },

  /** Whether the OS already allows screen content sampling. */
  checkPermission(): Promise<boolean> {
    return call("check_screen_capture_permission");
  },

  /** Ask the OS for screen capture access; may show a system prompt. */
  requestPermission(): Promise<boolean> {
    return call("request_screen_capture_permission");
  },

  /** Open the OS privacy pane where screen recording can be enabled. */
  openSettings(): Promise<void> {
    return call("open_screen_capture_settings");
  },
};
