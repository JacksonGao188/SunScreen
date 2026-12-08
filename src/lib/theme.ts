import type { ThemeMode } from "@/types";

const THEME_KEY = "sunscreen-theme";
const THEME_COLOR_KEY = "sunscreen-theme-color";

/** Accent color used by the built-in palette (SunScreen's warm amber). */
export const DEFAULT_THEME_COLOR = "#F4A65D";

export interface ThemeColorOption {
  id: string;
  hex: string;
  labelKey: string;
}

/** Eight hand-picked accent colors that work in both light and dark themes. */
export const THEME_COLOR_OPTIONS: ThemeColorOption[] = [
  { id: "amber", hex: "#F4A65D", labelKey: "settings.themeColorAmber" },
  { id: "ruby", hex: "#EF4444", labelKey: "settings.themeColorRuby" },
  { id: "rose", hex: "#FB7185", labelKey: "settings.themeColorRose" },
  { id: "violet", hex: "#A78BFA", labelKey: "settings.themeColorViolet" },
  { id: "indigo", hex: "#6366F1", labelKey: "settings.themeColorIndigo" },
  { id: "ocean", hex: "#5B9CF9", labelKey: "settings.themeColorOcean" },
  { id: "cyan", hex: "#22D3EE", labelKey: "settings.themeColorCyan" },
  { id: "emerald", hex: "#34D399", labelKey: "settings.themeColorEmerald" },
];

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

/**
 * Accepts `#rrggbb`, `rrggbb`, `#rgb` or `rgb` and returns an uppercase
 * `#RRGGBB` string, or null when the value is not a valid color.
 */
export function normalizeHexColor(value: string): string | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const digits =
    match[1].length === 3
      ? match[1]
          .split("")
          .map((char) => char + char)
          .join("")
      : match[1];
  return `#${digits.toUpperCase()}`;
}

function hexToRgb(hex: string): RgbColor {
  const normalized = normalizeHexColor(hex) ?? DEFAULT_THEME_COLOR;
  const int = Number.parseInt(normalized.slice(1), 16);
  return {
    r: (int >> 16) & 0xff,
    g: (int >> 8) & 0xff,
    b: int & 0xff,
  };
}

export function hexToHsl(hex: string): HslColor {
  const { r, g, b } = hexToRgb(hex);
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  const lightness = (max + min) / 2;

  let hue = 0;
  let saturation = 0;
  if (delta !== 0) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1));
    switch (max) {
      case red:
        hue = ((green - blue) / delta) % 6;
        break;
      case green:
        hue = (blue - red) / delta + 2;
        break;
      default:
        hue = (red - green) / delta + 4;
        break;
    }
    hue *= 60;
    if (hue < 0) hue += 360;
  }

  return {
    h: Math.round(hue),
    s: Math.round(saturation * 100),
    l: Math.round(lightness * 100),
  };
}

function hslToRgb(h: number, s: number, l: number): RgbColor {
  const saturation = s / 100;
  const lightness = l / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const sector = h / 60;
  const x = chroma * (1 - Math.abs((sector % 2) - 1));
  let red = 0;
  let green = 0;
  let blue = 0;
  if (sector < 1) [red, green, blue] = [chroma, x, 0];
  else if (sector < 2) [red, green, blue] = [x, chroma, 0];
  else if (sector < 3) [red, green, blue] = [0, chroma, x];
  else if (sector < 4) [red, green, blue] = [0, x, chroma];
  else if (sector < 5) [red, green, blue] = [x, 0, chroma];
  else [red, green, blue] = [chroma, 0, x];
  const offset = lightness - chroma / 2;
  return {
    r: Math.round((red + offset) * 255),
    g: Math.round((green + offset) * 255),
    b: Math.round((blue + offset) * 255),
  };
}

function linearizeChannel(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045
    ? value / 12.92
    : ((value + 0.055) / 1.055) ** 2.4;
}

function luminanceOf(rgb: RgbColor): number {
  return (
    0.2126 * linearizeChannel(rgb.r) +
    0.7152 * linearizeChannel(rgb.g) +
    0.0722 * linearizeChannel(rgb.b)
  );
}

function relativeLuminance(hex: string): number {
  return luminanceOf(hexToRgb(hex));
}

/**
 * Picks the text color (dark ink or white) with the higher contrast against the
 * given accent, so buttons stay legible for any custom color.
 */
export function contrastTextColor(hex: string): string {
  const light = relativeLuminance(hex);
  const withWhite = 1.05 / (light + 0.05);
  const withInk = (light + 0.05) / (0.0115 + 0.05);
  return withInk >= withWhite ? "#171B25" : "#FFFFFF";
}

/** CSS variables shared by buttons, rings, charts and glow effects. */
export function applyThemeColor(hex: string) {
  const color = normalizeHexColor(hex) ?? DEFAULT_THEME_COLOR;
  const { h, s, l } = hexToHsl(color);
  const root = document.documentElement;
  const dark = root.classList.contains("dark");

  // Keep custom colors legible: a near-black accent disappears on the dark
  // canvas, and a near-white one on the light canvas. Clamp only the
  // lightness; every built-in color already sits inside these ranges.
  const usableLight = dark
    ? Math.min(84, Math.max(45, l))
    : Math.min(66, Math.max(24, l));

  root.style.setProperty("--primary", `${h} ${s}% ${usableLight}%`);
  root.style.setProperty("--ring", `${h} ${s}% ${usableLight}%`);
  // Charts need a little more depth on pale backgrounds, mirroring the
  // built-in light/dark chart accents.
  const chartLight = dark ? usableLight : Math.max(28, usableLight - 24);
  root.style.setProperty("--chart-primary", `hsl(${h} ${s}% ${chartLight}%)`);
  const foregroundIsLight =
    luminanceOf(hslToRgb(h, s, usableLight)) <= 0.2;
  root.style.setProperty(
    "--primary-foreground",
    foregroundIsLight ? "0 0% 100%" : "223 30% 9%",
  );

  try {
    localStorage.setItem(THEME_COLOR_KEY, color);
  } catch {
    // Storage can be unavailable; the in-memory color still works.
  }
}

export function resolveDark(theme: ThemeMode): boolean {
  if (theme === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  return theme === "dark";
}

export function applyTheme(theme: ThemeMode) {
  document.documentElement.classList.toggle("dark", resolveDark(theme));
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage can be unavailable; the in-memory theme still works.
  }
}

/** Applies light/dark mode and the accent color together. */
export function applyAppearance(theme: ThemeMode, themeColor: string) {
  applyTheme(theme);
  applyThemeColor(themeColor);
}

export function watchSystemTheme(onChange: () => void): () => void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const handler = () => onChange();
  media.addEventListener("change", handler);
  return () => media.removeEventListener("change", handler);
}
