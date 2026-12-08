import type { ColorConfig, Preset } from "@/types";
import { call } from "./backend";

export const presetService = {
  list(): Promise<Preset[]> {
    return call("list_presets");
  },

  create(
    name: string,
    description: string,
    icon: string,
    config: ColorConfig,
  ): Promise<Preset> {
    return call("create_preset", { name, description, icon, config });
  },

  update(
    id: string,
    name: string,
    description: string,
    icon: string,
    config: ColorConfig,
  ): Promise<Preset> {
    return call("update_preset", { id, name, description, icon, config });
  },

  delete(id: string): Promise<void> {
    return call("delete_preset", { id });
  },

  duplicate(id: string, name?: string): Promise<Preset> {
    return call("duplicate_preset", { id, name: name ?? null });
  },
};
