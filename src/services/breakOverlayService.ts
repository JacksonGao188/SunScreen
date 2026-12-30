import { call } from "./backend";

export type BreakOverlayAction = "dismiss" | "skip" | "snooze";

export interface BreakOverlayStatePayload {
  open: boolean;
  phase: "work" | "break";
  remaining: number;
  breakSeconds: number;
}

export const breakOverlayService = {
  /** Opens one fullscreen reminder window per connected monitor. */
  open(remaining: number, breakSeconds: number): Promise<number> {
    return call<number>("open_break_overlay_windows", {
      remaining,
      breakSeconds,
    });
  },

  /** Closes every fullscreen reminder window. */
  close(): Promise<void> {
    return call("close_break_overlay_windows");
  },
};
