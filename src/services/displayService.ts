import type {
  ColorConfig,
  DisplayCapabilities,
  DisplayInfo,
  DisplaySettings,
  RecoveryState,
} from "@/types";
import { call } from "./backend";

export const displayService = {
  getDisplays(): Promise<DisplayInfo[]> {
    return call("get_displays");
  },

  getCapabilities(displayId: string): Promise<DisplayCapabilities> {
    return call("get_display_capabilities", { displayId });
  },

  apply(
    displayId: string,
    platformId: string,
    config: ColorConfig,
    enabled: boolean,
  ): Promise<void> {
    return call("apply_display_state", {
      displayId,
      platformId,
      config,
      enabled,
    });
  },

  preview(
    displayId: string,
    platformId: string,
    config: ColorConfig,
  ): Promise<void> {
    return call("preview_display_state", {
      displayId,
      platformId,
      config,
    });
  },

  /** Transient brightness apply used by smart brightness transitions. */
  applyBrightness(platformId: string, config: ColorConfig): Promise<void> {
    return call("apply_display_brightness", { platformId, config });
  },

  reset(displayId: string, platformId: string): Promise<void> {
    return call("reset_display", { displayId, platformId });
  },

  restoreAll(): Promise<void> {
    return call("restore_all_displays");
  },

  resetAll(): Promise<void> {
    return call("reset_all_displays");
  },

  getSavedSettings(): Promise<DisplaySettings[]> {
    return call("get_display_settings");
  },

  getRecoveryStates(): Promise<RecoveryState[]> {
    return call("get_recovery_states");
  },
};
