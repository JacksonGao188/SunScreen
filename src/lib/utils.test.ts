import { describe, expect, it } from "vitest";
import { clamp, isTimeWithin, localDateKey } from "./utils";

describe("utils", () => {
  it("clamps values", () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
  });

  it("handles ordinary time windows", () => {
    expect(isTimeWithin(9 * 60, "09:00", "18:00")).toBe(true);
    expect(isTimeWithin(18 * 60, "09:00", "18:00")).toBe(false);
  });

  it("handles windows that cross midnight", () => {
    expect(isTimeWithin(23 * 60, "22:00", "07:00")).toBe(true);
    expect(isTimeWithin(6 * 60 + 59, "22:00", "07:00")).toBe(true);
    expect(isTimeWithin(12 * 60, "22:00", "07:00")).toBe(false);
  });

  it("formats a local date key", () => {
    expect(localDateKey(new Date(2026, 0, 5, 23, 0))).toBe("2026-01-05");
  });
});
