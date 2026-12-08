import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Loader2 } from "lucide-react";
import type { Preset, Schedule } from "@/types";
import type { ScheduleInput } from "@/services/scheduleService";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";

interface ScheduleEditorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  schedule?: Schedule | null;
  presets: Preset[];
  onSave: (input: ScheduleInput) => Promise<boolean>;
}

const NO_PRESET = "__none__";

export function ScheduleEditor({
  open,
  onOpenChange,
  schedule,
  presets,
  onSave,
}: ScheduleEditorProps) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [presetId, setPresetId] = useState<string>(NO_PRESET);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("18:00");
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const weekLabels = t("auto.weekdaysShort", {
    returnObjects: true,
  }) as string[];

  useEffect(() => {
    if (!open) return;
    setName(schedule?.name ?? "");
    setPresetId(schedule?.presetId ?? presets[0]?.id ?? NO_PRESET);
    setStartTime(schedule?.startTime ?? "09:00");
    setEndTime(schedule?.endTime ?? "18:00");
    setWeekdays(schedule?.weekdays?.length ? schedule.weekdays : [1, 2, 3, 4, 5]);
    setEnabled(schedule?.enabled ?? true);
    setError(null);
  }, [open, schedule?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleWeekday = (day: number) => {
    setWeekdays((current) =>
      current.includes(day)
        ? current.filter((value) => value !== day)
        : [...current, day].sort((a, b) => a - b),
    );
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setError(t("auto.nameRequired"));
      return;
    }
    if (weekdays.length === 0) {
      setError(t("auto.weekdayRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const success = await onSave({
        name: name.trim(),
        presetId: presetId === NO_PRESET ? null : presetId,
        startTime,
        endTime,
        weekdays,
        enabled,
      });
      if (success) onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {schedule ? t("auto.editTask") : t("auto.addTask")}
          </DialogTitle>
          <DialogDescription>{t("auto.tasksHint")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="schedule-name">{t("auto.taskName")}</Label>
            <Input
              id="schedule-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("auto.taskNamePlaceholder")}
              maxLength={80}
            />
          </div>

          <div className="space-y-1.5">
            <Label>{t("auto.preset")}</Label>
            <Select value={presetId} onValueChange={setPresetId}>
              <SelectTrigger>
                <SelectValue placeholder={t("auto.selectPreset")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_PRESET}>{t("common.none")}</SelectItem>
                {presets.map((preset) => {
                  const label = preset.isSystem
                    ? t(`modes.${preset.id}.name`, {
                        defaultValue: preset.name,
                      })
                    : preset.name;
                  return (
                    <SelectItem key={preset.id} value={preset.id}>
                      {label}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="start-time">{t("auto.startTime")}</Label>
              <Input
                id="start-time"
                type="time"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="end-time">{t("auto.endTime")}</Label>
              <Input
                id="end-time"
                type="time"
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
                className="font-mono"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t("auto.weekdays")}</Label>
            <div className="flex gap-1.5">
              {weekLabels.map((label, index) => {
                const day = index + 1;
                const active = weekdays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleWeekday(day)}
                    className={cn(
                      "h-8 flex-1 rounded-lg border text-[12px] font-medium transition-colors",
                      active
                        ? "border-primary/35 bg-primary/12 text-primary"
                        : "border-white/[0.06] bg-white/[0.025] text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-white/[0.055] bg-white/[0.02] px-3 py-2.5">
            <div>
              <div className="text-[12.5px] font-medium text-foreground">
                {enabled ? t("auto.taskEnabled") : t("auto.taskDisabled")}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {t("auto.weekdays")} · {weekdays.length}
              </div>
            </div>
            <Switch checked={enabled} onCheckedChange={setEnabled} />
          </div>
        </div>

        {error ? (
          <div className="rounded-lg border border-red-400/20 bg-red-400/[0.07] px-3 py-2 text-[12px] text-red-300">
            {error}
          </div>
        ) : null}

        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void handleSave()} disabled={busy}>
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            {t("auto.saveTask")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
