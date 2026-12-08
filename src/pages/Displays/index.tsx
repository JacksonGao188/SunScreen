import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Info, Layers, MonitorOff, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { DisplayCard } from "@/components/display/DisplayCard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useDisplayStore } from "@/stores/displayStore";
import { usePresetStore } from "@/stores/presetStore";
import type { DisplayInfo } from "@/types";
import { toastSuccess } from "@/lib/toast";

export function DisplaysPage() {
  const { t } = useTranslation();
  const displays = useDisplayStore((state) => state.displays);
  const configs = useDisplayStore((state) => state.configs);
  const activeDisplayId = useDisplayStore((state) => state.activeDisplayId);
  const enabled = useDisplayStore((state) => state.enabled);
  const applying = useDisplayStore((state) => state.applying);
  const syncDisplays = useDisplayStore((state) => state.syncDisplays);
  const setSyncDisplays = useDisplayStore((state) => state.setSyncDisplays);
  const setActiveDisplay = useDisplayStore((state) => state.setActiveDisplay);
  const updateConfig = useDisplayStore((state) => state.updateConfig);
  const resetDisplay = useDisplayStore((state) => state.resetDisplay);
  const resetAll = useDisplayStore((state) => state.resetAll);
  const presets = usePresetStore((state) => state.presets);
  const [pendingReset, setPendingReset] = useState<DisplayInfo | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  const capabilities = displays[0]?.capabilities;

  const handleApplyPreset = async (display: DisplayInfo, presetId: string) => {
    const preset = presets.find((item) => item.id === presetId);
    if (!preset) return;
    updateConfig(display.id, preset.config);
    if (!useDisplayStore.getState().enabled) {
      await useDisplayStore.getState().setEnabled(true).catch(() => undefined);
    }
    const name = preset.isSystem
      ? t(`modes.${preset.id}.name`, { defaultValue: preset.name })
      : preset.name;
    toastSuccess(t("toasts.presetApplied", { name }));
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={t("displays.title")}
        subtitle={t("displays.subtitle")}
        actions={
          <>
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2">
              <Layers className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-[11.5px] text-muted-foreground">
                {t("displays.syncAll")}
              </span>
              <Switch
                checked={syncDisplays}
                onCheckedChange={(value) => void setSyncDisplays(value)}
              />
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmAll(true)}
              disabled={displays.length === 0}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t("displays.resetAll")}
            </Button>
          </>
        }
      />

      {syncDisplays ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-primary/15 bg-primary/[0.06] px-3.5 py-2.5 text-[11.5px] text-primary/90">
          <Layers className="h-3.5 w-3.5" />
          {t("displays.syncNotice")}
        </div>
      ) : null}

      {displays.length === 0 ? (
        <EmptyState
          icon={MonitorOff}
          title={t("displays.noDisplays")}
          description={t("displays.noDisplaysHint")}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {displays.map((display) => (
            <DisplayCard
              key={display.id}
              display={display}
              config={configs[display.id] ?? configs[activeDisplayId ?? ""] ?? {
                brightness: 100,
                colorTemperature: 6500,
                red: 100,
                green: 100,
                blue: 100,
                gamma: 2.2,
                saturation: 100,
                contrast: 1,
              }}
              active={display.id === activeDisplayId}
              enabled={enabled}
              applying={Boolean(applying[display.id])}
              onSelect={() => void setActiveDisplay(display.id)}
              onChange={(patch) => updateConfig(display.id, patch)}
              onReset={() => setPendingReset(display)}
              presets={presets}
              onApplyPreset={(preset) =>
                void handleApplyPreset(display, preset.id)
              }
            />
          ))}
        </div>
      )}

      {capabilities ? (
        <Card className="mt-4 p-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Info className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-foreground">
                {t("displays.platformNotes")}
              </div>
              <ul className="mt-2 space-y-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                <li>· {t("capabilities.softwareFilterHint")}</li>
                {!capabilities.hardwareBrightness ? (
                  <li>· {t("capabilities.softwareBrightnessHint")}</li>
                ) : null}
                {capabilities.saturation ? (
                  <li>· {t("capabilities.saturationApproxHint")}</li>
                ) : null}
                {!capabilities.systemWide ? (
                  <li>· {t("capabilities.appOnlyHint")}</li>
                ) : null}
              </ul>
              <p className="mt-2 text-[11px] text-muted-foreground/70">
                {t("displays.ccPageHint")}
              </p>
            </div>
          </div>
        </Card>
      ) : null}

      <ConfirmDialog
        open={pendingReset !== null}
        onOpenChange={(open) => {
          if (!open) setPendingReset(null);
        }}
        title={t("displays.resetConfirmTitle")}
        description={t("displays.resetConfirmBody")}
        destructive
        onConfirm={async () => {
          if (!pendingReset) return;
          try {
            await resetDisplay(pendingReset.id);
            setPendingReset(null);
            toastSuccess(t("toasts.displayReset"));
          } catch {
            // Reported by the global error toast.
          }
        }}
      />

      <ConfirmDialog
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title={t("displays.resetAllConfirmTitle")}
        description={t("displays.resetAllConfirmBody")}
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
