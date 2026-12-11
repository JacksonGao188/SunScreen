import { clamp } from "./utils";
import type { ColorConfig, ScreenSample, SmartBrightnessMetrics } from "@/types";

/** How often the screen is sampled while smart brightness is enabled. */
export const SMART_BRIGHTNESS_INTERVAL_MS = 1500;

/** Duration of the visible ease-out between two brightness targets. */
export const BRIGHTNESS_TRANSITION_MS = 500;

/** Interval between transition frames (~25 fps). */
export const TRANSITION_STEP_MS = 40;

/**
 * Composite comfort score:
 *
 *   S = 0.4·L + 0.3·W + 0.2·H + 0.1·C
 *
 * L = mean luminance, W = light/white-area ratio, H = highlight ratio,
 * C = normalised RMS contrast. All inputs are 0..1, so S is 0..1.
 */
export const SCORE_LUMINANCE_WEIGHT = 0.4;
export const SCORE_LIGHT_WEIGHT = 0.3;
export const SCORE_HIGHLIGHT_WEIGHT = 0.2;
export const SCORE_CONTRAST_WEIGHT = 0.1;

/** Scores below this leave brightness untouched. */
export const DIM_START_SCORE = 0.12;
/** Scores at or above this reach the maximum dimming. */
export const DIM_END_SCORE = 0.75;
/** User-facing adjustment strength range. */
export const MIN_STRENGTH = 0;
export const MAX_STRENGTH = 10;
export const DEFAULT_STRENGTH = 5;

/**
 * Hysteresis: only re-adjust when the score or the resulting brightness has
 * moved enough that the change would actually be visible.
 */
export const SCORE_DEBOUNCE = 0.03;
export const BRIGHTNESS_DEBOUNCE = 2;

export const DEFAULT_MIN_BRIGHTNESS = 0;
export const DEFAULT_MAX_BRIGHTNESS = 100;

export interface BrightnessBounds {
  min: number;
  max: number;
}

export const DEFAULT_BRIGHTNESS_BOUNDS: BrightnessBounds = {
  min: DEFAULT_MIN_BRIGHTNESS,
  max: DEFAULT_MAX_BRIGHTNESS,
};

/** Smooth 0→1 ramp; used to avoid abrupt dimming as the score crosses a line. */
export function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge0 === edge1) return value >= edge1 ? 1 : 0;
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Composite comfort score for one captured frame. */
export function comfortScore(sample: ScreenSample): number {
  return clamp(
    SCORE_LUMINANCE_WEIGHT * sample.meanLuminance +
      SCORE_LIGHT_WEIGHT * sample.whiteRatio +
      SCORE_HIGHLIGHT_WEIGHT * sample.highlightRatio +
      SCORE_CONTRAST_WEIGHT * sample.contrast,
    0,
    1,
  );
}

function normalizeBounds(bounds: BrightnessBounds): BrightnessBounds {
  const low = clamp(bounds.min, 0, 100);
  const high = clamp(bounds.max, 0, 100);
  return { min: Math.min(low, high), max: Math.max(low, high) };
}

/**
 * Brightness target for one sample.
 *
 * Smart brightness only ever reduces the current mode's brightness, then
 * clamps the result into the user's min/max range. A dim night preset
 * therefore stays dim, while the user's bounds still have the final say.
 */
/**
 * Dimming amount for a score at a given strength.
 *
 * The ceiling grows monotonically across all 0–10 levels (no saturation), and
 * the floor keeps very dark screens slightly dimmed instead of snapping all
 * the way back to the mode brightness. Every level therefore changes the
 * result; the higher levels make smaller incremental steps.
 */
export function adjustmentDim(score: number, strength: number): number {
  const level = Math.round(clamp(strength, MIN_STRENGTH, MAX_STRENGTH));
  if (level === 0) return 0;
  const floor = 0.01 * level;
  // level 1 → 14.4%, level 5 → 60%, level 10 → 90%; strictly increasing.
  const ceiling = 0.15 * level - 0.006 * level * level;
  const t = smoothstep(DIM_START_SCORE, DIM_END_SCORE, score);
  return clamp(floor + (ceiling - floor) * t, 0, 0.95);
}

export function targetBrightness(
  baseBrightness: number,
  sample: ScreenSample,
  bounds: BrightnessBounds = DEFAULT_BRIGHTNESS_BOUNDS,
  strength: number = DEFAULT_STRENGTH,
): number {
  const base = clamp(baseBrightness, 0, 100);
  const { min, max } = normalizeBounds(bounds);
  const upper = Math.min(max, base);
  const lower = Math.min(min, upper);

  if (sample.sampleCount <= 0) {
    return Math.round(clamp(base, lower, upper) * 10) / 10;
  }

  const dim = adjustmentDim(comfortScore(sample), strength);
  // Keep one decimal so every strength step produces a real, if subtle,
  // change on the display instead of rounding to the same integer.
  return Math.round(clamp(base * (1 - dim), lower, upper) * 10) / 10;
}

/**
 * Overlays the brightness that smart brightness currently has on screen onto a
 * saved display configuration.
 *
 * Recovery paths (wake, display changes, the periodic heartbeat) replay the
 * saved preset. Replaying the raw base brightness would visibly undo the
 * dimming, and the sampler's debounce will not put it back until the on-screen
 * content changes, so the effective value has to be replayed instead.
 *
 * Metrics are ignored when they were measured against a different preset;
 * they become valid again after the next sample.
 */
export function withAppliedBrightness(
  config: ColorConfig,
  metrics: SmartBrightnessMetrics | undefined,
): ColorConfig {
  if (!metrics || !Number.isFinite(metrics.appliedBrightness)) {
    return config;
  }
  if (Math.abs(metrics.baseBrightness - config.brightness) >= 0.5) {
    return config;
  }
  return { ...config, brightness: clamp(metrics.appliedBrightness, 0, 100) };
}

/** Ease-out curve used by the visible transition. */
export function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}
