import type { UsageLog } from "@/types";
import { call } from "./backend";

export const usageService = {
  log(mode: string, startedAt: Date, endedAt: Date): Promise<UsageLog> {
    const duration = Math.max(
      0,
      Math.round((endedAt.getTime() - startedAt.getTime()) / 1000),
    );
    return call("log_usage", {
      mode,
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
      duration,
    });
  },

  list(limit = 2000): Promise<UsageLog[]> {
    return call("list_usage_logs", { limit });
  },

  clear(): Promise<void> {
    return call("clear_usage_logs");
  },
};
