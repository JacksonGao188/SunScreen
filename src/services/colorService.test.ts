import { describe, expect, it } from "vitest";
import {
  channelGains,
  kelvinToRgb,
  previewFilter,
  temperatureGains,
} from "./colorService";
import { DEFAULT_COLOR_CONFIG, type ColorConfig } from "@/types";

describe("colorService", () => {
  it("treats 6500K as neutral white", () => {
    expect(temperatureGains(6500)).toEqual([1, 1, 1]);
  });

  it("produces a warm white point below 6500K", () => {
    const [r, g, b] = temperatureGains(2500);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(b).toBeLessThan(0.6);
  });

  it("produces a cool white point above 6500K", () => {
    const [r, , b] = temperatureGains(9000);
    expect(r).toBeLessThan(b);
    expect(b).toBeGreaterThan(0.95);
  });

  it("keeps kelvin channels in range for extreme values", () => {
    for (const kelvin of [1000, 1800, 6500, 10000, 40000]) {
      const rgb = kelvinToRgb(kelvin);
      for (const value of rgb) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });

  it("applies manual RGB gains", () => {
    const config: ColorConfig = {
      ...DEFAULT_COLOR_CONFIG,
      red: 50,
      blue: 0,
    };
    const [r, g, b] = channelGains(config);
    expect(r).toBeCloseTo(0.5, 5);
    expect(g).toBeCloseTo(1, 5);
    expect(b).toBeCloseTo(0, 5);
  });

  it("builds a CSS filter with brightness and contrast", () => {
    const filter = previewFilter({ ...DEFAULT_COLOR_CONFIG, brightness: 50 });
    expect(filter).toContain("brightness(0.500)");
    expect(filter).toContain("contrast(1.000)");
  });
});
