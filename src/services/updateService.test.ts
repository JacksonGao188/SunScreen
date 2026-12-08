import { describe, expect, it } from "vitest";
import { isNewerVersion, storefrontCandidates } from "./updateService";

describe("updateService", () => {
  describe("isNewerVersion", () => {
    it("detects a newer patch, minor and major version", () => {
      expect(isNewerVersion("1.2.1", "1.2.0")).toBe(true);
      expect(isNewerVersion("1.3", "1.2.9")).toBe(true);
      expect(isNewerVersion("2", "1.9.9")).toBe(true);
    });

    it("treats missing segments as zero", () => {
      expect(isNewerVersion("1.0", "1.0.0")).toBe(false);
      expect(isNewerVersion("1.0.1", "1.0")).toBe(true);
    });

    it("does not report older or equal versions", () => {
      expect(isNewerVersion("1.1.9", "1.2.0")).toBe(false);
      expect(isNewerVersion("1.0.0", "1.0.0")).toBe(false);
    });
  });

  describe("storefrontCandidates", () => {
    it("tries the preferred storefront first, then US and China", () => {
      expect(storefrontCandidates("zh-CN")).toEqual(["cn", "us"]);
      expect(storefrontCandidates("en-US")).toEqual(["us", "cn"]);
      expect(storefrontCandidates("de-DE")).toEqual(["de", "us", "cn"]);
    });

    it("falls back to US for unknown languages", () => {
      expect(storefrontCandidates("xx-XX")).toEqual(["us", "cn"]);
    });
  });
});
