import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CalendarClock,
  Loader2,
  LocateFixed,
  MapPin,
  Pencil,
  Plus,
  Sunrise,
  Sunset,
  Trash2,
  Info,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ScheduleEditor } from "@/components/schedule/ScheduleEditor";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SliderRow } from "@/components/controls/SliderRow";
import { useSchedulerStore } from "@/stores/schedulerStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { usePresetStore } from "@/stores/presetStore";
import { useAppStore } from "@/stores/appStore";
import { useNow } from "@/hooks/useNow";
import { solarTimes } from "@/lib/solar";
import { isoWeekday, isTimeWithin, cn } from "@/lib/utils";
import type { Schedule } from "@/types";
import type { ScheduleInput } from "@/services/scheduleService";
import {
  toastError,
  toastErrorWithAction,
  toastSuccess,
} from "@/lib/toast";
import { normalizeError } from "@/services/backend";
import { locationService } from "@/services/locationService";
import { toast } from "sonner";

type LocationField = "latitude" | "longitude" | "label";

function formatSolar(minutes: number | undefined): string {
  if (minutes == null) return "--:--";
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.round(minutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function AutomationPage() {
  const { t } = useTranslation();
  const now = useNow(30_000);
  const auto = useSettingsStore((state) => state.auto);
  const setAuto = useSettingsStore((state) => state.setAuto);
  const schedules = useSchedulerStore((state) => state.schedules);
  const saveSchedule = useSchedulerStore((state) => state.save);
  const removeSchedule = useSchedulerStore((state) => state.remove);
  const presets = usePresetStore((state) => state.presets);
  const supportsLocation = useAppStore(
    (state) => state.info?.supportsLocation ?? false,
  );

  const [editorOpen, setEditorOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [editing, setEditing] = useState<Schedule | null>(null);
  const [deleting, setDeleting] = useState<Schedule | null>(null);
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [locationLabel, setLocationLabel] = useState("");
  const [locationErrors, setLocationErrors] = useState<
    Partial<Record<LocationField, boolean>>
  >({});

  const clearLocationError = (field: LocationField) => {
    setLocationErrors((current) =>
      current[field] ? { ...current, [field]: false } : current,
    );
  };

  useEffect(() => {
    setLatitude(auto.latitude?.toString() ?? "");
    setLongitude(auto.longitude?.toString() ?? "");
    setLocationLabel(auto.locationLabel ?? "");
  }, [auto.latitude, auto.longitude, auto.locationLabel]);

  const weekLabels = t("auto.weekdaysShort", {
    returnObjects: true,
  }) as string[];

  const solar = useMemo(() => {
    if (auto.latitude == null || auto.longitude == null) return null;
    return solarTimes(now, auto.latitude, auto.longitude);
  }, [auto.latitude, auto.longitude, now]);

  const presetName = (id: string | null | undefined) => {
    if (!id) return t("common.none");
    const preset = presets.find((item) => item.id === id);
    if (!preset) return t("common.none");
    return preset.isSystem
      ? t(`modes.${preset.id}.name`, { defaultValue: preset.name })
      : preset.name;
  };

  const activeScheduleId = (() => {
    // Only a schedule that can actually run should be highlighted. The
    // automation master switch pauses every schedule, so an enabled task in
    // its time window is not "running" while that switch is off.
    if (!auto.enabled || !auto.tasksEnabled) return null;
    const weekday = isoWeekday(now);
    const minutes =
      now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    return (
      schedules.find(
        (schedule) =>
          schedule.enabled &&
          schedule.weekdays.includes(weekday) &&
          isTimeWithin(minutes, schedule.startTime, schedule.endTime),
      )?.id ?? null
    );
  })();

  const openCreate = () => {
    setEditing(null);
    setEditorOpen(true);
  };

  const openEdit = (schedule: Schedule) => {
    setEditing(schedule);
    setEditorOpen(true);
  };

  /** Enabling a task expresses intent to automate, so make sure the master
   * switch cannot leave it silently paused. */
  const ensureAutomationOn = async () => {
    if (!useSettingsStore.getState().auto.enabled) {
      await setAuto({ enabled: true });
    }
  };

  const handleSave = async (input: ScheduleInput) => {
    const isEditing = Boolean(editing);
    const result = await saveSchedule(editing?.id ?? null, input);
    if (!result) {
      const error = useSchedulerStore.getState().error;
      if (error) toastError(error);
      return false;
    }
    if (input.enabled) await ensureAutomationOn();
    toastSuccess(isEditing ? t("auto.updated") : t("auto.created"));
    return true;
  };

  const handleToggle = async (schedule: Schedule, enabled: boolean) => {
    await saveSchedule(schedule.id, {
      name: schedule.name,
      presetId: schedule.presetId,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      weekdays: schedule.weekdays,
      enabled,
    });
    if (enabled) await ensureAutomationOn();
  };

  const handleDelete = async () => {
    if (!deleting) return;
    const success = await removeSchedule(deleting.id);
    setDeleting(null);
    if (success) toastSuccess(t("auto.deleted"));
  };

  const handleSaveLocation = async () => {
    const latText = latitude.trim();
    const lonText = longitude.trim();
    const label = locationLabel.trim();
    const errors = {
      latitude: !latText,
      longitude: !lonText,
      label: !label,
    };
    setLocationErrors(errors);
    if (errors.latitude || errors.longitude || errors.label) return;
    const lat = Number.parseFloat(latText);
    const lon = Number.parseFloat(lonText);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      toast.error(t("auto.invalidLocation"));
      return;
    }
    setLocationErrors({});
    await setAuto({ latitude: lat, longitude: lon, locationLabel: label });
    toastSuccess(t("auto.locationSaved"));
  };

  const handleUseCurrentLocation = async () => {
    setLocating(true);
    try {
      const location = await locationService.getCurrentLocation();
      const latText = location.latitude.toFixed(4);
      const lonText = location.longitude.toFixed(4);
      const nextLabel =
        locationLabel.trim() || `${latText}, ${lonText}`;
      setLatitude(latText);
      setLongitude(lonText);
      setLocationLabel(nextLabel);
      setLocationErrors({});
      await setAuto({
        latitude: location.latitude,
        longitude: location.longitude,
        locationLabel: nextLabel,
      });
      toastSuccess(t("auto.locationSaved"));
    } catch (error) {
      const normalized = normalizeError(error);
      if (normalized.code === "PERMISSION_DENIED") {
        toastErrorWithAction(
          normalized,
          t("auto.openLocationSettings"),
          () => {
            locationService
              .openLocationSettings()
              .catch((err) => toastError(normalizeError(err)));
          },
        );
      } else {
        toastError(normalized);
      }
    } finally {
      setLocating(false);
    }
  };

  const enabledCount = schedules.filter((schedule) => schedule.enabled).length;

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={t("auto.title")}
        subtitle={t("auto.subtitle")}
        actions={
          <div className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-2">
            <div>
              <div className="text-[12px] font-medium text-foreground">
                {t("auto.masterSwitch")}
              </div>
              <div className="text-[10.5px] text-muted-foreground">
                {auto.enabled ? t("auto.activeNow") : t("auto.inactive")}
              </div>
            </div>
            <Switch
              checked={auto.enabled}
              onCheckedChange={(value) => void setAuto({ enabled: value })}
            />
          </div>
        }
      />

      {!auto.enabled ? (
        <div className="mb-4 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-[11.5px] text-muted-foreground">
          {t("auto.masterHint")}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)]">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-foreground">
                <CalendarClock className="h-4 w-4 text-primary/80" />
                {t("auto.tasks")}
                <span className="text-[11px] font-normal text-muted-foreground">
                  {t("auto.enabledTotal", { count: enabledCount })}
                </span>
              </div>
              <p className="mt-1 text-[11.5px] text-muted-foreground">
                {t("auto.tasksHint")}
              </p>
            </div>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" />
              {t("auto.addTask")}
            </Button>
          </div>

          {schedules.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title={t("auto.noTasks")}
              description={t("auto.noTasksHint")}
              className="py-10"
              action={
                <Button variant="secondary" size="sm" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" />
                  {t("auto.addTask")}
                </Button>
              }
            />
          ) : (
            <div className="space-y-2">
              {schedules.map((schedule) => {
                const isActive = schedule.id === activeScheduleId;
                return (
                  <div
                    key={schedule.id}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-3 transition-colors",
                      isActive
                        ? "border-primary/25 bg-primary/[0.05]"
                        : "border-white/[0.055] bg-white/[0.018]",
                    )}
                  >
                    <div className="w-[86px] shrink-0 text-center">
                      <div className="font-mono text-[14px] font-medium tabular-nums text-foreground">
                        {schedule.startTime}
                      </div>
                      <div className="font-mono text-[10.5px] tabular-nums text-muted-foreground/70">
                        {schedule.endTime}
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[12.5px] font-medium text-foreground">
                          {schedule.name}
                        </span>
                        {isActive && schedule.enabled ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-[9.5px] font-medium text-primary">
                            <span className="h-1 w-1 animate-pulse rounded-full bg-primary" />
                            {t("auto.activeNow")}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-muted-foreground">
                        <span>{presetName(schedule.presetId)}</span>
                        <span className="text-white/15">·</span>
                        <span>
                          {schedule.weekdays
                            .map((day) => weekLabels[day - 1])
                            .join(" ")}
                        </span>
                      </div>
                    </div>

                    <Switch
                      checked={schedule.enabled}
                      onCheckedChange={(value) =>
                        void handleToggle(schedule, value)
                      }
                    />
                    <div className="flex items-center">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openEdit(schedule)}
                        aria-label={t("common.edit")}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="hover:text-red-300"
                        onClick={() => setDeleting(schedule)}
                        aria-label={t("common.delete")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-4 flex items-start gap-2 rounded-lg bg-white/[0.02] px-3 py-2 text-[10.5px] leading-relaxed text-muted-foreground/80">
            <Info className="mt-0.5 h-3 w-3 shrink-0" />
            {t("auto.systemNote")}
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Sunrise className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-[13.5px] font-semibold text-foreground">
                    {t("auto.autoSun")}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {auto.sunEnabled ? t("common.enabled") : t("common.disabled")}
                  </div>
                </div>
              </div>
              <Switch
                checked={auto.sunEnabled}
                onCheckedChange={(value) => void setAuto({ sunEnabled: value })}
              />
            </div>

            <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
              {t("auto.autoSunHint")}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/[0.055] bg-white/[0.02] p-3">
                <div className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                  <Sunrise className="h-3 w-3 text-primary/80" />
                  {t("auto.sunrise")}
                </div>
                <div className="mt-1 font-mono text-lg tabular-nums text-foreground">
                  {solar ? formatSolar(solar.sunrise) : "--:--"}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.055] bg-white/[0.02] p-3">
                <div className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                  <Sunset className="h-3 w-3 text-primary/80" />
                  {t("auto.sunset")}
                </div>
                <div className="mt-1 font-mono text-lg tabular-nums text-foreground">
                  {solar ? formatSolar(solar.sunset) : "--:--"}
                </div>
              </div>
            </div>
            {!solar ? (
              <p className="mt-2 text-[10.5px] text-muted-foreground/70">
                {auto.latitude == null
                  ? t("auto.noLocationHint")
                  : t("auto.sunTimesUnavailable")}
              </p>
            ) : null}

            <div className="mt-4 space-y-3 rounded-xl border border-white/[0.055] bg-white/[0.02] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5" />
                  {t("auto.location")}
                </div>
                {supportsLocation ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-7 px-2 text-[10.5px]"
                    disabled={locating}
                    onClick={() => void handleUseCurrentLocation()}
                  >
                    {locating ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <LocateFixed className="h-3 w-3" />
                    )}
                    {locating
                      ? t("common.loading")
                      : t("auto.useCurrentLocation")}
                  </Button>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="lat" className="text-[10.5px] text-muted-foreground">
                    {t("auto.latitude")}
                    <span className="ml-0.5 text-red-400/80">*</span>
                  </Label>
                  <Input
                    id="lat"
                    inputMode="decimal"
                    value={latitude}
                    aria-invalid={locationErrors.latitude || undefined}
                    onChange={(event) => {
                      setLatitude(event.target.value);
                      clearLocationError("latitude");
                    }}
                    placeholder="30.2741"
                    className={cn(
                      "h-8 rounded-lg font-mono text-[12px]",
                      locationErrors.latitude &&
                        "border-red-400/50 focus-visible:border-red-400/60 focus-visible:ring-red-400/15",
                    )}
                  />
                  {locationErrors.latitude ? (
                    <p className="text-[10px] leading-none text-red-300">
                      {t("auto.fieldRequired", { field: t("auto.latitude") })}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="lon" className="text-[10.5px] text-muted-foreground">
                    {t("auto.longitude")}
                    <span className="ml-0.5 text-red-400/80">*</span>
                  </Label>
                  <Input
                    id="lon"
                    inputMode="decimal"
                    value={longitude}
                    aria-invalid={locationErrors.longitude || undefined}
                    onChange={(event) => {
                      setLongitude(event.target.value);
                      clearLocationError("longitude");
                    }}
                    placeholder="120.1551"
                    className={cn(
                      "h-8 rounded-lg font-mono text-[12px]",
                      locationErrors.longitude &&
                        "border-red-400/50 focus-visible:border-red-400/60 focus-visible:ring-red-400/15",
                    )}
                  />
                  {locationErrors.longitude ? (
                    <p className="text-[10px] leading-none text-red-300">
                      {t("auto.fieldRequired", { field: t("auto.longitude") })}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="space-y-1">
                <Label
                  htmlFor="location-label"
                  className="text-[10.5px] text-muted-foreground"
                >
                  {t("auto.locationLabel")}
                  <span className="ml-0.5 text-red-400/80">*</span>
                </Label>
                <Input
                  id="location-label"
                  value={locationLabel}
                  aria-invalid={locationErrors.label || undefined}
                  onChange={(event) => {
                    setLocationLabel(event.target.value);
                    clearLocationError("label");
                  }}
                  placeholder={t("auto.locationLabelPlaceholder")}
                  className={cn(
                    "h-8 rounded-lg text-[12px]",
                    locationErrors.label &&
                      "border-red-400/50 focus-visible:border-red-400/60 focus-visible:ring-red-400/15",
                  )}
                />
                {locationErrors.label ? (
                  <p className="text-[10px] leading-none text-red-300">
                    {t("auto.fieldRequired", { field: t("auto.locationLabel") })}
                  </p>
                ) : null}
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] leading-relaxed text-muted-foreground/70">
                  {t("auto.locationHint")}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="shrink-0"
                  onClick={() => void handleSaveLocation()}
                >
                  {t("common.save")}
                </Button>
              </div>
            </div>

            <div className="mt-4">
              <SliderRow
                label={t("auto.transition")}
                value={auto.transitionMinutes}
                min={5}
                max={60}
                step={5}
                unit={t("auto.transitionUnit")}
                onChange={(transitionMinutes) =>
                  void setAuto({ transitionMinutes })
                }
                hint={t("auto.transitionHint")}
              />
            </div>

            <div className="mt-3 grid gap-2">
              <div className="space-y-1">
                <Label className="text-[10.5px] text-muted-foreground">
                  {t("auto.dayPreset")}
                </Label>
                <Select
                  value={auto.dayPresetId}
                  onValueChange={(value) => void setAuto({ dayPresetId: value })}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {presets.map((preset) => (
                      <SelectItem key={preset.id} value={preset.id}>
                        {presetName(preset.id)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10.5px] text-muted-foreground">
                  {t("auto.nightPreset")}
                </Label>
                <Select
                  value={auto.nightPresetId}
                  onValueChange={(value) =>
                    void setAuto({ nightPresetId: value })
                  }
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {presets.map((preset) => (
                      <SelectItem key={preset.id} value={preset.id}>
                        {presetName(preset.id)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/70" />
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                {t("auto.sunAppliedNote")}
              </p>
            </div>
          </Card>
        </div>
      </div>

      <ScheduleEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        schedule={editing}
        presets={presets}
        onSave={handleSave}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("auto.deleteConfirmTitle", { name: deleting?.name ?? "" })}
        description={t("auto.deleteConfirmBody")}
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}
