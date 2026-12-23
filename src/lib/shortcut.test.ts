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

  it("keeps Command and Control distinct on macOS", () => {
    expect(normalizeAccelerator("Cmd+Shift+K", true)).toBe(
      normalizeAccelerator("CmdOrCtrl+Shift+K", true),
    );
    expect(normalizeAccelerator("Ctrl+Shift+K", true)).not.toBe(
      normalizeAccelerator("Cmd+Shift+K", true),
    );
    expect(normalizeAccelerator("Ctrl+Shift+K", true)).toBe(
      normalizeAccelerator("control+shift+KeyK", true),
    );
  });

  it("keeps Super distinct from Control on Windows", () => {
    expect(normalizeAccelerator("Ctrl+Shift+K", false)).toBe(
      normalizeAccelerator("CmdOrCtrl+Shift+K", false),
    );
    expect(normalizeAccelerator("Super+Shift+K", false)).not.toBe(
      normalizeAccelerator("Ctrl+Shift+K", false),
    );
    expect(normalizeAccelerator("Super+Shift+K", false)).toBe(
      normalizeAccelerator("super+shift+KeyK", false),
    );
  });
});
