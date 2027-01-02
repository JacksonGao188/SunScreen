import { describe, expect, it } from "vitest";
import {
  BREAK_DURATION_OPTIONS,
  breakDurationIndex,
  breakDurationSeconds,
  formatBreakDuration,
  normalizeBreakSeconds,
  parseBreakDurationInput,
} from "./breakDuration";

describe("breakDuration", () => {
  it("offers 20s, 40s and whole minutes up to 20 minutes", () => {
    expect(BREAK_DURATION_OPTIONS.slice(0, 5)).toEqual([20, 40, 60, 120, 180]);
    expect(BREAK_DURATION_OPTIONS).toHaveLength(22);
    expect(BREAK_DURATION_OPTIONS.at(-1)).toBe(1200);
    expect(BREAK_DURATION_OPTIONS.every((value) => value >= 60 ? value % 60 === 0 : true)).toBe(true);
  });

  it("normalizes stored values to the nearest supported option", () => {
    expect(normalizeBreakSeconds(20)).toBe(20);
    expect(normalizeBreakSeconds(40)).toBe(40);
    expect(normalizeBreakSeconds(60)).toBe(60);
    expect(normalizeBreakSeconds(30)).toBe(40);
    expect(normalizeBreakSeconds(80)).toBe(60);
    expect(normalizeBreakSeconds(90)).toBe(120);
    expect(normalizeBreakSeconds(5)).toBe(20);
    expect(normalizeBreakSeconds(5000)).toBe(1200);
    expect(normalizeBreakSeconds(Number.NaN)).toBe(60);
  });

  it("maps between seconds and slider indices", () => {
    expect(breakDurationIndex(20)).toBe(0);
    expect(breakDurationIndex(40)).toBe(1);
    expect(breakDurationIndex(60)).toBe(2);
    expect(breakDurationIndex(300)).toBe(6);
    expect(breakDurationIndex(1200)).toBe(21);
    expect(breakDurationSeconds(0)).toBe(20);
    expect(breakDurationSeconds(2)).toBe(60);
    expect(breakDurationSeconds(99)).toBe(1200);
  });

  it("shows seconds below one minute and minutes from 60 seconds on", () => {
    expect(formatBreakDuration(20)).toEqual({ value: 20, unit: "seconds" });
    expect(formatBreakDuration(40)).toEqual({ value: 40, unit: "seconds" });
    expect(formatBreakDuration(60)).toEqual({ value: 1, unit: "minutes" });
    expect(formatBreakDuration(120)).toEqual({ value: 2, unit: "minutes" });
    expect(formatBreakDuration(1200)).toEqual({ value: 20, unit: "minutes" });
  });

  it("parses typed input using the currently displayed unit", () => {
    expect(parseBreakDurationInput("60", 20)).toBe(60);
    expect(parseBreakDurationInput("2", 60)).toBe(120);
    expect(parseBreakDurationInput("1,5", 60)).toBe(90);
    expect(parseBreakDurationInput("abc", 60)).toBeNull();
  });
});
