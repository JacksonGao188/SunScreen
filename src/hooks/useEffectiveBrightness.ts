import { useDisplayStore } from "@/stores/displayStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSmartBrightnessStore } from "@/stores/smartBrightnessStore";

/**
 * The brightness actually shown on a display right now.
 *
 * When smart brightness is running it owns the brightness value and animates
 * it per display; otherwise the mode's saved brightness is used. Other color
 * parameters always come from the saved mode config.
 */
export function useEffectiveBrightness(
  displayId: string | null | undefined,
  baseBrightness: number,
): number {
  const smartEnabled = useSettingsStore((state) => state.smartBrightness);
  const eyeCareEnabled = useDisplayStore((state) => state.enabled);
  const applied = useSmartBrightnessStore((state) =>
    displayId ? state.metrics[displayId]?.appliedBrightness : undefined,
  );

  if (!smartEnabled || !eyeCareEnabled || applied == null) {
    return baseBrightness;
  }
  return Math.min(100, Math.max(0, applied));
}
