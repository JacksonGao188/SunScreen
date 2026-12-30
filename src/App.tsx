import { useEffect, useRef, useState } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/layout/AppShell";
import { BreakOverlay } from "@/components/common/BreakOverlay";
import { BreakOverlayWindow } from "@/components/common/BreakOverlayWindow";
import { breakOverlayService } from "@/services/breakOverlayService";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { DashboardPage } from "@/pages/Dashboard";
import { DisplaysPage } from "@/pages/Displays";
import { EyeCarePage } from "@/pages/EyeCare";
import { AutomationPage } from "@/pages/Automation";
import { BreaksPage } from "@/pages/Breaks";
import { StatisticsPage } from "@/pages/Statistics";
import { SettingsPage } from "@/pages/Settings";
import { useSettingsStore } from "@/stores/settingsStore";
import { useDisplayStore } from "@/stores/displayStore";
import { usePresetStore } from "@/stores/presetStore";
import { useSchedulerStore } from "@/stores/schedulerStore";
import { useReminderStore } from "@/stores/reminderStore";
import { useAppStore } from "@/stores/appStore";
import { applyAppearance, watchSystemTheme } from "@/lib/theme";
import { isTauri, normalizeError } from "@/services/backend";
import { refreshMenus } from "@/services/menuService";
import { refreshTray } from "@/services/trayService";
import { screenService } from "@/services/screenService";
import { useSmartBrightnessStore } from "@/stores/smartBrightnessStore";
import { normalizeAccelerator } from "@/lib/shortcut";
import { useUsageTracking } from "@/hooks/useUsageTracking";
import { useSmartBrightness } from "@/hooks/useSmartBrightness";
import {
  toastError,
  toastErrorWithAction,
  toastInfo,
  toastSuccess,
  toastUpdate,
} from "@/lib/toast";
import {
  checkForUpdates,
  markUpdateChecked,
  openUpdatePage,
  shouldAutoCheck,
} from "@/services/updateService";
import {
  DEFAULT_COLOR_CONFIG,
  isRtlLanguage,
  isSameConfig,
  MAX_COLOR_TEMPERATURE,
  MIN_COLOR_TEMPERATURE,
} from "@/types";
import i18n from "@/locales";
import { clamp } from "@/lib/utils";

interface TrayPayload {
  action: "toggle-eye-care" | "toggle-smart-brightness" | "apply-preset";
  presetId?: string;
}

function isBreakOverlayWindow(): boolean {
  return (
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("break-overlay")
  );
}

/** Broadcasts the break countdown to the native per-monitor overlay windows. */
async function emitBreakOverlayState() {
  if (!isTauri()) return;
  try {
    const { emit } = await import("@tauri-apps/api/event");
    const state = useReminderStore.getState();
    const reminder = useSettingsStore.getState().reminder;
    await emit("break-overlay-state", {
      open: state.overlayOpen && state.phase === "break",
      phase: state.phase,
      remaining: state.overlayOpen ? state.overlayRemaining : state.remaining,
      breakSeconds: reminder.breakSeconds,
    });
  } catch {
    // Event API unavailable: the in-app overlay remains as fallback.
  }
}

export default function App() {
  if (isBreakOverlayWindow()) {
    return <BreakOverlayWindow />;
  }
  return <MainApp />;
}

