import { describe, expect, it } from "vitest";
import { normalizeAccelerator } from "./shortcut";

describe("normalizeAccelerator", () => {
  it("matches Rust plugin output on macOS", () => {
    expect(normalizeAccelerator("CmdOrCtrl+Shift+E", true)).toBe(
      normalizeAccelerator("super+shift+KeyE", true),
    );
  });

  it("matches Rust plugin output on Windows", () => {
    expect(normalizeAccelerator("CmdOrCtrl+Shift+E", false)).toBe(
      normalizeAccelerator("control+shift+KeyE", false),
    );
  });

  it("does not conflate different keys", () => {
    expect(normalizeAccelerator("CmdOrCtrl+Shift+E", true)).not.toBe(
      normalizeAccelerator("CmdOrCtrl+Shift+P", true),
    );
  });

  it("normalizes arrow aliases", () => {
    expect(normalizeAccelerator("CmdOrCtrl+Up", true)).toBe(
      normalizeAccelerator("super+ArrowUp", true),
    );
  });
});
