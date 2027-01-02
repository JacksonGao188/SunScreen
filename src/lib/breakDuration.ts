import { MAX_BREAK_SECONDS, MIN_BREAK_SECONDS } from "@/types";

/**
 * Supported break durations: 20s and 40s, then whole minutes from 1 to 20.
 *
 * Values of 60 seconds or more are always whole minutes so the UI can switch
 * the unit to minutes once without ever showing fractional minutes or flipping
 * back to seconds while dragging.
 */
export const BREAK_DURATION_OPTIONS: readonly number[] = [
  MIN_BREAK_SECONDS,
  MIN_BREAK_SECONDS * 2,
  ...Array.from(
    { length: Math.floor(MAX_BREAK_SECONDS / 60) },
    (_, index) => (index + 1) * 60,
  ),
];

/** Snaps an arbitrary duration (in seconds) to the nearest supported option. */
export function normalizeBreakSeconds(seconds: number): number {
  const target = Number.isFinite(seconds) ? seconds : 60;
  let nearest = BREAK_DURATION_OPTIONS[0];
  for (const option of BREAK_DURATION_OPTIONS) {
    // Ties round up, matching the usual half-up expectation when typing values.
    if (Math.abs(option - target) <= Math.abs(nearest - target)) {
      nearest = option;
    }
  }
  return nearest;
}

/** Returns the slider index for a stored break duration. */
export function breakDurationIndex(seconds: number): number {
  return BREAK_DURATION_OPTIONS.indexOf(normalizeBreakSeconds(seconds));
}

/** Returns the break duration (in seconds) for a slider index. */
export function breakDurationSeconds(index: number): number {
  const clamped = Math.min(
    BREAK_DURATION_OPTIONS.length - 1,
    Math.max(0, Math.round(index)),
  );
  return BREAK_DURATION_OPTIONS[clamped];
}

/** Splits a break duration into the number and unit shown in the UI. */
export function formatBreakDuration(seconds: number): {
  value: number;
  unit: "seconds" | "minutes";
} {
  const normalized = normalizeBreakSeconds(seconds);
  return normalized >= 60
    ? { value: normalized / 60, unit: "minutes" }
    : { value: normalized, unit: "seconds" };
}

/**
 * Converts text typed into the duration field (in the unit currently shown)
 * back to seconds. Returns null when the text is not a valid number.
 */
export function parseBreakDurationInput(
  text: string,
  currentSeconds: number,
): number | null {
  const parsed = Number.parseFloat(text.replace(",", "."));
  if (!Number.isFinite(parsed)) return null;
  return formatBreakDuration(currentSeconds).unit === "minutes"
    ? parsed * 60
    : parsed;
}
