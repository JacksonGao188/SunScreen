import { useEffect, useRef, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { BreakOverlayView } from "./BreakOverlay";
import { settingsService } from "@/services/settingsService";
import type {
  BreakOverlayAction,
  BreakOverlayStatePayload,
} from "@/services/breakOverlayService";
import {
  applyAppearance,
  DEFAULT_THEME_COLOR,
  normalizeHexColor,
} from "@/lib/theme";
import {
  isRtlLanguage,
  LANGUAGES,
  MIN_BREAK_SECONDS,
  type Language,
  type ThemeMode,
} from "@/types";
import i18n from "@/locales";

function readInitialState() {
  const params = new URLSearchParams(window.location.search);
  const read = (key: string, fallback: number) => {
    const parsed = Number.parseInt(params.get(key) ?? "", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  };
  return {
    remaining: read("remaining", 20),
    breakSeconds: read("breakSeconds", 60),
  };
}

/**
 * Root rendered inside the native per-monitor fullscreen reminder windows.
 * It mirrors the countdown broadcast by the main window and forwards user
 * actions back to the main window's reminder store.
 */
export function BreakOverlayWindow() {
  const initial = useRef(readInitialState()).current;
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(true);
  const [remaining, setRemaining] = useState(initial.remaining);
  const [breakSeconds, setBreakSeconds] = useState(initial.breakSeconds);

  useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];

    void (async () => {
      try {
        const raw = await settingsService.getAll();
        if (disposed) return;
        const language: Language = LANGUAGES.some(
          (option) => option.code === raw.language,
        )
          ? (raw.language as Language)
          : "zh-CN";
        const theme: ThemeMode =
          raw.theme === "light" || raw.theme === "system" || raw.theme === "dark"
            ? raw.theme
            : "dark";
        const themeColor =
          normalizeHexColor(raw.theme_color ?? "") ?? DEFAULT_THEME_COLOR;
        await i18n.changeLanguage(language);
        if (disposed) return;
        document.documentElement.lang = language;
        document.documentElement.dir = isRtlLanguage(language) ? "rtl" : "ltr";
        applyAppearance(theme, themeColor);
      } catch {
        // Fall back to the default appearance if settings cannot be read.
      }
      if (disposed) return;
      setReady(true);

      try {
        const stateUnlisten = await listen<BreakOverlayStatePayload>(
          "break-overlay-state",
          (event) => {
            const payload = event.payload;
            if (!payload.open || payload.phase !== "break") {
              setVisible(false);
              return;
            }
            setVisible(true);
            setRemaining(Math.max(1, Math.round(payload.remaining)));
            setBreakSeconds(
              Math.max(MIN_BREAK_SECONDS, Math.round(payload.breakSeconds)),
            );
          },
        );
        if (disposed) {
          stateUnlisten();
          return;
        }
        unlisteners.push(stateUnlisten);
        await emit("break-overlay-ready");
      } catch {
        // Keep showing the initial countdown even without event access.
      }
    })();

    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, []);

  const sendAction = (action: BreakOverlayAction) => {
    setVisible(false);
    void emit("break-overlay-action", action).catch(() => undefined);
  };

  useEffect(() => {
    if (!visible) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setVisible(false);
        void emit("break-overlay-action", "dismiss").catch(() => undefined);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [visible]);

  if (!ready || !visible) {
    // Match the dark canvas so there is no white flash before settings load.
    return (
      <div
        className="fixed inset-0"
        style={{ background: "hsl(223 23% 12%)" }}
      />
    );
  }

  return (
    <BreakOverlayView
      remaining={remaining}
      breakSeconds={breakSeconds}
      onClose={() => sendAction("dismiss")}
      onSkip={() => sendAction("skip")}
      onSnooze={() => sendAction("snooze")}
    />
  );
}
