import { afterEach, describe, expect, it, vi } from "vitest";
import { markUpdateChecked, shouldAutoCheck } from "./updateService";

function stubStorage(initial?: string) {
  const store = new Map<string, string>();
  if (initial !== undefined) store.set("sunscreen:last-update-check", initial);
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
  });
  return store;
}

describe("updateService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("checks automatically when no previous check was recorded", () => {
    stubStorage();
    expect(shouldAutoCheck(1_000)).toBe(true);
  });

  it("skips automatic checks within a day of the last check", () => {
    stubStorage("1000");
    expect(shouldAutoCheck(1_000 + 60_000)).toBe(false);
    expect(shouldAutoCheck(1_000 + 24 * 60 * 60 * 1000)).toBe(true);
  });

  it("records the time of a successful check", () => {
    const store = stubStorage();
    markUpdateChecked(42_000);
    expect(store.get("sunscreen:last-update-check")).toBe("42000");
  });

  it("checks automatically when storage is unavailable", () => {
    vi.stubGlobal("window", undefined);
    expect(shouldAutoCheck()).toBe(true);
  });
});
