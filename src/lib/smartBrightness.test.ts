import { describe, expect, it } from "vitest";
import {
  DEFAULT_STRENGTH,
  adjustmentDim,
  comfortScore,
  easeOutCubic,
  smoothstep,
  targetBrightness,
  withAppliedBrightness,
} from "./smartBrightness";
import {
  DEFAULT_COLOR_CONFIG,
  type ScreenSample,
  type SmartBrightnessMetrics,
} from "@/types";

const sample = (overrides: Partial<ScreenSample> = {}): ScreenSample => ({
  whiteRatio: 0.25,
  blackRatio: 0.25,
  meanLuminance: 0.5,
  highlightRatio: 0,
  contrast: 0,
  sampleCount: 16000,
  ...overrides,
});

const whiteScreen = () =>
  sample({
    whiteRatio: 1,
    blackRatio: 0,
    meanLuminance: 1,
    highlightRatio: 1,
    contrast: 0,
  });

const darkScreen = () =>
  sample({
    whiteRatio: 0.01,
    blackRatio: 0.8,
    meanLuminance: 0.05,
    highlightRatio: 0,
    contrast: 0.1,
  });

describe("comfortScore", () => {
  it("uses the 0.4/0.3/0.2/0.1 weights", () => {
    expect(
      comfortScore(
        sample({
          meanLuminance: 0.5,
          whiteRatio: 0.4,
          highlightRatio: 0.2,
          contrast: 0.6,
        }),
      ),
    ).toBeCloseTo(0.2 + 0.12 + 0.04 + 0.06, 6);
  });

  it("scores a white screen much higher than a dark one", () => {
    expect(comfortScore(whiteScreen())).toBeCloseTo(0.9, 6);
    expect(comfortScore(darkScreen())).toBeLessThan(0.1);
  });

  it("stays inside 0..1", () => {
    expect(
      comfortScore(
        sample({
          meanLuminance: 2,
          whiteRatio: 2,
          highlightRatio: 2,
          contrast: 2,
        }),
      ),
    ).toBe(1);
  });
});

describe("adjustmentDim", () => {
  it("does nothing at strength 0", () => {
    expect(adjustmentDim(0.9, 0)).toBe(0);
    expect(adjustmentDim(0.1, 0)).toBe(0);
  });

  it("dims white content more than dark content at the default strength", () => {
    expect(adjustmentDim(0.9, DEFAULT_STRENGTH)).toBeCloseTo(0.6, 6);
    expect(adjustmentDim(0.0, DEFAULT_STRENGTH)).toBeCloseTo(0.05, 6);
  });

  it("grows monotonically across every level without saturating", () => {
    const dims = Array.from({ length: 11 }, (_, level) =>
      adjustmentDim(0.9, level),
    );
    for (let level = 1; level < dims.length; level += 1) {
      expect(dims[level]).toBeGreaterThan(dims[level - 1]);
    }
    expect(adjustmentDim(0.9, 10)).toBeCloseTo(0.9, 6);
    expect(adjustmentDim(0.9, 99)).toBeCloseTo(0.9, 6);
  });
});

describe("targetBrightness", () => {
  it("dims a white screen strongly at the default strength", () => {
    expect(targetBrightness(100, whiteScreen())).toBe(40);
  });

  it("keeps a small dim floor on dark screens instead of bouncing back fully", () => {
    expect(targetBrightness(80, darkScreen())).toBe(76);
  });

  it("slightly dims a neutral mid-gray screen", () => {
    expect(targetBrightness(100, sample())).toBe(86.7);
  });

  it("changes the target at every strength level", () => {
    const whiteTargets = Array.from({ length: 11 }, (_, level) =>
      targetBrightness(100, whiteScreen(), undefined, level),
    );
    const darkTargets = Array.from({ length: 11 }, (_, level) =>
      targetBrightness(100, darkScreen(), undefined, level),
    );
    expect(new Set(whiteTargets).size).toBe(11);
    expect(new Set(darkTargets).size).toBe(11);
  });

  it("does nothing when strength is zero", () => {
    expect(targetBrightness(100, whiteScreen(), undefined, 0)).toBe(100);
  });

  it("never exceeds the mode brightness", () => {
    expect(targetBrightness(40, whiteScreen())).toBeLessThanOrEqual(40);
  });

  it("honours the user's brightness floor and ceiling", () => {
    expect(targetBrightness(100, whiteScreen(), { min: 70, max: 100 })).toBe(70);
    expect(targetBrightness(100, whiteScreen(), { min: 0, max: 35 })).toBe(35);
    expect(targetBrightness(100, whiteScreen(), { min: 80, max: 85 })).toBe(80);
  });

  it("normalises reversed bounds", () => {
    expect(targetBrightness(100, whiteScreen(), { min: 90, max: 20 })).toBe(40);
  });

  it("returns the base brightness when nothing was sampled", () => {
    expect(
      targetBrightness(65, sample({ sampleCount: 0 }), { min: 20, max: 80 }),
    ).toBe(65);
  });

  it("handles a zero base brightness", () => {
    expect(targetBrightness(0, whiteScreen())).toBe(0);
  });
});

describe("withAppliedBrightness", () => {
  const metrics = (
    overrides: Partial<SmartBrightnessMetrics> = {},
  ): SmartBrightnessMetrics => ({
    displayId: "display-1",
    whiteRatio: 0.5,
    blackRatio: 0.1,
    baseBrightness: 100,
    targetBrightness: 80,
    appliedBrightness: 80,
    score: 0.6,
    updatedAt: Date.now(),
    ...overrides,
  });

  it("keeps the saved preset when smart brightness has no metrics", () => {
    expect(withAppliedBrightness(DEFAULT_COLOR_CONFIG, undefined)).toEqual(
      DEFAULT_COLOR_CONFIG,
    );
  });

  it("replays the applied brightness instead of the base brightness", () => {
    expect(withAppliedBrightness(DEFAULT_COLOR_CONFIG, metrics()).brightness).toBe(
      80,
    );
  });

  it("ignores metrics measured against another preset", () => {
    const config = { ...DEFAULT_COLOR_CONFIG, brightness: 55 };
    const stale = metrics({ baseBrightness: 100, appliedBrightness: 80 });
    expect(withAppliedBrightness(config, stale).brightness).toBe(55);
  });

  it("clamps the applied brightness into the valid range", () => {
    expect(
      withAppliedBrightness(DEFAULT_COLOR_CONFIG, metrics({ appliedBrightness: 140 }))
        .brightness,
    ).toBe(100);
    expect(
      withAppliedBrightness(DEFAULT_COLOR_CONFIG, metrics({ appliedBrightness: -5 }))
        .brightness,
    ).toBe(0);
  });

  it("ignores non-finite values", () => {
    expect(
      withAppliedBrightness(
        DEFAULT_COLOR_CONFIG,
        metrics({ appliedBrightness: Number.NaN }),
      ).brightness,
    ).toBe(DEFAULT_COLOR_CONFIG.brightness);
  });
});

describe("smoothstep and easing", () => {
  it("is flat before/after the edges and smooth in between", () => {
    expect(smoothstep(0.2, 0.9, 0.1)).toBe(0);
    expect(smoothstep(0.2, 0.9, 0.5)).toBeGreaterThan(0);
    expect(smoothstep(0.2, 0.9, 1)).toBe(1);
  });

  it("easeOutCubic starts at 0, ends at 1, and moves fast first", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });
});
