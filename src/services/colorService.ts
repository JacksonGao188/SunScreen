import type { ColorConfig } from "@/types";

/** Approximate black-body color for a Kelvin temperature (0..1 per channel). */
export function kelvinToRgb(kelvin: number): [number, number, number] {
  const t = Math.min(40000, Math.max(1000, kelvin)) / 100;
  let red: number;
  let green: number;
  let blue: number;

  if (t <= 66) {
    red = 255;
    green = 99.4708025861 * Math.log(t) - 161.1195681661;
  } else {
    red = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    green = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  }

  if (t >= 66) {
    blue = 255;
  } else if (t <= 19) {
    blue = 0;
  } else {
    blue = 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  }

  return [
    Math.min(1, Math.max(0, red / 255)),
    Math.min(1, Math.max(0, green / 255)),
    Math.min(1, Math.max(0, blue / 255)),
  ];
}

/** Per-channel multipliers relative to 6500K (neutral white). */
export function temperatureGains(kelvin: number): [number, number, number] {
  const neutral = kelvinToRgb(6500);
  const target = kelvinToRgb(kelvin);
  return [0, 1, 2].map((i) =>
    Math.min(1, Math.max(0, target[i] / neutral[i])),
  ) as [number, number, number];
}

export function channelGains(
  config: ColorConfig,
): [number, number, number] {
  const temp = temperatureGains(config.colorTemperature);
  const sat = Math.max(0, config.saturation / 100);
  const applySat = (gain: number) => 1 - (1 - gain) * sat;
  return [
    applySat(temp[0]) * (config.red / 100),
    applySat(temp[1]) * (config.green / 100),
    applySat(temp[2]) * (config.blue / 100),
  ];
}

/** CSS color used as a multiply overlay in the app preview. */
export function previewTint(config: ColorConfig): string {
  const [r, g, b] = channelGains(config);
  return `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`;
}

/** CSS filter approximating the native transform. */
export function previewFilter(config: ColorConfig): string {
  const brightness = Math.min(1.5, Math.max(0, config.brightness / 100));
  const contrast = Math.min(2, Math.max(0.2, config.contrast));
  // Saturation is intentionally not mapped to CSS `saturate()`: the native
  // implementation is a per-channel white-point approximation, not true
  // desaturation, and the preview must not claim more than the platform does.
  return `brightness(${brightness.toFixed(3)}) contrast(${contrast.toFixed(3)})`;
}

/** Full CSS filter for the iPadOS in-app-only mode (true app-level effect). */
export function inAppFilter(config: ColorConfig): string {
  const brightness = Math.min(1.5, Math.max(0, config.brightness / 100));
  const saturation = Math.min(2, Math.max(0, config.saturation / 100));
  const contrast = Math.min(2, Math.max(0.2, config.contrast));
  return `brightness(${brightness.toFixed(3)}) saturate(${saturation.toFixed(3)}) contrast(${contrast.toFixed(3)})`;
}

/** The color of the sun disc representing the current white point. */
export function temperatureColor(kelvin: number): string {
  const [r, g, b] = kelvinToRgb(kelvin);
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
}
