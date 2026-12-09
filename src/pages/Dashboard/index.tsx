import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  Bookmark,
  Clock3,
  Laptop,
  Layers,
  Monitor,
  RotateCcw,
  Sparkles,
  Timer,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { StatusIndicator } from "@/components/common/StatusIndicator";
import { PresetIcon, getPresetIcon } from "@/components/common/PresetIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { BrightnessSlider } from "@/components/controls/BrightnessSlider";
import { TemperatureSlider } from "@/components/controls/TemperatureSlider";
import { ColorPreview } from "@/components/controls/ColorPreview";
import { ModeSelector } from "@/components/presets/ModeSelector";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useDisplayStore } from "@/stores/displayStore";
import { usePresetStore } from "@/stores/presetStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useEffectiveBrightness } from "@/hooks/useEffectiveBrightness";
import { useSchedulerStore } from "@/stores/schedulerStore";
import { formatKelvin, formatPercent, cn } from "@/lib/utils";
import { solarTimes } from "@/lib/solar";
import type { Preset } from "@/types";
import { isSameConfig } from "@/types";
import { toastSuccess } from "@/lib/toast";
import { errorMessage } from "@/lib/errors";

function formatSolar(minutes: number | undefined): string {
  if (minutes == null) return "—";
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.round(minutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function DashboardPage() {
  const { t } = useTranslation();
  const displays = useDisplayStore((state) => state.displays);
  const configs = useDisplayStore((state) => state.configs);
  const activeDisplayId = useDisplayStore((state) => state.activeDisplayId);
  const enabled = useDisplayStore((state) => state.enabled);
  const syncDisplays = useDisplayStore((state) => state.syncDisplays);
  const updateConfig = useDisplayStore((state) => state.updateConfig);
  const setActiveDisplay = useDisplayStore((state) => state.setActiveDisplay);
  const setSyncDisplays = useDisplayStore((state) => state.setSyncDisplays);
  const setEnabled = useDisplayStore((state) => state.setEnabled);
  const resetAll = useDisplayStore((state) => state.resetAll);
  const presets = usePresetStore((state) => state.presets);
  const activePresetId = usePresetStore((state) => state.activePresetId);
  const applyPreset = usePresetStore((state) => state.applyPreset);
  const auto = useSettingsStore((state) => state.auto);
  const schedules = useSchedulerStore((state) => state.schedules);
  const error = useDisplayStore((state) => state.error);
  const [confirmReset, setConfirmReset] = useState(false);

  const activeDisplay =
    displays.find((display) => display.id === activeDisplayId) ?? displays[0];
  const config = activeDisplay
    ? configs[activeDisplay.id]
    : undefined;
  const effectiveBrightness = useEffectiveBrightness(
    activeDisplay?.id,
    config?.brightness ?? 100,
  );

  const matchingPreset = useMemo<Preset | undefined>(() => {
    if (!config) return undefined;
    if (activePresetId) {
      const preferred = presets.find(
        (preset) =>
          preset.id === activePresetId &&
          isSameConfig(preset.config, config),
      );
      if (preferred) return preferred;
    }
    return presets.find((preset) => isSameConfig(preset.config, config));
  }, [activePresetId, config, presets]);

  const modeName = matchingPreset
    ? matchingPreset.isSystem
      ? t(`modes.${matchingPreset.id}.name`, { defaultValue: matchingPreset.name })
      : matchingPreset.name
    : t("dashboard.customMode");
  const modeDescription = matchingPreset
    ? matchingPreset.isSystem
      ? t(`modes.${matchingPreset.id}.description`, {
          defaultValue: matchingPreset.description,
        })
      : matchingPreset.description
    : t("dashboard.subtitle");
  const ModeIcon = matchingPreset
    ? getPresetIcon(matchingPreset.icon)
    : Sparkles;

  const solar = useMemo(() => {
    if (auto.latitude == null || auto.longitude == null) return null;
    return solarTimes(new Date(), auto.latitude, auto.longitude);
  }, [auto.latitude, auto.longitude]);

  const enabledTasks = schedules.filter((schedule) => schedule.enabled).length;
  const systemPresets = presets.filter((preset) => preset.isSystem);
  const customPresets = presets.filter((preset) => !preset.isSystem);

  const handleSelectPreset = async (preset: Preset) => {
    if (displays.length === 0) return;
    try {
      await applyPreset(preset);
      const name = preset.isSystem
        ? t(`modes.${preset.id}.name`, { defaultValue: preset.name })
        : preset.name;
      toastSuccess(t("toasts.presetApplied", { name }));
    } catch {
      // Reported by the global error toast.
    }
  };

  const handleToggle = async (next: boolean) => {
    try {
      await setEnabled(next);
      toastSuccess(next ? t("toasts.eyeCareOn") : t("toasts.eyeCareOff"));
    } catch {
      // The error watcher shows a localized message.
    }
  };

  const handleUpdate = (patch: Parameters<typeof updateConfig>[1]) => {
    if (!activeDisplay) return;
    updateConfig(activeDisplay.id, patch);
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={t("dashboard.title")}
        subtitle={t("dashboard.subtitle")}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {displays.map((display) => {
              const Icon = display.displayType === "builtin" ? Laptop : Monitor;
              const isActive = display.id === activeDisplay?.id;
              return (
                <button
                  key={display.id}
                  type="button"
                  onClick={() => void setActiveDisplay(display.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors",
                    isActive
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-white/[0.06] bg-white/[0.025] text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {display.name}
                  {display.isPrimary ? (
                    <span className="text-[9px] opacity-70">●</span>
                  ) : null}
                </button>
              );
            })}
            {displays.length > 1 ? (
              <div
                title={t("displays.syncAllHint")}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>{t("displays.syncAll")}</span>
                <Switch
                  checked={syncDisplays}
                  onCheckedChange={(value) => void setSyncDisplays(value)}
                  aria-label={t("displays.syncAll")}
                />
              </div>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <Card className="relative isolate overflow-hidden border-white/[0.08] bg-card/60 p-6 shadow-card backdrop-blur-none">
          <div className="pointer-events-none absolute inset-0 bg-brand-gradient" />
          <div className="pointer-events-none absolute inset-0 grid-noise opacity-30" />
          {/* Corner glow as a plain radial gradient. A `filter: blur()` layer
              escapes the rounded overflow clip in WKWebView, leaking a
              triangular patch of background outside the top-right corner. */}
          <div
            className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full"
            style={{
              background:
                "radial-gradient(closest-side, hsl(var(--primary) / 0.10), transparent)",
            }}
          />

          <div className="relative">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusIndicator
                    active={enabled}
                    label={
                      enabled ? t("dashboard.eyeCareOn") : t("dashboard.eyeCareOff")
                    }
                  />
                  {activeDisplay ? (
                    <span className="text-[11.5px] text-muted-foreground">
                      {activeDisplay.name}
                    </span>
                  ) : null}
                </div>

                <div className="mt-4 flex items-center gap-3.5">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/14 text-primary shadow-glow">
                    <ModeIcon className="h-6 w-6" strokeWidth={1.7} />
                  </span>
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground/80">
                      {t("dashboard.currentMode")}
                    </div>
                    <h2 className="mt-0.5 text-[28px] font-semibold leading-tight tracking-tight text-foreground">
                      {modeName}
                    </h2>
                  </div>
                </div>
                <p className="mt-2 max-w-md text-[12.5px] leading-relaxed text-muted-foreground">
                  {modeDescription}
                </p>
              </div>

              <div className="flex min-w-[168px] flex-col items-end gap-1.5 rounded-2xl border border-white/[0.07] bg-foreground/[0.045] px-4 py-3 backdrop-blur-sm">
                <div className="flex w-full items-center justify-between gap-4">
                  <span className="text-[12px] font-medium text-foreground/85">
                    {t("dashboard.masterToggle")}
                  </span>
                  <Switch
                    checked={enabled}
                    onCheckedChange={(value) => void handleToggle(value)}
                    disabled={displays.length === 0}
                  />
                </div>
                <p className="text-right text-[10.5px] leading-relaxed text-muted-foreground/85">
                  {t("dashboard.masterToggleHint")}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-1.5">
              {config ? (
                <>
                  <Badge variant="secondary" className="tabular-nums">
                    {formatKelvin(config.colorTemperature)}
                  </Badge>
                  <Badge variant="secondary" className="tabular-nums">
                    {formatPercent(effectiveBrightness)}
                  </Badge>
                  {config.saturation !== 100 ? (
                    <Badge variant="secondary" className="tabular-nums">
                      SAT {formatPercent(config.saturation)}
                    </Badge>
                  ) : null}
                  {syncDisplays ? (
                    <Badge variant="muted">{t("dashboard.synced")}</Badge>
                  ) : null}
                </>
              ) : null}
            </div>

            <div className="mt-6 grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <BrightnessSlider
                value={effectiveBrightness}
                onChange={(brightness) => handleUpdate({ brightness })}
                disabled={
                  !config ||
                  !(
                    activeDisplay?.capabilities.hardwareBrightness ||
                    activeDisplay?.capabilities.softwareBrightness
                  )
                }
              />
              <TemperatureSlider
                value={config?.colorTemperature ?? 6500}
                onChange={(colorTemperature) => handleUpdate({ colorTemperature })}
                disabled={!config || !activeDisplay?.capabilities.colorTemperature}
                compact
              />
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/[0.07] pt-3.5">
              <span className="text-[11px] text-muted-foreground/80">
                {t("dashboard.adjustHint")}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmReset(true)}
                  className="text-muted-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t("dashboard.restoreDefaults")}
                </Button>
                <Button variant="soft" size="sm" asChild>
                  <Link to="/displays">
                    {t("dashboard.advancedColor")}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </div>

            {error ? (
              <div className="mt-3 rounded-lg border border-red-400/20 bg-red-400/[0.07] px-3 py-2 text-[11.5px] text-red-300">
                {errorMessage(t, error)}
              </div>
            ) : null}
          </div>
        </Card>

        <Card className="flex flex-col p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary/80" />
              <span className="text-[13px] font-semibold text-foreground">
                {t("dashboard.colorPreview")}
              </span>
            </div>
            {config ? (
              <span className="font-mono text-[10.5px] text-muted-foreground/70">
                {config.colorTemperature}K · {Math.round(effectiveBrightness)}%
              </span>
            ) : null}
          </div>
          <ColorPreview
            config={config ?? { ...defaultPreview }}
            className="min-h-[248px] flex-1"
            label=""
          />
          <p className="mt-3 text-[10.5px] leading-relaxed text-muted-foreground/70">
            {t("dashboard.previewNote")}
          </p>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <div className="text-[13.5px] font-semibold text-foreground">
                {t("dashboard.quickModes")}
              </div>
              <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                {t("eyeCare.applyToAll")}
              </div>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/eye-care">
                {t("dashboard.viewAll")}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
          <ModeSelector
            presets={systemPresets}
            activePresetId={enabled ? matchingPreset?.id ?? null : null}
            onSelect={(preset) => void handleSelectPreset(preset)}
            className="sm:grid-cols-3"
          />

          {customPresets.length > 0 ? (
            <div className="mt-5">
              <div className="mb-2.5 flex items-center gap-1.5">
                <Bookmark className="h-3.5 w-3.5 text-primary/70" strokeWidth={1.8} />
                <span className="text-[11.5px] font-medium text-muted-foreground">
                  {t("eyeCare.customPresets")}
                </span>
                <span className="tabular-nums text-[10.5px] text-muted-foreground/60">
                  {customPresets.length}
                </span>
              </div>
              <ModeSelector
                presets={customPresets}
                activePresetId={enabled ? matchingPreset?.id ?? null : null}
                onSelect={(preset) => void handleSelectPreset(preset)}
                className="sm:grid-cols-3"
              />
            </div>
          ) : null}
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Timer className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-[13.5px] font-semibold text-foreground">
                    {t("dashboard.autoAdjust")}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {auto.enabled
                      ? t("dashboard.autoOn")
                      : t("dashboard.autoOff")}
                  </div>
                </div>
              </div>
              <StatusIndicator
                active={auto.enabled}
                label={auto.enabled ? t("common.enabled") : t("common.disabled")}
              />
            </div>

            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between rounded-lg bg-white/[0.03] px-2.5 py-2 text-[11.5px]">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Clock3 className="h-3.5 w-3.5" />
                  {t("dashboard.autoTasksOn")}
                </span>
                <span className="tabular-nums text-foreground/85">
                  {enabledTasks}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-white/[0.03] px-2.5 py-2 text-[11.5px]">
                <span className="text-muted-foreground">{t("auto.sunrise")}</span>
                <span className="tabular-nums text-foreground/85">
                  {solar ? formatSolar(solar.sunrise) : t("auto.notSet")}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-white/[0.03] px-2.5 py-2 text-[11.5px]">
                <span className="text-muted-foreground">{t("auto.sunset")}</span>
                <span className="tabular-nums text-foreground/85">
                  {solar ? formatSolar(solar.sunset) : t("auto.notSet")}
                </span>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              className="mt-4 w-full"
              asChild
            >
              <Link to="/automation">
                {t("dashboard.autoAdjust")}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-foreground">
                {t("nav.displays")}
              </span>
              <Badge variant="muted">
                {t("dashboard.displaysOnline", { count: displays.length })}
              </Badge>
            </div>
            <div className="mt-3 space-y-1">
              {displays.slice(0, 3).map((display) => {
                const Icon =
                  display.displayType === "builtin" ? Laptop : Monitor;
                const isActive = display.id === activeDisplay?.id;
                return (
                  <button
                    key={display.id}
                    type="button"
                    onClick={() => void setActiveDisplay(display.id)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors",
                      isActive
                        ? "bg-primary/[0.08] text-foreground"
                        : "text-muted-foreground hover:bg-white/[0.03] hover:text-foreground",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate text-[12px]">{display.name}</span>
                    {display.isPrimary ? (
                      <Badge variant="outline" className="ml-auto shrink-0">
                        {t("common.primary")}
                      </Badge>
                    ) : null}
                  </button>
                );
              })}
            </div>
            <Button variant="ghost" size="sm" className="mt-3 w-full" asChild>
              <Link to="/displays">
                {t("nav.displays")}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </Card>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3 rounded-2xl border border-white/[0.055] bg-white/[0.02] px-4 py-3">
        <PresetIcon name="leaf" className="h-8 w-8" iconClassName="h-4 w-4" />
        <div className="min-w-0">
          <div className="text-[12px] font-medium text-foreground/90">
            {t("breaks.subtitle")}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {t("breaks.hint")}
          </div>
        </div>
        <Button variant="ghost" size="sm" className="ml-auto shrink-0" asChild>
          <Link to="/breaks">
            {t("nav.breaks")}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title={t("dashboard.restoreConfirmTitle")}
        description={t("dashboard.restoreConfirmBody")}
        destructive
        onConfirm={async () => {
          try {
            await resetAll();
            toastSuccess(t("toasts.allRestored"));
          } catch {
            // Reported by the global error toast.
          }
        }}
      />
    </div>
  );
}

const defaultPreview = {
  brightness: 100,
  colorTemperature: 6500,
  red: 100,
  green: 100,
  blue: 100,
  gamma: 2.2,
  saturation: 100,
  contrast: 1,
};
