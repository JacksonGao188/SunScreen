import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Eye, SkipForward, TimerReset } from "lucide-react";
import { useReminderStore } from "@/stores/reminderStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { Button } from "@/components/ui/button";
import { formatClock } from "@/lib/utils";

interface BreakOverlayViewProps {
  remaining: number;
  breakSeconds: number;
  onClose: () => void;
  onSkip: () => void;
  onSnooze: () => void;
}

/** Full-bleed break reminder, shared by the in-app overlay and the native
 * per-monitor fullscreen overlay windows. */
export function BreakOverlayView({
  remaining,
  breakSeconds,
  onClose,
  onSkip,
  onSnooze,
}: BreakOverlayViewProps) {
  const { t } = useTranslation();
  const total = Math.max(1, remaining);
  const progress = Math.min(1, Math.max(0, remaining / Math.max(5, breakSeconds)));

  return (
    <div className="break-overlay fixed inset-0 z-[100] flex flex-col items-center justify-center px-8 text-center">
      <div className="relative mb-8 flex h-40 w-40 items-center justify-center">
        <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full -rotate-90">
          <circle
            cx="60"
            cy="60"
            r="54"
            fill="none"
            stroke="rgba(255,255,255,0.07)"
            strokeWidth="4"
          />
          <circle
            cx="60"
            cy="60"
            r="54"
            fill="none"
            stroke="hsl(var(--primary))"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={2 * Math.PI * 54}
            strokeDashoffset={(1 - progress) * 2 * Math.PI * 54}
            className="transition-[stroke-dashoffset] duration-1000 ease-linear"
          />
        </svg>
        <div className="flex flex-col items-center">
          <Eye className="mb-2 h-6 w-6 text-primary/80" />
          <span className="font-mono text-4xl font-medium tabular-nums tracking-tight text-foreground">
            {formatClock(total)}
          </span>
          <span className="mt-1 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            {t("breaks.breakPhase")}
          </span>
        </div>
      </div>

      <h2 className="text-2xl font-semibold tracking-tight text-foreground">
        {t("breaks.overlayTitle")}
      </h2>
      <p className="mt-3 max-w-md text-[14px] leading-relaxed text-muted-foreground">
        {t("breaks.overlayBody")}
      </p>

      <div className="mt-8 flex items-center gap-2.5">
        <Button variant="secondary" onClick={onClose}>
          {t("common.close")}
        </Button>
        <Button variant="outline" onClick={onSkip}>
          <SkipForward className="h-4 w-4" />
          {t("breaks.overlaySkip")}
        </Button>
        <Button onClick={onSnooze}>
          <TimerReset className="h-4 w-4" />
          {t("breaks.overlaySnooze")}
        </Button>
      </div>
    </div>
  );
}

export function BreakOverlay({ suppressed = false }: { suppressed?: boolean }) {
  const overlayOpen = useReminderStore((state) => state.overlayOpen);
  const phase = useReminderStore((state) => state.phase);
  const remaining = useReminderStore((state) => state.overlayRemaining);
  const skipBreak = useReminderStore((state) => state.skipBreak);
  const snooze = useReminderStore((state) => state.snooze);
  const dismissOverlay = useReminderStore((state) => state.dismissOverlay);
  const breakSeconds = useSettingsStore((state) => state.reminder.breakSeconds);

  useEffect(() => {
    if (!overlayOpen || suppressed) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismissOverlay();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [overlayOpen, suppressed, dismissOverlay]);

  if (suppressed || !overlayOpen || phase !== "break") return null;

  return (
    <BreakOverlayView
      remaining={remaining}
      breakSeconds={breakSeconds}
      onClose={dismissOverlay}
      onSkip={skipBreak}
      onSnooze={snooze}
    />
  );
}
