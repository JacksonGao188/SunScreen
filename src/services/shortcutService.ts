import type { ShortcutDef, ShortcutResult } from "@/types";
import { call } from "./backend";

export const shortcutService = {
  register(shortcuts: ShortcutDef[]): Promise<ShortcutResult[]> {
    return call("register_shortcuts", { shortcuts });
  },
};
