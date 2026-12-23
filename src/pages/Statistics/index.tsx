import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  CalendarDays,
  Coffee,
  Eye,
  Table2,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { usageService } from "@/services/usageService";
import { usePresetStore } from "@/stores/presetStore";
import { useReminderStore } from "@/stores/reminderStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { formatDuration, formatUnit, localDateKey, cn } from "@/lib/utils";
import { localDayRange, usageOverlapSeconds } from "@/lib/usage";
import { toastSuccess } from "@/lib/toast";
import type { UsageLog } from "@/types";

interface DayBucket {
  key: string;
  date: Date;
  label: string;
  seconds: number;
}

function compactDuration(seconds: number, locale: string): string {
  if (seconds >= 3600) {
    return formatUnit(seconds / 3600, "hour", locale, 1);
  }
  return formatUnit(Math.round(seconds / 60), "minute", locale);
}

export function StatisticsPage() {
  const { t, i18n } = useTranslation();
  const presets = usePresetStore((state) => state.presets);
  const completedBreaks = useReminderStore((state) => state.completedToday);
  const usageRecording = useSettingsStore((state) => state.usageRecording);
  const [logs, setLogs] = useState<UsageLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [tableView, setTableView] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const locale = i18n.language;

  const refresh = useCallback(async () => {
    try {
      const data = await usageService.list(5000);
      setLogs(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 60_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const days = useMemo<DayBucket[]>(() => {
    const buckets: DayBucket[] = [];
    for (let index = 6; index >= 0; index -= 1) {
      const date = new Date();
      date.setDate(date.getDate() - index);
      date.setHours(0, 0, 0, 0);
      buckets.push({
        key: localDateKey(date),
        date,
        label: new Intl.DateTimeFormat(locale, { weekday: "short" }).format(
          date,
        ),
        seconds: 0,
      });
    }
    // Clip each log to local midnight boundaries so a chunk that crosses
    // midnight is split between days instead of all counting toward the day
    // it started on (which could push a day past 24 hours).
    for (const bucket of buckets) {
      const { start, end } = localDayRange(bucket.date);
      let seconds = 0;
      for (const log of logs) {
        seconds += usageOverlapSeconds(log, start, end);
      }
      bucket.seconds = seconds;
    }
    return buckets;
  }, [logs, locale]);

  const weekStart = useMemo(() => {
    const date = new Date();
    date.setDate(date.getDate() - 6);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  }, []);

  const weekEnd = useMemo(() => {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  }, []);

  const weekLogs = useMemo(
    () =>
      logs.filter(
        (log) => usageOverlapSeconds(log, weekStart, weekEnd) > 0,
      ),
    [logs, weekStart, weekEnd],
  );

  const todayKey = localDateKey(new Date());
  const todaySeconds =
    days.find((day) => day.key === todayKey)?.seconds ?? 0;
  const weekSeconds = days.reduce((sum, day) => sum + day.seconds, 0);
  const maxSeconds = Math.max(...days.map((day) => day.seconds), 0);
  const domain = maxSeconds > 0 ? maxSeconds / 0.82 : 1;
  const peak = days.reduce(
    (best, day) => (day.seconds > best.seconds ? day : best),
    days[0],
  );

  const modeTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const log of logs) {
      const seconds = usageOverlapSeconds(log, weekStart, weekEnd);
      if (seconds <= 0) continue;
      totals.set(log.mode, (totals.get(log.mode) ?? 0) + seconds);
    }
    return [...totals.entries()]
      .map(([mode, seconds]) => ({ mode, seconds }))
      .sort((a, b) => b.seconds - a.seconds);
  }, [logs, weekStart, weekEnd]);

  const modeLabel = (mode: string) => {
    const preset = presets.find((item) => item.id === mode);
    if (preset) {
      return preset.isSystem
        ? t(`modes.${preset.id}.name`, { defaultValue: preset.name })
        : preset.name;
    }
    return mode === "custom"
      ? t("statistics.customMode")
      : t("statistics.eyeCare");
  };

  const maxMode = Math.max(...modeTotals.map((item) => item.seconds), 1);
  const lastDay = days[days.length - 1];

  const hasData = logs.length > 0;

  const tiles = [
    {
      icon: Eye,
      label: t("statistics.todayUsage"),
      value: formatDuration(todaySeconds, locale),
      sub: t("statistics.sessionsCount", {
        count: weekLogs.filter((log) => localDateKey(new Date(log.startedAt)) === todayKey)
          .length,
      }),
    },
    {
      icon: TrendingUp,
      label: t("statistics.weekUsage"),
      value: formatDuration(weekSeconds, locale),
      sub: t("statistics.average", {
        duration: formatDuration(weekSeconds / 7, locale),
      }),
    },
    {
      icon: Coffee,
      label: t("statistics.breaksToday"),
      value: String(completedBreaks),
      sub: t("breaks.streak", { count: completedBreaks }),
    },
    {
      icon: Activity,
      label: t("statistics.sessions"),
      value: String(weekLogs.length),
      sub: t("statistics.weekUsage"),
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={t("statistics.title")}
        subtitle={t("statistics.subtitle")}
        actions={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setTableView((value) => !value)}
            >
              <Table2 className="h-3.5 w-3.5" />
              {tableView ? t("statistics.chartView") : t("statistics.tableView")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-red-300"
              onClick={() => setConfirmClear(true)}
              disabled={!hasData}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("statistics.clear")}
            </Button>
          </>
        }
      />

      {!usageRecording ? (
        <div className="mb-4 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-3.5 py-2.5 text-[11.5px] text-amber-200/90">
          {t("statistics.recordingOff")}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <Card key={tile.label} className="p-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <tile.icon className="h-3.5 w-3.5" />
              </span>
              <span className="text-[11.5px] text-muted-foreground">
                {tile.label}
              </span>
            </div>
            <div className="mt-3 text-[22px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
              {tile.value}
            </div>
            <div className="mt-1.5 text-[10.5px] text-muted-foreground/75">
              {tile.sub}
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-foreground">
                <CalendarDays className="h-4 w-4 text-primary/80" />
                {t("statistics.sevenDays")}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                {t("statistics.total", {
                  duration: formatDuration(weekSeconds, locale),
                })}
              </div>
            </div>
            {hasData ? (
              <Badge variant="muted">
                {t("statistics.peakDay")} · {peak.label}
              </Badge>
            ) : null}
          </div>

          {!hasData && !loading ? (
            <EmptyState
              icon={Eye}
              title={t("statistics.noData")}
              description={t("statistics.noDataHint")}
              className="mt-4 border-0 bg-transparent py-9"
            />
          ) : tableView ? (
            <div className="mt-4 overflow-hidden rounded-xl border border-white/[0.06]">
              <table className="w-full text-[11.5px]">
                <thead>
                  <tr className="border-b border-white/[0.06] bg-white/[0.025] text-left text-muted-foreground">
                    <th className="px-3 py-2 font-medium">
                      {t("statistics.date")}
                    </th>
                    <th className="px-3 py-2 font-medium">
                      {t("statistics.duration")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((day) => (
                    <tr
                      key={day.key}
                      className="border-b border-white/[0.04] last:border-0"
                    >
                      <td className="px-3 py-2 text-foreground/85">
                        {day.date.toLocaleDateString(locale, {
                          month: "2-digit",
                          day: "2-digit",
                          weekday: "short",
                        })}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-foreground/85">
                        {formatDuration(day.seconds, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-6">
              <div className="relative mt-6 flex h-[196px] gap-2" dir="ltr">
                <div className="flex w-12 shrink-0 flex-col justify-between whitespace-nowrap pb-6 pt-0 text-right font-mono text-[9.5px] tabular-nums text-muted-foreground/55">
                  <span>{compactDuration(domain, locale)}</span>
                  <span>{compactDuration(domain / 2, locale)}</span>
                  <span>0</span>
                </div>
                <div className="relative flex-1">
                  <div className="pointer-events-none absolute inset-x-0 bottom-6 top-0">
                    {[0, 1, 2].map((line) => (
                      <div
                        key={line}
                        className="absolute inset-x-0 border-t border-dashed border-white/[0.055]"
                        style={{ top: `${line * 50}%` }}
                      />
                    ))}
                  </div>
                  <div className="relative flex h-full items-end gap-2">
                    {days.map((day) => {
                      const pct =
                        maxSeconds > 0
                          ? Math.max(
                              day.seconds > 0 ? 2.5 : 0,
                              (day.seconds / domain) * 100,
                            )
                          : 0;
                      const active = hoveredDay === day.key;
                      const isLast = day.key === lastDay.key;
                      return (
                        <div
                          key={day.key}
                          className="relative flex h-full flex-1 flex-col items-center justify-end"
                          onMouseEnter={() => setHoveredDay(day.key)}
                          onMouseLeave={() => setHoveredDay(null)}
                        >
                          {day.seconds > 0 ? (
                            <div
                              className={cn(
                                "relative w-full max-w-[38px] rounded-t-[4px] bg-[var(--chart-primary)] transition-opacity",
                                active ? "opacity-100" : "opacity-85",
                              )}
                              style={{ height: `${pct}%` }}
                            >
                              <button
                                type="button"
                                className="absolute inset-0 rounded-t-[4px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                                aria-label={`${day.date.toLocaleDateString(locale)} · ${formatDuration(day.seconds, locale)}`}
                                onFocus={() => setHoveredDay(day.key)}
                                onBlur={() => setHoveredDay(null)}
                              />
                              {isLast ? (
                                <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[9.5px] tabular-nums text-foreground/70">
                                  {compactDuration(day.seconds, locale)}
                                </span>
                              ) : null}
                              {active && !isLast ? (
                                <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/[0.08] bg-popover px-2 py-1 text-[10px] shadow-xl">
                                  <div className="text-muted-foreground">
                                    {day.date.toLocaleDateString(locale, {
                                      month: "short",
                                      day: "numeric",
                                      weekday: "short",
                                    })}
                                  </div>
                                  <div className="font-medium tabular-nums text-foreground">
                                    {formatDuration(day.seconds, locale)}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <div
                              className="h-[2.5px] w-full max-w-[38px] rounded-full bg-white/[0.07]"
                              aria-hidden
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-2 flex gap-2">
                    {days.map((day) => (
                      <div
                        key={day.key}
                        className={cn(
                          "flex-1 text-center text-[10px]",
                          day.key === todayKey
                            ? "font-medium text-foreground/85"
                            : "text-muted-foreground/60",
                        )}
                      >
                        {day.label}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 text-[13.5px] font-semibold text-foreground">
            <Activity className="h-4 w-4 text-primary/80" />
            {t("statistics.modeDistribution")}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {t("statistics.weekUsage")}
          </p>

          {modeTotals.length === 0 ? (
            <div className="mt-8 text-center text-[11.5px] text-muted-foreground/70">
              {t("statistics.noData")}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {modeTotals.map((item) => (
                <div key={item.mode}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate text-foreground/85">
                      {modeLabel(item.mode)}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                      {compactDuration(item.seconds, locale)}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.055]">
                    <div
                      className="h-full rounded-full bg-[var(--chart-primary)]"
                      style={{
                        width: `${Math.max(2, (item.seconds / maxMode) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
              <div className="pt-1 text-[10px] text-muted-foreground/60">
                {t("statistics.totalUsage")} ·{" "}
                {formatDuration(weekSeconds, locale)}
              </div>
            </div>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title={t("statistics.clearConfirmTitle")}
        description={t("statistics.clearConfirmBody")}
        destructive
        onConfirm={async () => {
          await usageService.clear();
          await refresh();
          toastSuccess(t("statistics.cleared"));
        }}
      />
    </div>
  );
}
