import { create } from "zustand";
import { settingsService } from "@/services/settingsService";
import { normalizeError } from "@/services/backend";
import type { AppErrorShape, AppInfo } from "@/types";

interface AppStore {
  info: AppInfo | null;
  loading: boolean;
  error: AppErrorShape | null;
  load: () => Promise<void>;
}

export const useAppStore = create<AppStore>((set) => ({
  info: null,
  loading: false,
  error: null,
  load: async () => {
    set({ loading: true });
    try {
      const info = await settingsService.appInfo();
      set({ info, loading: false });
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
    }
  },
}));