function MainApp() {
  const { t } = useTranslation();
  const [initialized, setInitialized] = useState(false);
  const started = useRef(false);
  const theme = useSettingsStore((state) => state.theme);
  const themeColor = useSettingsStore((state) => state.themeColor);
  const language = useSettingsStore((state) => state.language);
  const settingsLoaded = useSettingsStore((state) => state.loaded);
  const reminder = useSettingsStore((state) => state.reminder);
  const usageRecording = useSettingsStore((state) => state.usageRecording);
  const displayError = useDisplayStore((state) => state.error);
  const presetError = usePresetStore((state) => state.error);
  const presets = usePresetStore((state) => state.presets);
  const scheduleError = useSchedulerStore((state) => state.error);
  const settingsError = useSettingsStore((state) => state.error);
  const breakSignal = useReminderStore((state) => state.breakSignal);
  const overlayOpen = useReminderStore((state) => state.overlayOpen);
  const phase = useReminderStore((state) => state.phase);
  const overlayRemaining = useReminderStore(
    (state) => state.overlayRemaining,
  );
  const appInfo = useAppStore((state) => state.info);
  const lastBreakSignal = useRef(breakSignal);
  const [nativeOverlay, setNativeOverlay] = useState<
    "idle" | "opening" | "open" | "failed"
  >("idle");
  const overlayRequest = useRef(0);

  useUsageTracking(usageRecording, initialized);
  useSmartBrightness();

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        await useSettingsStore.getState().load();
        const settings = useSettingsStore.getState();
        await i18n.changeLanguage(settings.language);
        applyAppearance(settings.theme, settings.themeColor);
        await useAppStore.getState().load();
        await usePresetStore.getState().load();
        await Promise.all([
          useDisplayStore.getState().load(),
          useSchedulerStore.getState().load(),
        ]);
        useReminderStore.getState().configure();
      } finally {
        setInitialized(true);
      }
    })();
  }, []);

  useEffect(() => {
    applyAppearance(theme, themeColor);
    if (theme !== "system") return;
    return watchSystemTheme(() => applyAppearance(theme, themeColor));
  }, [theme, themeColor]);

  // Notify about Mac App Store updates at most once a day. Automatic checks
  // stay silent on failure; the Settings page has a manual check that reports
  // errors and lets the user open the App Store. The hourly tick means a tray
  // app left running for days still learns about new releases.
  useEffect(() => {
    if (!initialized) return;
    const info = useAppStore.getState().info;
    if (!info || info.platform !== "macos") return;

    let cancelled = false;
    let checking = false;

    const run = () => {
      if (cancelled || checking || !shouldAutoCheck()) return;
      checking = true;
      void (async () => {
        try {
          const result = await checkForUpdates({
            currentVersion: info.version,
            bundleId: info.bundleId,
            language,
          });
          if (cancelled) return;
          markUpdateChecked();
          if (result.updateAvailable && result.latestVersion) {
            toastUpdate(
              t("settings.updateAvailable", { version: result.latestVersion }),
              t("settings.updateInStore"),
              () => void openUpdatePage().catch(() => undefined),
            );
          }
        } catch {
          // Network hiccups must not interrupt the app.
        } finally {
          checking = false;
        }
      })();
    };

    const initial = setTimeout(run, 4_000);
    const interval = setInterval(run, 60 * 60 * 1_000);
    return () => {
      cancelled = true;
      clearTimeout(initial);
      clearInterval(interval);
    };
  }, [initialized, language, t]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = isRtlLanguage(language) ? "rtl" : "ltr";
    void i18n.changeLanguage(language);
  }, [language]);

  useEffect(() => {
    if (!initialized) return;
    // Keep the native app/tray menus in sync with language and presets.
    void refreshMenus(language);
  }, [initialized, language, presets]);

  useEffect(() => {
    if (!initialized) return;
    // Rebuild the tray menu shortly after the applied colors or eye-care state
    // change, so the active preset checkmark tracks manual edits too. The
    // debounce keeps slider drags from rebuilding the native menu per frame.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void refreshTray();
      }, 250);
    };
    const unsubscribeDisplay = useDisplayStore.subscribe((state, prev) => {
      if (state.configs !== prev.configs || state.enabled !== prev.enabled) {
        schedule();
      }
    });
    const unsubscribePreset = usePresetStore.subscribe((state, prev) => {
      if (state.activePresetId !== prev.activePresetId) schedule();
    });
    return () => {
      unsubscribeDisplay();
      unsubscribePreset();
      if (timer) clearTimeout(timer);
    };
  }, [initialized]);

  useEffect(() => {
    if (!settingsLoaded) return;
    useReminderStore.getState().configure();
  }, [reminder, settingsLoaded]);

  // Fullscreen break reminder: on desktop, cover every connected monitor with
  // a native overlay window. On mobile/browser the in-app overlay stays.
  const overlayWindowVisible = overlayOpen && phase === "break";
  const nativeOverlaySupported =
    isTauri() && !!appInfo && appInfo.platform !== "ios";
  const shouldUseNativeOverlay =
    overlayWindowVisible && reminder.fullscreen && nativeOverlaySupported;

  useEffect(() => {
    if (!initialized || !nativeOverlaySupported) return;
    if (shouldUseNativeOverlay) {
      if (nativeOverlay !== "idle") return;
      const token = ++overlayRequest.current;
      setNativeOverlay("opening");
      void breakOverlayService
        .open(overlayRemaining, reminder.breakSeconds)
        .then((count) => {
          if (token !== overlayRequest.current) return;
          if (count > 0) {
            setNativeOverlay("open");
            void emitBreakOverlayState();
          } else {
            setNativeOverlay("failed");
          }
        })
        .catch(() => {
          if (token !== overlayRequest.current) return;
          setNativeOverlay("failed");
        });
      return;
    }
    if (nativeOverlay !== "idle") {
      overlayRequest.current += 1;
      setNativeOverlay("idle");
      void breakOverlayService.close().catch(() => undefined);
    }
  }, [
    initialized,
    nativeOverlaySupported,
    shouldUseNativeOverlay,
    nativeOverlay,
    overlayRemaining,
    reminder.breakSeconds,
  ]);

  useEffect(() => {
    if (nativeOverlay !== "opening" && nativeOverlay !== "open") return;
    void emitBreakOverlayState();
  }, [
    nativeOverlay,
    overlayOpen,
    phase,
    overlayRemaining,
    reminder.breakSeconds,
  ]);

  // Native overlay windows ask for the current state once their listener is
  // ready and forward user actions (close / skip / snooze) back to the store.
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    void (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        const readyUnlisten = await listen("break-overlay-ready", () => {
          void emitBreakOverlayState();
        });
        const actionUnlisten = await listen<string>(
          "break-overlay-action",
          (event) => {
            if (disposed) return;
            const reminderStore = useReminderStore.getState();
            if (event.payload === "skip") {
              reminderStore.skipBreak();
            } else if (event.payload === "snooze") {
              reminderStore.snooze();
            } else if (event.payload === "dismiss") {
              reminderStore.dismissOverlay();
            }
          },
        );
        if (disposed) {
          readyUnlisten();
          actionUnlisten();
          return;
        }
        unlisteners.push(readyUnlisten, actionUnlisten);
      } catch {
        // Event API unavailable outside Tauri.
      }
    })();
    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, []);

  useEffect(() => {
    if (breakSignal <= lastBreakSignal.current) {
      lastBreakSignal.current = breakSignal;
      return;
    }
    lastBreakSignal.current = breakSignal;
    toastInfo(t("breaks.breakToast"));
  }, [breakSignal, t]);

  useEffect(() => {
    if (displayError) {
      toastError(displayError);
      useDisplayStore.getState().clearError();
    }
  }, [displayError]);

  useEffect(() => {
    if (presetError) {
      toastError(presetError);
      usePresetStore.getState().clearError();
    }
  }, [presetError]);

  useEffect(() => {
    if (scheduleError) {
      toastError(scheduleError);
      useSchedulerStore.getState().clearError();
    }
  }, [scheduleError]);

  useEffect(() => {
    if (settingsError) {
      toastError(settingsError);
      useSettingsStore.getState().clearError();
    }
  }, [settingsError]);

  // Automation engine. Besides the periodic tick, run immediately when the
  // schedule list or automation settings change, and when the window becomes
  // visible again after being hidden to the tray.
  useEffect(() => {
    if (!initialized) return;
    const run = () => {
      void useSchedulerStore.getState().runEngine();
    };
    run();
    const timer = setInterval(run, 30_000);
    const unsubscribeSchedules = useSchedulerStore.subscribe((state, prev) => {
      if (state.schedules !== prev.schedules) run();
    });
    const unsubscribeSettings = useSettingsStore.subscribe((state, prev) => {
      if (state.auto !== prev.auto) run();
    });
    const handleVisibility = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", run);
    return () => {
      clearInterval(timer);
      unsubscribeSchedules();
      unsubscribeSettings();
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", run);
    };
  }, [initialized]);

  // Hot-plug safety net: some platforms have no reliable display event.
  useEffect(() => {
    if (!initialized) return;
    const timer = setInterval(() => {
      void useDisplayStore.getState().refreshDisplays();
    }, 5 * 60_000);
    return () => clearInterval(timer);
  }, [initialized]);

  // A display plugged in while the window was unfocused should appear as soon
  // as the user comes back.
  useEffect(() => {
    if (!initialized || !isTauri()) return;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const unlisten = await getCurrentWindow().onFocusChanged((event) => {
          if (event.payload) {
            void useDisplayStore.getState().refreshDisplays();
          }
        });
        if (cancelled) {
          unlisten();
        } else {
          dispose = unlisten;
        }
      } catch {
        // Window API unavailable: the polling interval still covers hot-plug.
      }
    })();
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [initialized]);

  // Low-frequency heartbeat: recover gamma after wake without hammering the
  // native API (a display event is handled separately).
  useEffect(() => {
    if (!initialized) return;
    const timer = setInterval(() => {
      void useDisplayStore.getState().reapply();
    }, 5 * 60_000);
    return () => clearInterval(timer);
  }, [initialized]);

  // Tauri events: display changes, tray actions, global shortcuts.
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const isMac = navigator.userAgent.includes("Mac");
    const handleShortcut = (accelerator: string) => {
      const normalized = normalizeAccelerator(accelerator, isMac);
      const shortcut = useSettingsStore
        .getState()
        .shortcuts.find(
          (item) =>
            item.enabled &&
            normalizeAccelerator(item.accelerator, isMac) === normalized,
        );
      if (!shortcut) return;

      const display = useDisplayStore.getState();
      const activeId = display.activeDisplayId;
      const activeConfig = activeId
        ? display.configs[activeId] ?? DEFAULT_COLOR_CONFIG
        : DEFAULT_COLOR_CONFIG;

      switch (shortcut.action) {
        case "toggle_eye_care": {
          void display
            .setEnabled(!display.enabled)
            .then(() => {
              toastSuccess(
                useDisplayStore.getState().enabled
                  ? t("toasts.eyeCareOn")
                  : t("toasts.eyeCareOff"),
              );
            })
            .catch(() => undefined);
          break;
        }
        case "next_preset": {
          const presetState = usePresetStore.getState();
          const presets = presetState.presets.filter(
            (preset) => preset.isSystem,
          );
          if (presets.length === 0) break;
          const selected = presets.find(
            (preset) =>
              preset.id === presetState.activePresetId &&
              isSameConfig(preset.config, activeConfig),
          );
          const index = selected
            ? presets.findIndex((preset) => preset.id === selected.id)
            : presets.findIndex((preset) =>
                isSameConfig(preset.config, activeConfig),
              );
          const next = presets[(index + 1) % presets.length];
          void usePresetStore
            .getState()
            .applyPreset(next)
            .then(() => {
              const name = next.isSystem
                ? t(`modes.${next.id}.name`, { defaultValue: next.name })
                : next.name;
              toastSuccess(t("toasts.presetApplied", { name }));
            })
            .catch(() => undefined);
          break;
        }
        case "reset_all_displays": {
          void useDisplayStore
            .getState()
            .resetAll()
            .then(() => toastSuccess(t("toasts.allRestored")))
            .catch(() => undefined);
          break;
        }
        case "brightness_up":
        case "brightness_down":
        case "temperature_up":
        case "temperature_down": {
          if (!activeId) break;
          if (
            shortcut.action === "brightness_up" ||
            shortcut.action === "brightness_down"
          ) {
            const delta = shortcut.action === "brightness_up" ? 5 : -5;
            display.updateConfig(activeId, {
              brightness: clamp(activeConfig.brightness + delta, 0, 100),
            });
          } else {
            const delta = shortcut.action === "temperature_up" ? 250 : -250;
            display.updateConfig(activeId, {
              colorTemperature: Math.round(
                clamp(
                  activeConfig.colorTemperature + delta,
                  MIN_COLOR_TEMPERATURE,
                  MAX_COLOR_TEMPERATURE,
                ),
              ),
            });
          }
          break;
        }
        default:
          break;
      }
    };

    const toggleSmartBrightnessFromTray = async () => {
      const settings = useSettingsStore.getState();
      if (settings.smartBrightness) {
        await settings.setSmartBrightness(false);
        return;
      }
      const supported =
        useAppStore.getState().info?.supportsScreenSampling ?? false;
      if (!supported) return;
      const openSettings = () => {
        void screenService.openSettings().catch(() => undefined);
      };
      try {
        let granted = await screenService.checkPermission();
        if (!granted) granted = await screenService.requestPermission();
        if (!granted) {
          useSmartBrightnessStore.getState().setPermission("denied");
          toastErrorWithAction(
            t("eyeCare.smartBrightness.permissionDenied"),
            t("eyeCare.smartBrightness.openSettings"),
            openSettings,
          );
          return;
        }
        useSmartBrightnessStore.getState().setPermission("granted");
        await settings.setSmartBrightness(true);
      } catch (error) {
        useSmartBrightnessStore.getState().setPermission("denied");
        toastErrorWithAction(
          normalizeError(error),
          t("eyeCare.smartBrightness.openSettings"),
          openSettings,
        );
      } finally {
        // Denied permission leaves the setting unchanged; rebuild the menu so
        // the native checkmark matches the real state.
        void refreshTray();
      }
    };

    const handleTray = (payload: TrayPayload) => {
      if (payload.action === "toggle-eye-care") {
        const display = useDisplayStore.getState();
        void display
          .setEnabled(!display.enabled)
          .then(() => {
            toastSuccess(
              useDisplayStore.getState().enabled
                ? t("toasts.eyeCareOn")
                : t("toasts.eyeCareOff"),
            );
          })
          .catch(() => undefined);
      } else if (payload.action === "apply-preset" && payload.presetId) {
        const preset = usePresetStore
          .getState()
          .presets.find((item) => item.id === payload.presetId);
        if (!preset) return;
        void usePresetStore
          .getState()
          .applyPreset(preset)
          .then(() => {
            const name = preset.isSystem
              ? t(`modes.${preset.id}.name`, { defaultValue: preset.name })
              : preset.name;
            toastSuccess(t("toasts.presetApplied", { name }));
          })
          .catch(() => undefined);
      } else if (payload.action === "toggle-smart-brightness") {
        void toggleSmartBrightnessFromTray();
      }
    };

    void (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        const displayUnlisten = await listen("displays-changed", () => {
          if (refreshTimer) clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => {
            void (async () => {
              await useDisplayStore.getState().refreshDisplays();
              // A resolution change or hot-plug can reset the gamma tables;
              // reapply the current state after refreshing.
              await useDisplayStore.getState().reapply();
            })();
          }, 600);
        });
        const trayUnlisten = await listen<TrayPayload>("tray-action", (event) =>
          handleTray(event.payload),
        );
        const shortcutUnlisten = await listen<string>(
          "shortcut-action",
          (event) => handleShortcut(event.payload),
        );
        const menuUnlisten = await listen<string>("app-menu-action", (event) => {
          if (event.payload === "settings") {
            window.location.hash = "#/settings";
          }
        });
        if (disposed) {
          displayUnlisten();
          trayUnlisten();
          shortcutUnlisten();
          menuUnlisten();
          return;
        }
        unlisteners.push(
          displayUnlisten,
          trayUnlisten,
          shortcutUnlisten,
          menuUnlisten,
        );
      } catch {
        // Event API is unavailable outside Tauri; the UI still works.
      }
    })();

    return () => {
      disposed = true;
      if (refreshTimer) clearTimeout(refreshTimer);
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [t]);

  if (!initialized) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-background">
        <div className="flex h-16 w-16 animate-pulse-soft items-center justify-center rounded-2xl bg-gradient-to-br from-brand-200 to-brand-500 text-ink-900 shadow-glow">
          <svg
            viewBox="0 0 24 24"
            className="h-7 w-7"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none" />
            <path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4L17 7M7 17l-1.6 1.6" />
          </svg>
        </div>
        <div className="text-[13px] font-medium tracking-wide text-muted-foreground">
          SunScreen · 晴幕
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={220}>
      <ErrorBoundary>
        <HashRouter>
          <Routes>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="displays" element={<DisplaysPage />} />
            <Route path="eye-care" element={<EyeCarePage />} />
            <Route path="automation" element={<AutomationPage />} />
            <Route path="breaks" element={<BreaksPage />} />
            <Route path="statistics" element={<StatisticsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
          </Routes>
        </HashRouter>
      </ErrorBoundary>
      <BreakOverlay
        suppressed={nativeOverlay === "opening" || nativeOverlay === "open"}
      />
      <Toaster
        theme={theme === "system" ? "system" : theme}
        position={isRtlLanguage(language) ? "bottom-left" : "bottom-right"}
        closeButton
        gap={8}
        toastOptions={{
          style: {
            background: "hsl(var(--popover))",
            color: "hsl(var(--popover-foreground))",
            border: "1px solid hsl(var(--border))",
            borderRadius: "12px",
            fontSize: "12.5px",
          },
        }}
      />
    </TooltipProvider>
  );
}
