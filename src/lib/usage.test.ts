import { describe, expect, it } from "vitest";
import { localDayRange, usageOverlapSeconds } from "./usage";

describe("usageOverlapSeconds", () => {
  it("splits a chunk that crosses midnight between two days", () => {
    const firstDay = new Date(2026, 11, 20, 0, 0, 0);
    const secondDay = new Date(2026, 11, 21, 0, 0, 0);
    const log = {
      startedAt: new Date(2026, 11, 20, 23, 58, 0).toISOString(),
      endedAt: new Date(2026, 11, 21, 0, 3, 0).toISOString(),
      duration: 300,
    };
    const day1 = localDayRange(firstDay);
    const day2 = localDayRange(secondDay);

    expect(usageOverlapSeconds(log, day1.start, day1.end)).toBe(120);
    expect(usageOverlapSeconds(log, day2.start, day2.end)).toBe(180);
  });

  it("never credits more than 24 hours to a full day", () => {
    const day = localDayRange(new Date(2026, 11, 20, 12, 0, 0));
    const chunk = 310;
    const logs = [];
    // 24h of continuous 5m10s chunks starting slightly before midnight.
    for (
      let start = day.start - 4 * 60_000;
      start < day.end + 4 * 60_000;
      start += chunk * 1000
    ) {
      logs.push({
        startedAt: new Date(start).toISOString(),
        endedAt: new Date(start + chunk * 1000).toISOString(),
        duration: chunk,
      });
    }
    const total = logs.reduce(
      (sum, log) => sum + usageOverlapSeconds(log, day.start, day.end),
      0,
    );
    expect(total).toBe(24 * 3600);
  });

  it("falls back to duration when timestamps are invalid", () => {
    const day = localDayRange(new Date(2026, 11, 20, 12, 0, 0));
    const log = {
      startedAt: new Date(2026, 11, 20, 10, 0, 0).toISOString(),
      endedAt: "not-a-date",
      duration: 30,
    };
    expect(usageOverlapSeconds(log, day.start, day.end)).toBe(30);
  });
});
