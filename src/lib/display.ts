import type { DisplayCapabilities } from "@/types";

/** True when the platform adapter can actually change this display. */
export function displaySupportsControl(
  capabilities: DisplayCapabilities | undefined,
): boolean {
  if (!capabilities) return false;
  return (
    capabilities.hardwareBrightness ||
    capabilities.softwareBrightness ||
    capabilities.colorTemperature ||
    capabilities.rgb ||
    capabilities.gamma ||
    capabilities.saturation ||
    capabilities.contrast
  );
}
