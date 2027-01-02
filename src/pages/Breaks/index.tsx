import { useTranslation } from "react-i18next";
import {
  Bell,
  Coffee,
  Eye,
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Volume2,
  Maximize,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SliderRow } from "@/components/controls/SliderRow";
import { SettingItem } from "@/components/common/SettingItem";
import { useReminderStore } from "@/stores/reminderStore";
import { useSettingsStore } from "@/stores/settingsStore";
import {
  BREAK_DURATION_OPTIONS,
  breakDurationIndex,
  breakDurationSeconds,
  formatBreakDuration,
  parseBreakDurationInput,
} from "@/lib/breakDuration";
import { formatClock, cn } from "@/lib/utils";

export function BreaksPage() {
  const { t } = useTranslation();
  const running = useReminderStore((state) => state.running);
  const phase = useReminderStore((state) => state.phase);
  const remaining = useReminderStore((state) => state.remaining);
  const completedToday = useReminderStore((state) => state.completedToday);
  const total = useReminderStore((state) => state.total);
  const start = useReminderStore((state) => state.start);
  const pause = useReminderStore((state) => state.pause);
  const reset = useReminderStore((state) => state.reset);
  const skipBreak = useReminderStore((state) => state.skipBreak);
  const reminder = useSettingsStore((state) => state.reminder);
  const setReminder = useSettingsStore((state) => state.setReminder);

  // `total` comes from the store so special countdowns such as the fixed
  // 5-minute snooze keep a correct progress ring even when the configured
  // work duration is shorter.
  const progressTotal = Math.max(1, total);
  const progress = Math.min(
    1,
    Math.max(0, (progressTotal - remaining) / progressTotal),
  );
  const ring = 2 * Math.PI * 88;
  const breakIndex = breakDurationIndex(reminder.breakSeconds);
  const breakDuration = formatBreakDuration(BREAK_DURATION_OPTIONS[breakIndex]);
  const breakUnitLabel = (unit: "seconds" | "minutes") =>
    unit === "minutes" ? t("common.minutes") : t("common.seconds");
  // Reserve the wider unit label so switching 秒 → 分钟 never shifts the field.
  const breakUnit = (
    <span className="inline-grid align-bottom">
      <span
        aria-hidden
        className="invisible col-start-1 row-start-1 whitespace-nowrap"
      >
        {breakUnitLabel("minutes")}
      </span>
      <span
        aria-hidden
        className="invisible col-start-1 row-start-1 whitespace-nowrap"
      >
        {breakUnitLabel("seconds")}
      </span>
      <span className="col-start-1 row-start-1 whitespace-nowrap">
        {breakUnitLabel(breakDuration.unit)}
      </span>
    </span>
  );
  const breakQuickValues = [20, 40, 60, 300, 600].map((seconds) => {
    const formatted = formatBreakDuration(seconds);
    return {
      label: `${formatted.value} ${breakUnitLabel(formatted.unit)}`,
      value: breakDurationIndex(seconds),
    };
  });

  return (
    <div className="animate-fade-in">
      <PageHeader title={t("breaks.title")} subtitle={t("breaks.subtitle")} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(340px,1fr)]">
        <Card className="relative overflow-hidden p-6">
          <div className="pointer-events-none absolute inset-0 bg-sun-glow opacity-60" />
          <div className="relative flex flex-col items-center">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
                  phase === "break"
                    ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300"
                    : "border-primary/25 bg-primary/10 text-primary",
                )}
              >
                {phase === "break" ? (
                  <Coffee className="h-3 w-3" />
                ) : (
                  <Eye className="h-3 w-3" />
                )}
                {phase === "break"
                  ? t("breaks.breakPhase")
                  : t("breaks.workPhase")}
              </span>
              <span className="rounded-full bg-white/[0.04] px-2.5 py-1 text-[10.5px] text-muted-foreground">
                20-20-20
              </span>
            </div>

            <div className="relative my-7 flex h-56 w-56 items-center justify-center">
              <svg
                viewBox="0 0 200 200"
                className="absolute inset-0 h-full w-full -rotate-90"
              >
                <circle
                  cx="100"
                  cy="100"
                  r="88"
                  fill="none"
                  stroke="rgba(255,255,255,0.055)"
                  strokeWidth="7"
                />
                <circle
                  cx="100"
                  cy="100"
                  r="88"
                  fill="none"
                  stroke="hsl(var(--primary))"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={ring}
                  strokeDashoffset={ring * (1 - progress)}
                  className="transition-[stroke-dashoffset] duration-1000 ease-linear"
                />
              </svg>
              <div className="flex flex-col items-center">
                <span className="font-mono text-[46px] font-light leading-none tracking-tight tabular-nums text-foreground">
                  {formatClock(remaining)}
                </span>
                <span className="mt-2 text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">
                  {running
                    ? t("breaks.remaining")
                    : t("breaks.pause")}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                onClick={() => (running ? pause() : start())}
                className="min-w-[112px]"
              >
                {running ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                {running ? t("breaks.pause") : t("breaks.resume")}
              </Button>
              <Button variant="secondary" onClick={reset}>
                <RotateCcw className="h-4 w-4" />
                {t("breaks.reset")}
              </Button>
              {phase === "break" ? (
                <Button variant="outline" onClick={skipBreak}>
                  <SkipForward className="h-4 w-4" />
                  {t("breaks.skip")}
                </Button>
              ) : null}
            </div>

            <div className="mt-6 flex w-full max-w-sm items-center justify-between rounded-xl border border-white/[0.055] bg-white/[0.02] px-4 py-3">
              <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                <Coffee className="h-3.5 w-3.5 text-primary/80" />
                {t("breaks.breaksToday")}
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-xl tabular-nums text-foreground">
                  {completedToday}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {t("breaks.timesUnit")}
                </span>
              </div>
            </div>

            <p className="mt-4 max-w-md text-center text-[11px] leading-relaxed text-muted-foreground/70">
              {t("breaks.hint")}
            </p>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
            <div>
              <div className="text-[13.5px] font-semibold text-foreground">
                {t("breaks.settings")}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                {reminder.enabled ? t("common.enabled") : t("common.disabled")}
              </div>
            </div>
            <Switch
              checked={reminder.enabled}
              onCheckedChange={(enabled) => {
                void setReminder({ enabled }).then(() =>
                  useReminderStore.getState().configure(),
                );
              }}
            />
          </div>

          <div className={cn("mt-4 space-y-4", !reminder.enabled && "opacity-55")}>
            <SliderRow
              label={t("breaks.workDuration")}
              value={reminder.workMinutes}
              min={1}
              max={120}
              step={1}
              unit={t("common.minutes")}
              onChange={(workMinutes) => {
                void setReminder({ workMinutes }).then(() =>
                  useReminderStore.getState().reset(),
                );
              }}
              disabled={!reminder.enabled}
              quickValues={[
                { label: "20", value: 20 },
                { label: "30", value: 30 },
                { label: "45", value: 45 },
              ]}
            />
            <SliderRow
              label={t("breaks.breakDuration")}
              value={breakIndex}
              min={0}
              max={BREAK_DURATION_OPTIONS.length - 1}
              step={1}
              unit={breakUnit}
              formatValue={(index) =>
                String(formatBreakDuration(breakDurationSeconds(index)).value)
              }
              parseValue={(text, current) => {
                const seconds = parseBreakDurationInput(
                  text,
                  breakDurationSeconds(current),
                );
                return seconds == null ? null : breakDurationIndex(seconds);
              }}
              onChange={(index) => {
                void setReminder({
                  breakSeconds: breakDurationSeconds(index),
                }).then(() => useReminderStore.getState().reset());
              }}
              disabled={!reminder.enabled}
              quickValues={breakQuickValues}
            />
          </div>

          <div className="mt-4 divide-y divide-white/[0.055] border-t border-white/[0.06] pt-1">
            <SettingItem
              icon={Bell}
              title={t("breaks.notify")}
              className="!py-3.5"
              control={
                <Switch
                  checked={reminder.notify}
                  disabled={!reminder.enabled}
                  onCheckedChange={(notify) => void setReminder({ notify })}
                />
              }
            />
            <SettingItem
              icon={Volume2}
              title={t("breaks.sound")}
              className="!py-3.5"
              control={
                <Switch
                  checked={reminder.sound}
                  disabled={!reminder.enabled}
                  onCheckedChange={(sound) => void setReminder({ sound })}
                />
              }
            />
            <SettingItem
              icon={Maximize}
              title={t("breaks.fullscreen")}
              className="!py-3.5"
              control={
                <Switch
                  checked={reminder.fullscreen}
                  disabled={!reminder.enabled}
                  onCheckedChange={(fullscreen) =>
                    void setReminder({ fullscreen })
                  }
                />
              }
            />
          </div>

          {!reminder.enabled ? (
            <p className="mt-3 rounded-lg bg-white/[0.03] px-3 py-2 text-[10.5px] text-muted-foreground">
              {t("breaks.disabledHint")}
            </p>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
