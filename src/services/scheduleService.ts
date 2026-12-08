import type { Schedule } from "@/types";
import { call } from "./backend";

export interface ScheduleInput {
  name: string;
  presetId: string | null;
  startTime: string;
  endTime: string;
  weekdays: number[];
  enabled: boolean;
}

export const scheduleService = {
  list(): Promise<Schedule[]> {
    return call("list_schedules");
  },

  create(input: ScheduleInput): Promise<Schedule> {
    return call("create_schedule", { ...input });
  },

  update(id: string, input: ScheduleInput): Promise<Schedule> {
    return call("update_schedule", { id, ...input });
  },

  delete(id: string): Promise<void> {
    return call("delete_schedule", { id });
  },
};
