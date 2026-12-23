export interface UsageSpan {
  startedAt: string;
  endedAt: string;
  duration: number;
}

/**
 * Returns how many seconds of a stored usage log fall inside
 * `[rangeStart, rangeEnd)`. Statistics must clip intervals to day boundaries:
 * a log chunk that crosses midnight would otherwise be credited entirely to
 * the day it started on, letting that day exceed 24 hours.
 */
export function usageOverlapSeconds(
  log: UsageSpan,
  rangeStart: number,
  rangeEnd: number,
): number {
  const started = Date.parse(log.startedAt);
  if (!Number.isFinite(started)) return 0;
  const ended = Date.parse(log.endedAt);
  const fallbackEnd = started + Math.max(0, log.duration) * 1000;
  const intervalEnd =
    Number.isFinite(ended) && ended >= started ? ended : fallbackEnd;
  const start = Math.max(started, rangeStart);
  const end = Math.min(intervalEnd, rangeEnd);
  return end > start ? (end - start) / 1000 : 0;
}

/** Local calendar-day bounds `[start, end)` for the day containing `date`. */
export function localDayRange(date: Date): { start: number; end: number } {
  return {
    start: new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime(),
    end: new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() + 1,
    ).getTime(),
  };
}
