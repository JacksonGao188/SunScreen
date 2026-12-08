import { describe, expect, it } from "vitest";
import { contrastTextColor, hexToHsl, normalizeHexColor } from "./theme";

describe("theme color", () => {
  it("normalizes hex colors", () => {
    expect(normalizeHexColor("#f4a65d")).toBe("#F4A65D");
    expect(normalizeHexColor("f4a65d")).toBe("#F4A65D");
    expect(normalizeHexColor("#abc")).toBe("#AABBCC");
    expect(normalizeHexColor("#12345")).toBeNull();
    expect(normalizeHexColor("tomato")).toBeNull();
  });

  it("converts hex to hsl", () => {
    expect(hexToHsl("#FF0000")).toEqual({ h: 0, s: 100, l: 50 });
    expect(hexToHsl("#FFFFFF")).toEqual({ h: 0, s: 0, l: 100 });
    expect(hexToHsl("#000000")).toEqual({ h: 0, s: 0, l: 0 });
  });

  it("picks a readable foreground for accents", () => {
    expect(contrastTextColor("#F4A65D")).toBe("#171B25");
    expect(contrastTextColor("#1D4ED8")).toBe("#FFFFFF");
  });
});
