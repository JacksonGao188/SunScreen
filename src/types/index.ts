export type ThemeMode = "dark" | "light" | "system";
export type Language =
  | "zh-CN"
  | "en-US"
  | "hi-IN"
  | "es-ES"
  | "ar-SA"
  | "fr-FR"
  | "bn-BD"
  | "pt-BR"
  | "id-ID"
  | "ur-PK"
  | "ru-RU"
  | "de-DE"
  | "ja-JP"
  | "pcm-NG"
  | "ar-EG"
  | "mr-IN"
  | "vi-VN"
  | "te-IN"
  | "sw-KE"
  | "ha-NG"
  | "ko-KR"
  | "zh-TW";

export interface LanguageOption {
  code: Language;
  label: string;
  english: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: "zh-CN", label: "简体中文", english: "Chinese (Simplified)" },
  { code: "zh-TW", label: "繁體中文", english: "Chinese (Traditional)" },
  { code: "en-US", label: "English", english: "English" },
  { code: "hi-IN", label: "हिन्दी", english: "Hindi" },
  { code: "es-ES", label: "Español", english: "Spanish" },
  { code: "ar-SA", label: "العربية", english: "Standard Arabic" },
  { code: "fr-FR", label: "Français", english: "French" },
  { code: "bn-BD", label: "বাংলা", english: "Bengali" },
  { code: "pt-BR", label: "Português", english: "Portuguese" },
  { code: "id-ID", label: "Bahasa Indonesia", english: "Indonesian" },
  { code: "ur-PK", label: "اردو", english: "Urdu" },
  { code: "ru-RU", label: "Русский", english: "Russian" },
  { code: "de-DE", label: "Deutsch", english: "German" },
  { code: "ja-JP", label: "日本語", english: "Japanese" },
  { code: "pcm-NG", label: "Naijá", english: "Nigerian Pidgin" },
  { code: "ar-EG", label: "العربية المصرية", english: "Egyptian Arabic" },
  { code: "mr-IN", label: "मराठी", english: "Marathi" },
  { code: "vi-VN", label: "Tiếng Việt", english: "Vietnamese" },
  { code: "te-IN", label: "తెలుగు", english: "Telugu" },
  { code: "sw-KE", label: "Kiswahili", english: "Swahili" },
  { code: "ha-NG", label: "Hausa", english: "Hausa" },
  { code: "ko-KR", label: "한국어", english: "Korean" },
];

export const RTL_LANGUAGES: Language[] = ["ar-SA", "ar-EG", "ur-PK"];

export function isRtlLanguage(language: Language): boolean {
  return RTL_LANGUAGES.includes(language);
}
export type DisplayType = "builtin" | "external";

export interface Resolution {
  width: number;
  height: number;
}

export interface DisplayCapabilities {
  hardwareBrightness: boolean;
  softwareBrightness: boolean;
  colorTemperature: boolean;
  rgb: boolean;
  gamma: boolean;
  saturation: boolean;
  contrast: boolean;
  externalDisplayControl: boolean;
  multiDisplay: boolean;
  backgroundRun: boolean;
  systemWide: boolean;
  softwareOnly: boolean;
  notes?: string[];
}

export interface DisplayInfo {
  id: string;
  platformId: string;
  name: string;
  model: string;
  displayType: DisplayType;
  isPrimary: boolean;
  resolution: Resolution;
  refreshRate: number;
  scaleFactor: number;
  capabilities: DisplayCapabilities;
  connected: boolean;
}

export interface ColorConfig {
  brightness: number;
  colorTemperature: number;
  red: number;
  green: number;
  blue: number;
  gamma: number;
  saturation: number;
  contrast: number;
}

export interface DisplaySettings extends ColorConfig {
  displayId: string;
  updatedAt: string;
}

