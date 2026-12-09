import { create } from "zustand";
import type { SmartBrightnessMetrics } from "@/types";

export type ScreenPermission =
  | "unknown"
  | "granted"
  | "denied"
  | "unsupported";

interface SmartBrightnessStore {
  permission: ScreenPermission;
  metrics: Record<string, SmartBrightnessMetrics>;
  /** Last sampling / apply error, shown in the sidebar for diagnostics. */
  lastError: string | null;
  setPermission: (permission: ScreenPermission) => void;
  setMetrics: (metrics: SmartBrightnessMetrics) => void;
  updateAppliedBrightness: (displayId: string, brightness: number) => void;
  setError: (error: string | null) => void;
  clearMetrics: (displayId: string) => void;
  reset: () => void;
}

export const useSmartBrightnessStore = create<SmartBrightnessStore>((set) => ({
  permission: "unknown",
  metrics: {},
  lastError: null,

  setPermission: (permission) => set({ permission }),

  setMetrics: (metrics) =>
    set((state) => ({
      metrics: { ...state.metrics, [metrics.displayId]: metrics },
    })),

  updateAppliedBrightness: (displayId, brightness) =>
    set((state) => {
      const existing = state.metrics[displayId];
      if (!existing) return state;
      return {
        metrics: {
          ...state.metrics,
          [displayId]: { ...existing, appliedBrightness: brightness },
        },
      };
    }),

  setError: (lastError) => set({ lastError }),

  clearMetrics: (displayId) =>
    set((state) => {
      const next = { ...state.metrics };
      delete next[displayId];
      return { metrics: next };
    }),

  reset: () => set({ permission: "unknown", metrics: {}, lastError: null }),
}));
