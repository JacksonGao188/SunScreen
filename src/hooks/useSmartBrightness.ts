import { useEffect } from "react";
import { useAppStore } from "@/stores/appStore";
import { useDisplayStore } from "@/stores/displayStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSmartBrightnessStore } from "@/stores/smartBrightnessStore";
import { displaySupportsControl } from "@/lib/display";
import {
  BRIGHTNESS_DEBOUNCE,
  BRIGHTNESS_TRANSITION_MS,
  SCORE_DEBOUNCE,
  SMART_BRIGHTNESS_INTERVAL_MS,
  TRANSITION_STEP_MS,
  comfortScore,
  easeOutCubic,
  targetBrightness,
} from "@/lib/smartBrightness";
import { normalizeError } from "@/services/backend";
import { screenService } from "@/services/screenService";
import { DEFAULT_COLOR_CONFIG, type DisplayInfo } from "@/types";

/**
 * Samples screen content while smart brightness is enabled and animates a
 * temporary brightness override that tracks the near-white/near-black ratio.
 *
 * Each change is eased over ~500 ms so the adjustment is perceptible but not
 * jarring. The override never touches the saved preset: when the feature is
 * turned off (or eye care is), the base configuration is re-applied.
 */
export function useSmartBrightness() {
  const loaded = useSettingsStore((state) => state.loaded);
  const enabled = useSettingsStore((state) => state.smartBrightness);
  const eyeCare = useDisplayStore((state) => state.enabled);
  const supported = useAppStore(
    (state) => state.info?.supportsScreenSampling ?? false,
  );

  useEffect(() => {
    if (!loaded) return;
    if (!enabled) {
      useSmartBrightnessStore.getState().reset();
      return;
    }
    if (!supported) {
      useSmartBrightnessStore.getState().setPermission("unsupported");
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const lastTargets = new Map<
      string,
      {
        target: number;
        base: number;
        score: number;
        strength: number;
        min: number;
        max: number;
      }
    >();
    const currentValues = new Map<string, number>();
    const animationTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const applyQueues = new Map<string, Promise<unknown>>();

    const cancelAnimation = (displayId: string) => {
      const existing = animationTimers.get(displayId);
      if (existing) clearTimeout(existing);
      animationTimers.delete(displayId);
    };

    // Serialize per-display applies so transition frames cannot land out of
    // order. Tasks started after cleanup are dropped.
    const queueApply = (display: DisplayInfo, brightness: number) => {
      const run = () => {
        if (cancelled) return;
        void (async () => {
          const ok = await useDisplayStore
            .getState()
            .applyAdaptiveBrightness(display.id, brightness);
          if (!ok && !cancelled) {
            useSmartBrightnessStore
              .getState()
              .setError(
                useDisplayStore.getState().error?.message ??
                  "Failed to apply brightness.",
              );
          }
        })();
      };
      const previous = applyQueues.get(display.id) ?? Promise.resolve();
      applyQueues.set(
        display.id,
        previous.then(run, run),
      );
    };

    const animateTo = (display: DisplayInfo, target: number, base: number) => {
      cancelAnimation(display.id);
      const from = currentValues.get(display.id) ?? base;
      if (Math.abs(target - from) < 0.5) {
        currentValues.set(display.id, target);
        return;
      }
      const startedAt = performance.now();
      const step = () => {
        if (cancelled) return;
        const progress = Math.min(
          1,
          (performance.now() - startedAt) / BRIGHTNESS_TRANSITION_MS,
        );
        const value = from + (target - from) * easeOutCubic(progress);
        currentValues.set(display.id, value);
        useSmartBrightnessStore
          .getState()
          .updateAppliedBrightness(display.id, value);
        queueApply(display, value);
        if (progress < 1) {
          animationTimers.set(
            display.id,
            setTimeout(step, TRANSITION_STEP_MS),
          );
        } else {
          animationTimers.delete(display.id);
          currentValues.set(display.id, target);
          useSmartBrightnessStore
            .getState()
            .updateAppliedBrightness(display.id, target);
        }
      };
      step();
    };

    const restoreBases = () => {
      const displayIds = [...lastTargets.keys()];
      for (const displayId of displayIds) cancelAnimation(displayId);
      lastTargets.clear();
      currentValues.clear();

      // Let any in-flight transition frame settle before putting the base
      // brightness back, so an old frame cannot land after the restore.
      const pending = Promise.allSettled([...applyQueues.values()]);
      void pending.then(() => {
        const state = useDisplayStore.getState();
        // Eye care off already restores every display; a preset preview owns
        // the screen until it closes, so leave it alone.
        if (!state.enabled || state.previewing) return;
        for (const displayId of displayIds) {
          void state.applyDisplay(displayId, true);
        }
      });
    };

    let ticking = false;
    const tick = async () => {
      if (cancelled || ticking) return;
      ticking = true;
      try {
        const displayState = useDisplayStore.getState();
        if (!displayState.enabled || displayState.previewing) return;
        if (!useSettingsStore.getState().smartBrightness) return;

        const smart = useSmartBrightnessStore.getState();
        try {
          const granted = await screenService.checkPermission();
          if (cancelled) return;
          if (!granted) {
            smart.setPermission("denied");
            return;
          }
          smart.setPermission("granted");
        } catch (error) {
          if (cancelled) return;
          smart.setPermission(
            normalizeError(error).code === "UNSUPPORTED"
              ? "unsupported"
              : "denied",
          );
          return;
        }

        for (const display of displayState.displays) {
          if (cancelled) return;
          if (!displaySupportsControl(display.capabilities)) continue;
          try {
            const sample = await screenService.sample(display.platformId);
            if (cancelled) return;
            const latest = useDisplayStore.getState();
            if (!latest.enabled || latest.previewing) return;

            const settings = useSettingsStore.getState();
            const bounds = {
              min: settings.smartBrightnessMin,
              max: settings.smartBrightnessMax,
            };
            const strength = settings.smartBrightnessStrength;
            const base =
              latest.configs[display.id]?.brightness ??
              DEFAULT_COLOR_CONFIG.brightness;
            const score = comfortScore(sample);
            const target = targetBrightness(base, sample, bounds, strength);
            const previous = lastTargets.get(display.id);
            const baseChanged =
              previous !== undefined && previous.base !== base;
            const strengthChanged =
              previous !== undefined && previous.strength !== strength;
            const boundsChanged =
              previous !== undefined &&
              (previous.min !== bounds.min || previous.max !== bounds.max);
            if (baseChanged) {
              // Applying the new preset already put the screen at the new base.
              currentValues.set(display.id, base);
            }

            // A successful sample always refreshes the visible status and
            // clears any stale error, even when the debounce skips an
            // adjustment.
            useSmartBrightnessStore.getState().setError(null);
            useSmartBrightnessStore.getState().setMetrics({
              displayId: display.id,
              whiteRatio: sample.whiteRatio,
              blackRatio: sample.blackRatio,
              baseBrightness: base,
              targetBrightness: target,
              appliedBrightness: currentValues.get(display.id) ?? target,
              score,
              updatedAt: Date.now(),
            });

            // Debounce: ignore small content changes that would not produce a
            // visible brightness difference.
            if (
              previous !== undefined &&
              !baseChanged &&
              !boundsChanged &&
              !strengthChanged &&
              Math.abs(score - previous.score) < SCORE_DEBOUNCE &&
              Math.abs(target - previous.target) < BRIGHTNESS_DEBOUNCE
            ) {
              continue;
            }

            lastTargets.set(display.id, {
              target,
              base,
              score,
              strength,
              min: bounds.min,
              max: bounds.max,
            });
            animateTo(display, target, base);
          } catch (error) {
            if (cancelled) return;
            const normalized = normalizeError(error);
            if (normalized.code === "PERMISSION_DENIED") {
              useSmartBrightnessStore.getState().setPermission("denied");
              restoreBases();
              return;
            }
            useSmartBrightnessStore.getState().setError(normalized.message);
            // Transient failures (display asleep, capture busy) are retried on
            // the next tick without disturbing the current brightness.
          }
        }
      } finally {
        ticking = false;
      }
    };

    void tick();
    timer = setInterval(() => void tick(), SMART_BRIGHTNESS_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      restoreBases();
    };
  }, [enabled, eyeCare, loaded, supported]);
}
