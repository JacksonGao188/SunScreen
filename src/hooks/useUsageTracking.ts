import { useEffect } from "react";
import { usageService } from "@/services/usageService";
import { useDisplayStore } from "@/stores/displayStore";
import { usePresetStore } from "@/stores/presetStore";
import { isSameConfig } from "@/types";

const FLUSH_SECONDS = 300;
const MIN_SECONDS = 30;

function currentMode(): string {
  const display = useDisplayStore.getState();
  const activeId = display.activeDisplayId;
  if (!activeId) return "custom";
  const config = display.configs[activeId];
  if (!config) return "custom";
  const preset = usePresetStore
    .getState()
    .presets.find((item) => isSameConfig(item.config, config));
  return preset?.id ?? "custom";
}

/**
 * Records eye-care usage in local chunks so statistics survive crashes and
 * never depend on screen content. No-op when recording is disabled.
 */
export function useUsageTracking(enabled: boolean, active: boolean) {
  useEffect(() => {
    if (!enabled || !active) return;

    let session: { start: Date; mode: string } | null = null;

    const flush = (end: Date) => {
      if (!session) return;
      const seconds = (end.getTime() - session.start.getTime()) / 1000;
      if (seconds >= MIN_SECONDS) {
        void usageService
          .log(session.mode, session.start, end)
          .catch(() => undefined);
      }
      session = null;
    };

    const sync = () => {
      const eyeCare = useDisplayStore.getState().enabled;
      if (!eyeCare) {
        flush(new Date());
        return;
      }
      const mode = currentMode();
      if (!session) {
        session = { start: new Date(), mode };
      } else if (session.mode !== mode) {
        flush(new Date());
        session = { start: new Date(), mode };
      }
    };

    sync();
    const unsubscribeDisplay = useDisplayStore.subscribe(sync);
    const unsubscribePresets = usePresetStore.subscribe(sync);

    const timer = setInterval(() => {
      if (!session) {
        sync();
        return;
      }
      const now = new Date();
      if ((now.getTime() - session.start.getTime()) / 1000 >= FLUSH_SECONDS) {
        const finished = session;
        void usageService
          .log(finished.mode, finished.start, now)
          .catch(() => undefined);
        session = { start: now, mode: finished.mode };
      }
    }, 30_000);

    const onUnload = () => flush(new Date());
    window.addEventListener("beforeunload", onUnload);

    return () => {
      unsubscribeDisplay();
      unsubscribePresets();
      clearInterval(timer);
      window.removeEventListener("beforeunload", onUnload);
      flush(new Date());
    };
  }, [enabled, active]);
}
