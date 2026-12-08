import { describe, expect, it } from "vitest";
import { displaySupportsControl } from "./display";
import type { DisplayCapabilities } from "@/types";

const base: DisplayCapabilities = {
  hardwareBrightness: false,
  softwareBrightness: true,
  colorTemperature: true,
  rgb: true,
  gamma: true,
  saturation: true,
  contrast: true,
  externalDisplayControl: true,
  multiDisplay: true,
  backgroundRun: true,
  systemWide: true,
  softwareOnly: true,
};

describe("displaySupportsControl", () => {
  it("accepts a software-controlled display", () => {
    expect(displaySupportsControl(base)).toBe(true);
  });

  it("rejects Sidecar/AirPlay virtual displays", () => {
    expect(
      displaySupportsControl({
        ...base,
        softwareBrightness: false,
        colorTemperature: false,
        rgb: false,
        gamma: false,
        saturation: false,
        contrast: false,
      }),
    ).toBe(false);
  });

  it("fails closed when capabilities are unavailable", () => {
    expect(displaySupportsControl(undefined)).toBe(false);
  });
});
