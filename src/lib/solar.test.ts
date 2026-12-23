import { afterEach, describe, expect, it, vi } from "vitest";
import { solarTimes, twilightState } from "./solar";

describe("solar", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns a sunrise before sunset", () => {
    // The assertions below describe Beijing local time; pin the timezone so
    // the test does not depend on the runner's TZ (CI uses UTC).
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(-480);
    const times = solarTimes(new Date(2026, 5, 21, 12), 30.2741, 120.1551);
    expect(times).not.toBeNull();
    expect(times!.sunrise).toBeGreaterThanOrEqual(0);
    expect(times!.sunrise).toBeLessThan(1440);
    expect(times!.sunset).toBeGreaterThan(times!.sunrise);

    expect(times!.sunrise).toBeLessThan(8 * 60);
    expect(times!.sunset).toBeGreaterThan(17 * 60);
  });

  it("refuses impossible coordinates", () => {
    expect(solarTimes(new Date(), 95, 0)).toBeNull();
    expect(solarTimes(new Date(), Number.NaN, 0)).toBeNull();
  });

  it("reports full day at local noon", () => {
    const state = twilightState(
      new Date(2026, 5, 21, 12),
      { sunrise: 360, sunset: 1080 },
      30,
    );
    expect(state.dayFactor).toBe(1);
    expect(state.inTransition).toBe(false);
  });

  it("reports a cross-fade around sunrise", () => {
    const date = new Date(2026, 5, 21, 6, 0);
    const state = twilightState(date, { sunrise: 360, sunset: 1080 }, 30);
    expect(state.inTransition).toBe(true);
    expect(state.dayFactor).toBeGreaterThan(0.3);
    expect(state.dayFactor).toBeLessThan(0.7);
  });

  it("reports night outside the day window", () => {
    const state = twilightState(
      new Date(2026, 5, 21, 23, 30),
      { sunrise: 360, sunset: 1080 },
      30,
    );
    expect(state.dayFactor).toBe(0);
  });
});
