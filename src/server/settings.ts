import type { SettingsSchema } from "@kaneo/plugin-sdk/server";
import { DEFAULT_DAILY_CAPACITY_DAYS, DEFAULT_WORKING_DAYS } from "../shared/schemas.js";

export const agileSettings = {
  workingDays: {
    type: "multiselect",
    label: "Working days",
    description: "Days of the week counted as standard working capacity.",
    options: [
      { value: "mon", label: "Monday" },
      { value: "tue", label: "Tuesday" },
      { value: "wed", label: "Wednesday" },
      { value: "thu", label: "Thursday" },
      { value: "fri", label: "Friday" },
      { value: "sat", label: "Saturday" },
      { value: "sun", label: "Sunday" },
    ],
    default: [...DEFAULT_WORKING_DAYS],
  },
  dailyCapacityDays: {
    type: "number",
    label: "Daily capacity (Man-days)",
    description: "Standard working capacity per non-Viewer member per working day (0.25–3.0).",
    min: 0.25,
    max: 3,
    step: 0.25,
    default: DEFAULT_DAILY_CAPACITY_DAYS,
  },
  mirrorCustomFields: {
    type: "boolean",
    label: "Mirror Plan/Actual totals to Custom Fields",
    description:
      "Opt-in one-way write-through of Agile Plan (d) and Agile Actual (d) from web edits to native Kaneo number Custom Fields.",
    default: false,
  },
} as const satisfies SettingsSchema;