export interface Preset {
  id: string;
  name: string;
  description: string;
  icon: string;
  config: ColorConfig;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Schedule {
  id: string;
  name: string;
  presetId: string | null;
  startTime: string;
  endTime: string;
  weekdays: number[];
  enabled: boolean;
  createdAt: string;
}

export interface UsageLog {
  id: string;
  mode: string;
  startedAt: string;
  endedAt: string;
  duration: number;
}

export interface AppInfo {
  name: string;
  version: string;
  bundleId: string;
  platform: string;
  arch: string;
  databasePath: string;
  localOnly: boolean;
  supportsLocation: boolean;
  supportsScreenSampling: boolean;
}

/**
 * Aggregate light/dark statistics from a downscaled display capture.
 * Ratios are 0..1. No pixel data leaves the Rust core.
 */
export interface ScreenSample {
  whiteRatio: number;
  blackRatio: number;
  meanLuminance: number;
  highlightRatio: number;
  contrast: number;
  sampleCount: number;
}

export interface SmartBrightnessMetrics {
  displayId: string;
  whiteRatio: number;
  blackRatio: number;
  baseBrightness: number;
  targetBrightness: number;
  appliedBrightness: number;
  score: number;
  updatedAt: number;
}

export interface RecoveryState {
  id: string;
  displayId: string;
  originalState: string;
  appliedState: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShortcutDef {
  action: ShortcutAction;
  accelerator: string;
  enabled: boolean;
}

export type ShortcutAction =
  | "toggle_eye_care"
  | "next_preset"
  | "brightness_up"
  | "brightness_down"
  | "temperature_up"
  | "temperature_down"
  | "reset_all_displays";

export interface ShortcutResult {
  action: string;
  accelerator: string;
  success: boolean;
  error: string | null;
}

export interface ImportSummary {
  presetsImported: number;
  schedulesImported: number;
  settingsImported: number;
  displaySettingsImported: number;
}

export interface AppErrorShape {
  code: string;
  message: string;
}

export interface ReminderSettings {
  enabled: boolean;
  workMinutes: number;
  breakSeconds: number;
  notify: boolean;
  sound: boolean;
  fullscreen: boolean;
}

export interface AutoSettings {
  enabled: boolean;
  tasksEnabled: boolean;
  sunEnabled: boolean;
  latitude: number | null;
  longitude: number | null;
  locationLabel: string;
  transitionMinutes: number;
  dayPresetId: string;
  nightPresetId: string;
}

export interface LocationPoint {
  latitude: number;
  longitude: number;
  label: string;
}

export const MIN_COLOR_TEMPERATURE = 1800;
export const MAX_COLOR_TEMPERATURE = 10000;
export const MIN_GAMMA = 0.5;
export const MAX_GAMMA = 3;
export const MIN_CONTRAST = 0.5;
export const MAX_CONTRAST = 2;
export const MIN_SATURATION = 0;
export const MAX_SATURATION = 200;

export const DEFAULT_COLOR_CONFIG: ColorConfig = {
  brightness: 100,
  colorTemperature: 6500,
  red: 100,
  green: 100,
  blue: 100,
  gamma: 2.2,
  saturation: 100,
  contrast: 1,
};

export const SYSTEM_PRESET_IDS = [
  "sys-day",
  "sys-warm",
  "sys-night",
  "sys-reading",
  "sys-coding",
  "sys-design",
  "sys-movie",
  "sys-sleep",
] as const;

export const TEMPERATURE_PRESETS = [
  { kelvin: 2500, key: "veryWarm" },
  { kelvin: 3500, key: "warm" },
  { kelvin: 4500, key: "soft" },
  { kelvin: 5500, key: "natural" },
  { kelvin: 6500, key: "daylight" },
  { kelvin: 7500, key: "cool" },
  { kelvin: 9000, key: "veryCool" },
] as const;

export const DEFAULT_SHORTCUTS: ShortcutDef[] = [
  { action: "toggle_eye_care", accelerator: "CmdOrCtrl+Shift+E", enabled: true },
  { action: "next_preset", accelerator: "CmdOrCtrl+Shift+P", enabled: true },
  { action: "brightness_up", accelerator: "CmdOrCtrl+Shift+Equal", enabled: true },
  { action: "brightness_down", accelerator: "CmdOrCtrl+Shift+Minus", enabled: true },
  { action: "temperature_up", accelerator: "CmdOrCtrl+Shift+BracketRight", enabled: true },
  { action: "temperature_down", accelerator: "CmdOrCtrl+Shift+BracketLeft", enabled: true },
  { action: "reset_all_displays", accelerator: "CmdOrCtrl+Shift+R", enabled: true },
];

/** Break duration bounds: 20 seconds (minimum) up to 20 minutes (maximum). */
export const MIN_BREAK_SECONDS = 20;
export const MAX_BREAK_SECONDS = 20 * 60;

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: false,
  workMinutes: 20,
  breakSeconds: 60,
  notify: true,
  sound: true,
  fullscreen: false,
};

export interface SettingsSnapshot {
  theme: ThemeMode;
  themeColor: string;
  language: Language;
  minimizeToTray: boolean;
  startAtLogin: boolean;
  autoRestore: boolean;
  reminder: ReminderSettings;
  auto: AutoSettings;
  shortcuts: ShortcutDef[];
  usageRecording: boolean;
  smartBrightness: boolean;
  smartBrightnessStrength: number;
  smartBrightnessMin: number;
  smartBrightnessMax: number;
}

export const DEFAULT_SETTINGS: SettingsSnapshot = {
  theme: "dark",
  themeColor: "#F4A65D",
  language: "zh-CN",
  minimizeToTray: true,
  startAtLogin: false,
  autoRestore: true,
  reminder: DEFAULT_REMINDER_SETTINGS,
  auto: {
    enabled: false,
    tasksEnabled: true,
    sunEnabled: false,
    latitude: null,
    longitude: null,
    locationLabel: "",
    transitionMinutes: 30,
    dayPresetId: "sys-day",
    nightPresetId: "sys-sleep",
  },
  shortcuts: DEFAULT_SHORTCUTS,
  usageRecording: true,
  smartBrightness: false,
  smartBrightnessStrength: 5,
  smartBrightnessMin: 0,
  smartBrightnessMax: 100,
};

export function isSameConfig(a: ColorConfig, b: ColorConfig): boolean {
  return (
    Math.abs(a.brightness - b.brightness) < 0.5 &&
    Math.abs(a.colorTemperature - b.colorTemperature) < 1 &&
    Math.abs(a.red - b.red) < 0.5 &&
    Math.abs(a.green - b.green) < 0.5 &&
    Math.abs(a.blue - b.blue) < 0.5 &&
    Math.abs(a.gamma - b.gamma) < 0.01 &&
    Math.abs(a.saturation - b.saturation) < 0.5 &&
    Math.abs(a.contrast - b.contrast) < 0.01
  );
}

export function clampConfig(config: ColorConfig): ColorConfig {
  return {
    brightness: Math.min(100, Math.max(0, config.brightness)),
    colorTemperature: Math.min(
      MAX_COLOR_TEMPERATURE,
      Math.max(MIN_COLOR_TEMPERATURE, Math.round(config.colorTemperature)),
    ),
    red: Math.min(100, Math.max(0, config.red)),
    green: Math.min(100, Math.max(0, config.green)),
    blue: Math.min(100, Math.max(0, config.blue)),
    gamma: Math.min(MAX_GAMMA, Math.max(MIN_GAMMA, config.gamma)),
    saturation: Math.min(MAX_SATURATION, Math.max(MIN_SATURATION, config.saturation)),
    contrast: Math.min(MAX_CONTRAST, Math.max(MIN_CONTRAST, config.contrast)),
  };
}
