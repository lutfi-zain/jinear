export type TimelineScope = "project" | "workspace";

export type TimelineViewMode = "timeline" | "capacity";

export type TimelineGroupLevel = "project" | "story" | "assignee";

export type TimelineColumnKey =
  | "status"
  | "assignee"
  | "labels"
  | "log_est"
  | "remaining"
  | "dates";

export type TimelineLayoutConfig = {
  /** Ordered grouping hierarchy. Empty array means a flat task list. */
  groupBy: TimelineGroupLevel[];
  columns: TimelineColumnKey[];
  /** Separate top-level mode so Timeline and Capacity never stack tightly. */
  viewMode: TimelineViewMode;
};

export const ALL_TIMELINE_COLUMNS: readonly TimelineColumnKey[] = [
  "status",
  "assignee",
  "labels",
  "log_est",
  "remaining",
  "dates",
] as const;

export const TIMELINE_COLUMN_OPTIONS: readonly { value: TimelineColumnKey; label: string }[] = [
  { value: "status", label: "Status" },
  { value: "assignee", label: "Assignee" },
  { value: "labels", label: "Labels" },
  { value: "log_est", label: "Log / Est" },
  { value: "remaining", label: "Remaining" },
  { value: "dates", label: "Dates" },
] as const;

export function allowedGroupLevelsForScope(scope: TimelineScope): TimelineGroupLevel[] {
  return scope === "workspace" ? ["project", "story", "assignee"] : ["story", "assignee"];
}

const STORAGE_KEY_BY_SCOPE: Record<TimelineScope, string> = {
  project: "agile:timeline-layout:v3:project",
  workspace: "agile:timeline-layout:v3:workspace",
};

export function getDefaultTimelineLayout(scope: TimelineScope): TimelineLayoutConfig {
  if (scope === "workspace") {
    return {
      groupBy: ["project", "story"],
      columns: ["assignee", "labels", "log_est"],
      viewMode: "timeline",
    };
  }
  return {
    groupBy: ["story"],
    columns: ["assignee", "log_est"],
    viewMode: "timeline",
  };
}

export function sanitizeTimelineLayout(
  scope: TimelineScope,
  raw: unknown,
): TimelineLayoutConfig {
  const fallback = getDefaultTimelineLayout(scope);
  if (!raw || typeof raw !== "object") return fallback;
  const candidate = raw as Partial<TimelineLayoutConfig>;
  const allowedLevels = new Set(allowedGroupLevelsForScope(scope));

  let groupBy = fallback.groupBy;
  if (Array.isArray(candidate.groupBy)) {
    const seen = new Set<TimelineGroupLevel>();
    const deduped: TimelineGroupLevel[] = [];
    for (const item of candidate.groupBy) {
      if (
        typeof item === "string" &&
        allowedLevels.has(item as TimelineGroupLevel) &&
        !seen.has(item as TimelineGroupLevel)
      ) {
        seen.add(item as TimelineGroupLevel);
        deduped.push(item as TimelineGroupLevel);
      }
    }
    groupBy = deduped;
  }

  const rawCols = Array.isArray(candidate.columns) ? candidate.columns : fallback.columns;
  const colSet = new Set(rawCols);
  const columns = ALL_TIMELINE_COLUMNS.filter((c) => colSet.has(c));

  const viewMode: TimelineViewMode =
    candidate.viewMode === "capacity" || candidate.viewMode === "timeline"
      ? candidate.viewMode
      : fallback.viewMode;

  return { groupBy, columns, viewMode };
}

export function loadTimelineLayout(scope: TimelineScope): TimelineLayoutConfig {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return getDefaultTimelineLayout(scope);
    }
    const raw = window.localStorage.getItem(STORAGE_KEY_BY_SCOPE[scope]);
    if (!raw) return getDefaultTimelineLayout(scope);
    return sanitizeTimelineLayout(scope, JSON.parse(raw));
  } catch {
    return getDefaultTimelineLayout(scope);
  }
}

export function saveTimelineLayout(scope: TimelineScope, layout: TimelineLayoutConfig): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY_BY_SCOPE[scope], JSON.stringify(layout));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
