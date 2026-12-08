import { create } from "zustand";
import { presetService } from "@/services/presetService";
import { normalizeError } from "@/services/backend";
import type { AppErrorShape, ColorConfig, Preset } from "@/types";
import { useDisplayStore } from "./displayStore";

interface PresetStore {
  presets: Preset[];
  activePresetId: string | null;
  loading: boolean;
  error: AppErrorShape | null;
  load: () => Promise<void>;
  applyPreset: (preset: Preset) => Promise<void>;
  duplicate: (id: string, name?: string) => Promise<Preset | null>;
  remove: (id: string) => Promise<boolean>;
  save: (
    preset: {
      id?: string;
      name: string;
      description: string;
      icon: string;
      config: ColorConfig;
    },
  ) => Promise<Preset | null>;
  clearError: () => void;
}

export const usePresetStore = create<PresetStore>((set, get) => ({
  presets: [],
  activePresetId: null,
  loading: false,
  error: null,

  load: async () => {
    set({ loading: true });
    try {
      const presets = await presetService.list();
      set({ presets, loading: false });
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
    }
  },

  applyPreset: async (preset) => {
    const display = useDisplayStore.getState();
    if (!display.enabled) {
      await display.setEnabled(true);
    }
    await useDisplayStore.getState().applyConfigToAll(preset.config);
    set({ activePresetId: preset.id });
  },

  duplicate: async (id, name) => {
    try {
      const preset = await presetService.duplicate(id, name);
      await get().load();
      return preset;
    } catch (error) {
      set({ error: normalizeError(error) });
      return null;
    }
  },

  remove: async (id) => {
    try {
      await presetService.delete(id);
      await get().load();
      return true;
    } catch (error) {
      set({ error: normalizeError(error) });
      return false;
    }
  },

  save: async ({ id, name, description, icon, config }) => {
    try {
      const preset = id
        ? await presetService.update(id, name, description, icon, config)
        : await presetService.create(name, description, icon, config);
      await get().load();
      return preset;
    } catch (error) {
      set({ error: normalizeError(error) });
      return null;
    }
  },

  clearError: () => set({ error: null }),
}));
