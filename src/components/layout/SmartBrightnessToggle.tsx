import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Gauge, HelpCircle } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAppStore } from "@/stores/appStore";
import { useDisplayStore } from "@/stores/displayStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSmartBrightnessStore } from "@/stores/smartBrightnessStore";
import { normalizeError } from "@/services/backend";
import { screenService } from "@/services/screenService";
import { toastError, toastErrorWithAction } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Compact sidebar control; smart brightness applies to every eye care mode. */
export function SmartBrightnessToggle() {
  const { t } = useTranslation();
  const supported = useAppStore(
    (state) => state.info?.supportsScreenSampling ?? false,
  );
  const enabled = useSettingsStore((state) => state.smartBrightness);
  const setSmartBrightness = useSettingsStore(
    (state) => state.setSmartBrightness,
  );
  const eyeCareEnabled = useDisplayStore((state) => state.enabled);
  const activeDisplayId = useDisplayStore((state) => state.activeDisplayId);
  const displays = useDisplayStore((state) => state.displays);
  const permission = useSmartBrightnessStore((state) => state.permission);
  const metricsMap = useSmartBrightnessStore((state) => state.metrics);
  const lastError = useSmartBrightnessStore((state) => state.lastError);
  const [busy, setBusy] = useState(false);

  const openSettings = () => {
    void screenService.openSettings().catch((error) => {
      toastError(normalizeError(error));
    });
  };

  const notifyDenied = () => {
    toastErrorWithAction(
      t("eyeCare.smartBrightness.permissionDenied"),
      t("eyeCare.smartBrightness.openSettings"),
      openSettings,
    );
  };

  const handleToggle = async (next: boolean) => {
    if (!next) {
      await setSmartBrightness(false);
      return;
    }
    if (!supported) return;
    setBusy(true);
    try {
      let granted = await screenService.checkPermission();
      if (!granted) granted = await screenService.requestPermission();
      useSmartBrightnessStore
        .getState()
        .setPermission(granted ? "granted" : "denied");
      if (!granted) {
        notifyDenied();
        return;
      }
      await setSmartBrightness(true);
    } catch (error) {
      useSmartBrightnessStore.getState().setPermission("denied");
      toastErrorWithAction(
        normalizeError(error),
        t("eyeCare.smartBrightness.openSettings"),
        openSettings,
      );
    } finally {
      setBusy(false);
    }
  };

  const requestPermission = async () => {
    setBusy(true);
    try {
      let granted = await screenService.requestPermission();
      if (!granted) granted = await screenService.checkPermission();
      useSmartBrightnessStore
        .getState()
        .setPermission(granted ? "granted" : "denied");
      if (granted) {
        await setSmartBrightness(true);
      } else {
        notifyDenied();
        openSettings();
      }
    } catch (error) {
      useSmartBrightnessStore.getState().setPermission("denied");
      toastErrorWithAction(
        normalizeError(error),
        t("eyeCare.smartBrightness.openSettings"),
        openSettings,
      );
    } finally {
      setBusy(false);
    }
  };

  const denied = supported && permission === "denied";
  const waiting = enabled && !eyeCareEnabled;
  const displayId =
    activeDisplayId ??
    displays.find((display) => display.isPrimary)?.id ??
    displays[0]?.id;
  const metrics = displayId ? metricsMap[displayId] : undefined;

  return (
    <div className="rounded-xl border border-white/[0.055] bg-white/[0.025] px-2.5 py-2">
      <div className="flex items-center gap-2">
        <Gauge
          className={cn(
            "h-3.5 w-3.5 shrink-0",
            enabled ? "text-primary" : "text-primary/70",
          )}
        />
        <span
          className={cn(
            "truncate text-[11.5px] font-medium",
            enabled ? "text-foreground/90" : "text-muted-foreground/90",
          )}
        >
          {t("eyeCare.smartBrightness.title")}
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={t("eyeCare.smartBrightness.about")}
              className="flex h-4 w-4 cursor-help items-center justify-center rounded-full text-muted-foreground/45 transition-colors hover:text-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <HelpCircle className="h-3 w-3" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" align="start" className="space-y-1.5">
            <p>{t("eyeCare.smartBrightness.description")}</p>
            <p className="text-muted-foreground/80">
              {t("eyeCare.smartBrightness.appliesToAll")}
            </p>
            <p className="text-muted-foreground/70">
              {t("eyeCare.smartBrightness.rangeNote")}
            </p>
            <p className="text-muted-foreground/70">
              {t("eyeCare.smartBrightness.privacyNote")}
            </p>
            {!supported ? (
              <p className="text-amber-300">
                {t("eyeCare.smartBrightness.unsupported")}
              </p>
            ) : null}
            {denied ? (
              <p className="text-amber-300">
                {t("eyeCare.smartBrightness.permissionDenied")}
              </p>
            ) : null}
            {waiting ? (
              <p className="text-amber-300/90">
                {t("eyeCare.smartBrightness.waitingEyeCare")}
              </p>
            ) : null}
          </TooltipContent>
        </Tooltip>
        <Switch
          className="ml-auto"
          checked={enabled}
          disabled={!supported || busy}
          onCheckedChange={(value) => void handleToggle(value)}
          aria-label={t("eyeCare.smartBrightness.title")}
        />
      </div>
      {denied ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void requestPermission()}
          className="mt-1.5 flex w-full items-center gap-1.5 rounded-md px-1 text-start text-[10px] leading-none text-amber-300/90 transition-colors hover:text-amber-200 disabled:opacity-50"
        >
          <span className="h-1 w-1 shrink-0 rounded-full bg-amber-400" />
          <span className="truncate">
            {t("eyeCare.smartBrightness.grantPermission")}
          </span>
        </button>
      ) : enabled ? (
        <div className="mt-1.5 flex min-w-0 items-center gap-1.5 px-1 text-[10px] leading-none text-muted-foreground/70">
          {!eyeCareEnabled ? (
            <span className="truncate text-amber-300/80">
              {t("eyeCare.smartBrightness.waitingEyeCare")}
            </span>
          ) : lastError ? (
            <span
              className="truncate text-amber-300/90"
              title={lastError}
            >
              ⚠ {t("eyeCare.smartBrightness.sampleFailed")}
            </span>
          ) : metrics ? (
            <>
              <span className="h-1 w-1 shrink-0 rounded-full bg-emerald-400/80" />
              <span className="font-mono tabular-nums">
                S {metrics.score.toFixed(2)}
              </span>
              <span className="text-muted-foreground/35">·</span>
              <span className="font-mono tabular-nums">
                {Math.round(metrics.appliedBrightness)}%
                {Math.round(metrics.appliedBrightness) !==
                Math.round(metrics.targetBrightness)
                  ? ` → ${Math.round(metrics.targetBrightness)}%`
                  : null}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground/50">…</span>
          )}
        </div>
      ) : null}
    </div>
  );
}
