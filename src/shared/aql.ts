import { addDaysUtc, addMonthsUtc, startOfMonthUtc, startOfWeekUtc, todayUtc } from "./dates.js";
import type { FlatWorklogResult, PivotResult, PivotRow } from "./pivot.js";
import type { SavedViewConfig } from "./schemas.js";

export type AqlCompletionItem = {
  label: string;
  insertText: string;
  kind: "keyword" | "source" | "metric" | "field" | "value" | "operator";
  detail: string;
};

export type AqlCompletionContext = {
  projectSlugs?: string[];
  memberNames?: string[];
  labelNames?: string[];
  statusSlugs?: string[];
};

export type AqlComparisonOp = ">" | ">=" | "<" | "<=" | "=" | "!=";

export type AqlHavingCondition = {
  metric: "logged" | "estimate" | "remaining" | "timeoff" | "capacity_delta";
  op: AqlComparisonOp;
  value: number;
};

export type AqlNegativeFilter = {
  field: "project" | "label" | "assignee" | "status";
  values: string[];
};

export type AqlOrderBy = {
  field: "label" | "logged" | "estimate" | "remaining" | "timeoff" | "capacity_delta";
  direction: "asc" | "desc";
};

export type AqlWindowPreset =
  | "this_week"
  | "last_week"
  | "this_month"
  | "last_month"
  | "last_7d"
  | "last_30d"
  | "last_90d"
  | "this_quarter"
  | "this_year";

export type AqlPostOps = {
  negativeFilters: AqlNegativeFilter[];
  having: AqlHavingCondition[];
  orderBy?: AqlOrderBy;
  limit?: number;
  windowPreset?: AqlWindowPreset;
};

export type AqlParseResult =
  | { ok: true; config: SavedViewConfig; postOps: AqlPostOps }
  | { ok: false; error: string };

const KEYWORDS = [
  "FROM",
  "SELECT",
  "GROUP BY",
  "COLS",
  "WHERE",
  "WINDOW",
  "HAVING",
  "ORDER BY",
  "LIMIT",
  "AND",
  "IN",
  "NOT IN",
] as const;

const METRICS = [
  { key: "logged", detail: "Actual logged man-days" },
  { key: "estimate", detail: "Planned task effort (MD)" },
  { key: "remaining", detail: "Open remaining effort (MD)" },
  { key: "timeoff", detail: "Approved time-off days" },
  { key: "capacity_delta", detail: "Load + leave minus capacity" },
  { key: "overdue", detail: "Open past-due effort (MD)" },
  { key: "unscheduled", detail: "Unscheduled open effort (MD)" },
] as const;

const HAVING_METRICS = new Set(["logged", "estimate", "remaining", "timeoff", "capacity_delta"]);
const ORDER_FIELDS = new Set(["label", "logged", "estimate", "remaining", "timeoff", "capacity_delta"]);
const VALID_METRIC_SET = new Set<string>(METRICS.map((m) => m.key));

const ROW_AXES = ["assignee", "project", "story", "project_task", "label", "status"] as const;
const COL_AXES = ["label", "assignee", "month", "week", "project", "none"] as const;
const VALID_ROW_SET = new Set<string>(ROW_AXES);
const VALID_COL_SET = new Set<string>(COL_AXES);

export const WINDOW_PRESETS: readonly { key: AqlWindowPreset; detail: string }[] = [
  { key: "this_week", detail: "Current calendar week" },
  { key: "last_week", detail: "Previous calendar week" },
  { key: "this_month", detail: "Current calendar month" },
  { key: "last_month", detail: "Previous calendar month" },
  { key: "last_7d", detail: "Rolling last 7 days" },
  { key: "last_30d", detail: "Rolling last 30 days" },
  { key: "last_90d", detail: "Rolling last 90 days" },
  { key: "this_quarter", detail: "Current calendar quarter" },
  { key: "this_year", detail: "Current calendar year" },
] as const;

const WINDOW_PRESET_SET = new Set<string>(WINDOW_PRESETS.map((p) => p.key));

export function resolveRelativeWindow(
  preset: AqlWindowPreset,
  refToday: string = todayUtc(),
): { from: string; to: string } {
  switch (preset) {
    case "this_week": {
      const from = startOfWeekUtc(refToday, 1);
      return { from, to: addDaysUtc(from, 6) };
    }
    case "last_week": {
      const thisWeek = startOfWeekUtc(refToday, 1);
      const from = addDaysUtc(thisWeek, -7);
      return { from, to: addDaysUtc(from, 6) };
    }
    case "this_month": {
      const from = startOfMonthUtc(refToday);
      return { from, to: addDaysUtc(addMonthsUtc(from, 1), -1) };
    }
    case "last_month": {
      const thisMonth = startOfMonthUtc(refToday);
      const from = addMonthsUtc(thisMonth, -1);
      return { from, to: addDaysUtc(thisMonth, -1) };
    }
    case "last_7d":
      return { from: addDaysUtc(refToday, -6), to: refToday };
    case "last_30d":
      return { from: addDaysUtc(refToday, -29), to: refToday };
    case "last_90d":
      return { from: addDaysUtc(refToday, -89), to: refToday };
    case "this_quarter": {
      const year = refToday.slice(0, 4);
      const month = Number(refToday.slice(5, 7));
      const qStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
      const from = `${year}-${String(qStartMonth).padStart(2, "0")}-01`;
      return { from, to: addDaysUtc(addMonthsUtc(from, 3), -1) };
    }
    case "this_year": {
      const year = refToday.slice(0, 4);
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    }
  }
}

function quoteToken(raw: string): string {
  return `"${raw.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function unquoteList(raw: string): string[] {
  const results: string[] = [];
  const re = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\s,()]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const val = (m[1] ?? m[2] ?? m[3] ?? "").replace(/\\"/g, '"').replace(/\\\\/g, "\\").trim();
    if (val) results.push(val);
  }
  return results;
}

function getRowMetric(row: PivotRow, metric: AqlHavingCondition["metric"]): number {
  switch (metric) {
    case "logged":
      return row.summary.windowLogged ?? 0;
    case "estimate":
      return row.summary.estimate ?? 0;
    case "remaining":
      return row.summary.remaining ?? 0;
    case "timeoff":
      return row.summary.timeOff ?? 0;
    case "capacity_delta":
      return row.summary.capacityDelta ?? 0;
  }
}

function compareOp(lhs: number, op: AqlComparisonOp, rhs: number): boolean {
  switch (op) {
    case ">":
      return lhs > rhs;
    case ">=":
      return lhs >= rhs;
    case "<":
      return lhs < rhs;
    case "<=":
      return lhs <= rhs;
    case "=":
      return lhs === rhs;
    case "!=":
      return lhs !== rhs;
  }
}

/**
 * Applies AQL v2 post-query operations (`WHERE != / NOT IN`, `HAVING`, `ORDER BY`, `LIMIT`)
 * directly on a computed `PivotResult` or `FlatWorklogResult`.
 */
export function applyAqlPostOps<T extends PivotResult | FlatWorklogResult>(
  result: T,
  postOps: AqlPostOps | undefined,
): T {
  if (!postOps) return result;

  if (result.mode === "flat_worklog") {
    let entries = [...result.entries];
    for (const neg of postOps.negativeFilters) {
      const blocked = new Set(neg.values.map((v) => v.toLowerCase()));
      entries = entries.filter((entry) => {
        if (neg.field === "assignee") {
          return !blocked.has(entry.userId.toLowerCase()) && !blocked.has(entry.memberName.toLowerCase());
        }
        if (neg.field === "label") {
          return !entry.labels.some((l) => blocked.has(l.toLowerCase()));
        }
        if (neg.field === "project") {
          const slug = entry.taskKey.split("-")[0]?.toLowerCase() ?? "";
          return !blocked.has(slug);
        }
        return true;
      });
    }
    if (postOps.orderBy) {
      const dir = postOps.orderBy.direction === "desc" ? -1 : 1;
      entries.sort((a, b) =>
        postOps.orderBy!.field === "label"
          ? a.memberName.localeCompare(b.memberName) * dir
          : (a.days - b.days) * dir,
      );
    }
    if (postOps.limit !== undefined && postOps.limit > 0) {
      entries = entries.slice(0, postOps.limit);
    }
    return { ...result, entries };
  }

  let rows = [...result.rows];

  for (const neg of postOps.negativeFilters) {
    const blocked = new Set(neg.values.map((v) => v.toLowerCase()));
    rows = rows.filter((row) => {
      if (neg.field === "project" && row.projectSlug) {
        return !blocked.has(row.projectSlug.toLowerCase());
      }
      if (blocked.has(row.key.toLowerCase()) || blocked.has(row.label.toLowerCase())) {
        return false;
      }
      return true;
    });
  }

  if (postOps.having.length > 0) {
    rows = rows.filter((row) =>
      postOps.having.every((cond) => compareOp(getRowMetric(row, cond.metric), cond.op, cond.value)),
    );
  }

  if (postOps.orderBy) {
    const { field, direction } = postOps.orderBy;
    const dir = direction === "desc" ? -1 : 1;
    rows.sort((a, b) => {
      if (field === "label") return a.label.localeCompare(b.label) * dir;
      return (getRowMetric(a, field) - getRowMetric(b, field)) * dir;
    });
  }

  if (postOps.limit !== undefined && postOps.limit > 0) {
    rows = rows.slice(0, postOps.limit);
  }

  return { ...result, rows };
}

/**
 * Formats a `SavedViewConfig` (+ optional AQL v2 `postOps`) into canonical AQL text.
 */
export function formatAql(
  config: SavedViewConfig,
  projectSlugById?: Record<string, string>,
  postOps?: AqlPostOps,
): string {
  const lines: string[] = [];
  lines.push(config.mode === "flat_worklog" ? "FROM worklogs_flat" : "FROM worklogs");
  lines.push(`SELECT ${config.metrics.join(", ")}`);
  lines.push(`GROUP BY ${config.rows}`);
  if (config.mode === "pivot") {
    lines.push(`COLS ${config.cols}`);
  }

  const whereParts: string[] = [];
  if (config.filters.projectIds.length > 0) {
    const vals = config.filters.projectIds.map((id) =>
      quoteToken(projectSlugById?.[id] ?? id),
    );
    whereParts.push(`project IN (${vals.join(", ")})`);
  }
  if (config.filters.assigneeIds.length > 0) {
    whereParts.push(`assignee IN (${config.filters.assigneeIds.map(quoteToken).join(", ")})`);
  }
  if (config.filters.statusSlugs.length > 0) {
    whereParts.push(`status IN (${config.filters.statusSlugs.map(quoteToken).join(", ")})`);
  }
  if (config.filters.labelNames.length > 0) {
    whereParts.push(`label IN (${config.filters.labelNames.map(quoteToken).join(", ")})`);
  }
  if (config.labelFilter.names.length > 0) {
    whereParts.push(`label_set IN (${config.labelFilter.names.map(quoteToken).join(", ")})`);
  }
  for (const neg of postOps?.negativeFilters ?? []) {
    if (neg.values.length > 0) {
      whereParts.push(`${neg.field} NOT IN (${neg.values.map(quoteToken).join(", ")})`);
    }
  }
  if (!config.inheritParentLabels) {
    whereParts.push("inherit_labels = false");
  }
  if (!config.includeTimeOffRows) {
    whereParts.push("include_timeoff = false");
  }
  if (whereParts.length > 0) {
    lines.push(`WHERE ${whereParts.join(" AND ")}`);
  }

  if (postOps?.windowPreset) {
    lines.push(`WINDOW ${postOps.windowPreset}`);
  } else if (config.filters.from || config.filters.to) {
    lines.push(`WINDOW ${config.filters.from ?? "*"}..${config.filters.to ?? "*"}`);
  }

  if (postOps && postOps.having.length > 0) {
    lines.push(
      `HAVING ${postOps.having.map((h) => `${h.metric} ${h.op} ${h.value}`).join(" AND ")}`,
    );
  }

  if (postOps?.orderBy) {
    lines.push(`ORDER BY ${postOps.orderBy.field} ${postOps.orderBy.direction.toUpperCase()}`);
  }

  if (postOps?.limit !== undefined) {
    lines.push(`LIMIT ${postOps.limit}`);
  }

  return lines.join("\n");
}

/**
 * Parses AQL v2 text into a validated `SavedViewConfig` plus `postOps`
 * (`NOT IN` / `!=`, `HAVING`, `ORDER BY`, `LIMIT`, relative `WINDOW` presets).
 */
export function parseAql(
  rawText: string,
  projectIdBySlug?: Record<string, string>,
  refToday: string = todayUtc(),
): AqlParseResult {
  const text = rawText.replace(/\r\n/g, "\n").trim();
  if (!text) {
    return {
      ok: false,
      error: "Query cannot be empty. Example: FROM worklogs SELECT logged GROUP BY assignee COLS label",
    };
  }

  const normalized = text.replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
  const clauseRe = /\b(FROM|SELECT|GROUP BY|COLS|WHERE|WINDOW|HAVING|ORDER BY|LIMIT)\b/gi;
  const matches: Array<{ keyword: string; start: number; bodyStart: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = clauseRe.exec(normalized)) !== null) {
    matches.push({
      keyword: match[1]!.toUpperCase(),
      start: match.index,
      bodyStart: match.index + match[0].length,
    });
  }

  if (matches.length === 0) {
    return {
      ok: false,
      error: "Missing AQL clauses. Start with FROM worklogs SELECT logged GROUP BY assignee",
    };
  }

  const clauses = new Map<string, string>();
  for (let i = 0; i < matches.length; i++) {
    const curr = matches[i]!;
    const end = i + 1 < matches.length ? matches[i + 1]!.start : normalized.length;
    clauses.set(curr.keyword, normalized.slice(curr.bodyStart, end).trim());
  }

  const fromRaw = (clauses.get("FROM") ?? "worklogs").toLowerCase();
  let mode: SavedViewConfig["mode"] = "pivot";
  if (fromRaw === "worklogs_flat" || fromRaw === "flat_worklog" || fromRaw === "flat") {
    mode = "flat_worklog";
  } else if (fromRaw === "worklogs" || fromRaw === "tasks" || fromRaw === "pivot") {
    mode = "pivot";
  } else {
    return { ok: false, error: `Unknown source "${fromRaw}". Use worklogs or worklogs_flat.` };
  }

  // Metrics
  let metrics: SavedViewConfig["metrics"] = ["logged"];
  const selectRaw = clauses.get("SELECT");
  if (selectRaw) {
    const tokens = selectRaw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (tokens.length === 0) {
      return { ok: false, error: "SELECT requires at least one metric." };
    }
    const invalid = tokens.find((tok) => !VALID_METRIC_SET.has(tok));
    if (invalid) {
      return {
        ok: false,
        error: `Unknown metric "${invalid}". Valid: ${[...VALID_METRIC_SET].join(", ")}.`,
      };
    }
    metrics = [...new Set(tokens)] as SavedViewConfig["metrics"];
  }

  // Rows
  let rows: SavedViewConfig["rows"] = "assignee";
  if (mode === "pivot") {
    const groupRaw = (clauses.get("GROUP BY") ?? "assignee").toLowerCase();
    if (!VALID_ROW_SET.has(groupRaw)) {
      return {
        ok: false,
        error: `Unknown GROUP BY axis "${groupRaw}". Valid: ${ROW_AXES.join(", ")}.`,
      };
    }
    rows = groupRaw as SavedViewConfig["rows"];
  }

  // Cols
  let cols: SavedViewConfig["cols"] = mode === "flat_worklog" ? "none" : "label";
  if (mode === "pivot" && clauses.has("COLS")) {
    const colRaw = (clauses.get("COLS") ?? "none").toLowerCase();
    if (!VALID_COL_SET.has(colRaw)) {
      return {
        ok: false,
        error: `Unknown COLS axis "${colRaw}". Valid: ${COL_AXES.join(", ")}.`,
      };
    }
    cols = colRaw as SavedViewConfig["cols"];
  }

  if (mode === "pivot") {
    if ((rows as string) === (cols as string)) {
      return { ok: false, error: `GROUP BY and COLS cannot both be "${rows}".` };
    }
    if (rows === "project_task" && cols === "project") {
      return { ok: false, error: `GROUP BY project_task cannot use COLS project.` };
    }
    metrics = metrics.filter((m) => {
      if ((m === "timeoff" || m === "capacity_delta") && rows !== "assignee") return false;
      if ((m === "unscheduled" || m === "overdue") && cols !== "month" && cols !== "week") {
        return false;
      }
      return true;
    }) as SavedViewConfig["metrics"];
    if (metrics.length === 0) metrics = ["logged"];
  }

  const filters: SavedViewConfig["filters"] = {
    projectIds: [],
    assigneeIds: [],
    statusSlugs: [],
    labelNames: [],
    from: null,
    to: null,
  };
  let labelFilterNames: string[] = [];
  let inheritParentLabels = true;
  let includeTimeOffRows = true;
  const negativeFilters: AqlNegativeFilter[] = [];

  const whereRaw = clauses.get("WHERE");
  if (whereRaw) {
    const conds = whereRaw.split(/\s+AND\s+/i).map((s) => s.trim()).filter(Boolean);
    for (const cond of conds) {
      const notInMatch = /^([a-z_]+)\s+NOT\s+IN\s*\(([^)]*)\)$/i.exec(cond);
      if (notInMatch) {
        const field = notInMatch[1]!.toLowerCase();
        if (field === "project" || field === "label" || field === "assignee" || field === "status") {
          negativeFilters.push({ field, values: unquoteList(notInMatch[2]!) });
          continue;
        }
        return { ok: false, error: `Field "${field}" does not support NOT IN.` };
      }

      const neqMatch = /^([a-z_]+)\s*!=\s*(.+)$/i.exec(cond);
      if (neqMatch) {
        const field = neqMatch[1]!.toLowerCase();
        const rawVal = neqMatch[2]!.trim().replace(/^['"]|['"]$/g, "");
        if (field === "project" || field === "label" || field === "assignee" || field === "status") {
          negativeFilters.push({ field, values: [rawVal] });
          continue;
        }
        return { ok: false, error: `Field "${field}" does not support !=.` };
      }

      const inMatch = /^([a-z_]+)\s+IN\s*\(([^)]*)\)$/i.exec(cond);
      if (inMatch) {
        const field = inMatch[1]!.toLowerCase();
        const vals = unquoteList(inMatch[2]!);
        if (field === "project") {
          filters.projectIds = vals.map(
            (v) => projectIdBySlug?.[v.toLowerCase()] ?? projectIdBySlug?.[v] ?? v,
          );
        } else if (field === "assignee") {
          filters.assigneeIds = vals;
        } else if (field === "status") {
          filters.statusSlugs = vals;
        } else if (field === "label") {
          filters.labelNames = vals;
        } else if (field === "label_set") {
          labelFilterNames = vals;
        } else {
          return { ok: false, error: `Unknown filter field "${field}" in WHERE clause.` };
        }
        continue;
      }

      const eqMatch = /^([a-z_]+)\s*=\s*(.+)$/i.exec(cond);
      if (eqMatch) {
        const field = eqMatch[1]!.toLowerCase();
        const rawVal = eqMatch[2]!.trim().replace(/^['"]|['"]$/g, "");
        if (field === "inherit_labels") {
          inheritParentLabels = rawVal.toLowerCase() !== "false";
        } else if (field === "include_timeoff") {
          includeTimeOffRows = rawVal.toLowerCase() !== "false";
        } else if (field === "project") {
          filters.projectIds = [
            projectIdBySlug?.[rawVal.toLowerCase()] ?? projectIdBySlug?.[rawVal] ?? rawVal,
          ];
        } else if (field === "label") {
          filters.labelNames = [rawVal];
        } else if (field === "assignee") {
          filters.assigneeIds = [rawVal];
        } else if (field === "status") {
          filters.statusSlugs = [rawVal];
        } else {
          return { ok: false, error: `Unknown filter field "${field}" in WHERE clause.` };
        }
        continue;
      }

      return {
        ok: false,
        error: `Invalid WHERE condition "${cond}". Expected field IN ("val"), NOT IN (...), =, or !=.`,
      };
    }
  }

  let windowPreset: AqlWindowPreset | undefined;
  const windowRaw = clauses.get("WINDOW");
  if (windowRaw) {
    const presetCandidate = windowRaw.toLowerCase();
    if (WINDOW_PRESET_SET.has(presetCandidate)) {
      windowPreset = presetCandidate as AqlWindowPreset;
      const resolved = resolveRelativeWindow(windowPreset, refToday);
      filters.from = resolved.from;
      filters.to = resolved.to;
    } else {
      const winMatch = /^(\*|\d{4}-\d{2}-\d{2})\s*\.\.\s*(\*|\d{4}-\d{2}-\d{2})$/.exec(windowRaw);
      if (!winMatch) {
        return {
          ok: false,
          error: `Invalid WINDOW "${windowRaw}". Use a preset (this_month, last_30d, this_week, ...) or YYYY-MM-DD..YYYY-MM-DD.`,
        };
      }
      filters.from = winMatch[1] === "*" ? null : winMatch[1]!;
      filters.to = winMatch[2] === "*" ? null : winMatch[2]!;
      if (filters.from && filters.to && filters.from > filters.to) {
        return { ok: false, error: `WINDOW start (${filters.from}) must be <= end (${filters.to}).` };
      }
    }
  }

  const having: AqlHavingCondition[] = [];
  const havingRaw = clauses.get("HAVING");
  if (havingRaw) {
    const conds = havingRaw.split(/\s+AND\s+/i).map((s) => s.trim()).filter(Boolean);
    for (const cond of conds) {
      const m = /^([a-z_]+)\s*(>=|<=|!=|>|<|=)\s*(-?\d+(?:\.\d+)?)$/i.exec(cond);
      if (!m) {
        return { ok: false, error: `Invalid HAVING condition "${cond}". Example: HAVING logged > 5.` };
      }
      const metric = m[1]!.toLowerCase();
      if (!HAVING_METRICS.has(metric)) {
        return {
          ok: false,
          error: `Unknown HAVING metric "${metric}". Valid: ${[...HAVING_METRICS].join(", ")}.`,
        };
      }
      having.push({
        metric: metric as AqlHavingCondition["metric"],
        op: m[2] as AqlComparisonOp,
        value: Number(m[3]),
      });
    }
  }

  let orderBy: AqlOrderBy | undefined;
  const orderRaw = clauses.get("ORDER BY");
  if (orderRaw) {
    const m = /^([a-z_]+)(?:\s+(ASC|DESC))?$/i.exec(orderRaw);
    if (!m) {
      return { ok: false, error: `Invalid ORDER BY "${orderRaw}". Example: ORDER BY logged DESC.` };
    }
    const field = m[1]!.toLowerCase();
    if (!ORDER_FIELDS.has(field)) {
      return {
        ok: false,
        error: `Unknown ORDER BY field "${field}". Valid: ${[...ORDER_FIELDS].join(", ")}.`,
      };
    }
    orderBy = {
      field: field as AqlOrderBy["field"],
      direction: (m[2]?.toLowerCase() as "asc" | "desc" | undefined) ?? "desc",
    };
  }

  let limit: number | undefined;
  const limitRaw = clauses.get("LIMIT");
  if (limitRaw) {
    const num = Number(limitRaw);
    if (!Number.isInteger(num) || num < 1 || num > 500) {
      return { ok: false, error: `LIMIT must be an integer between 1 and 500.` };
    }
    limit = num;
  }

  return {
    ok: true,
    config: {
      mode,
      rows,
      cols,
      metrics,
      filters,
      inheritParentLabels,
      labelFilter: { names: labelFilterNames },
      includeTimeOffRows,
    },
    postOps: {
      negativeFilters,
      having,
      ...(orderBy ? { orderBy } : {}),
      ...(limit !== undefined ? { limit } : {}),
      ...(windowPreset ? { windowPreset } : {}),
    },
  };
}

/**
 * Provides context-aware autocomplete suggestions for AQL v2.
 */
export function getAqlCompletions(
  text: string,
  cursorPos: number,
  ctx: AqlCompletionContext = {},
): AqlCompletionItem[] {
  const before = text.slice(0, cursorPos);
  const tokenMatch = /([A-Za-z0-9_"-]*)$/.exec(before);
  const prefix = (tokenMatch?.[1] ?? "").replace(/^"/, "").toLowerCase();
  const contextBeforeToken = before.slice(0, before.length - (tokenMatch?.[1]?.length ?? 0)).trimEnd();

  const matchesPrefix = (label: string) =>
    !prefix || label.toLowerCase().includes(prefix);

  // Inside WHERE field [NOT] IN (...)
  const inFieldMatch = /\b(project|assignee|label|label_set|status)\s+(?:NOT\s+)?IN\s*\([^)]*$/i.exec(before);
  if (inFieldMatch) {
    const field = inFieldMatch[1]!.toLowerCase();
    const values =
      field === "project"
        ? ctx.projectSlugs ?? []
        : field === "assignee"
          ? ctx.memberNames ?? []
          : field === "label" || field === "label_set"
            ? ctx.labelNames ?? []
            : ctx.statusSlugs ?? [];
    return values
      .filter(matchesPrefix)
      .slice(0, 12)
      .map((v) => ({
        label: v,
        insertText: quoteToken(v),
        kind: "value",
        detail: `${field} value`,
      }));
  }

  if (/\bFROM$/i.test(contextBeforeToken)) {
    const items: AqlCompletionItem[] = [
      { label: "worklogs", insertText: "worklogs", kind: "source", detail: "Pivot matrix source" },
      { label: "worklogs_flat", insertText: "worklogs_flat", kind: "source", detail: "Flat chronological worklog ledger" },
    ];
    return items.filter((i) => matchesPrefix(i.label));
  }

  if (/\bGROUP BY$/i.test(contextBeforeToken)) {
    return ROW_AXES.filter(matchesPrefix).map((axis) => ({
      label: axis,
      insertText: axis,
      kind: "field",
      detail: "Row dimension",
    }));
  }

  if (/\bCOLS$/i.test(contextBeforeToken)) {
    return COL_AXES.filter(matchesPrefix).map((axis) => ({
      label: axis,
      insertText: axis,
      kind: "field",
      detail: "Column dimension",
    }));
  }

  if (/\bWINDOW$/i.test(contextBeforeToken)) {
    return WINDOW_PRESETS.filter((p) => matchesPrefix(p.key)).map((p) => ({
      label: p.key,
      insertText: p.key,
      kind: "value",
      detail: p.detail,
    }));
  }

  if (/\bORDER BY$/i.test(contextBeforeToken)) {
    return [...ORDER_FIELDS].filter(matchesPrefix).map((f) => ({
      label: f,
      insertText: `${f} DESC`,
      kind: "field",
      detail: "Sort field",
    }));
  }

  const lastClause = /\b(FROM|SELECT|GROUP BY|COLS|WHERE|WINDOW|HAVING|ORDER BY|LIMIT)\b/gi;
  let activeClause = "";
  let m: RegExpExecArray | null;
  while ((m = lastClause.exec(before)) !== null) {
    activeClause = m[1]!.toUpperCase();
  }

  if (activeClause === "SELECT") {
    return [
      ...METRICS.map((mt) => ({
        label: mt.key,
        insertText: mt.key,
        kind: "metric" as const,
        detail: mt.detail,
      })),
      { label: "GROUP BY", insertText: "GROUP BY ", kind: "keyword" as const, detail: "Set row dimension" },
    ].filter((i) => matchesPrefix(i.label));
  }

  if (activeClause === "HAVING") {
    return [
      ...[...HAVING_METRICS].map((mt) => ({
        label: `${mt} > 0`,
        insertText: `${mt} > 0`,
        kind: "metric" as const,
        detail: "Filter aggregated rows",
      })),
      { label: "ORDER BY", insertText: "ORDER BY logged DESC", kind: "keyword" as const, detail: "Sort rows" },
      { label: "LIMIT", insertText: "LIMIT 10", kind: "keyword" as const, detail: "Limit returned rows" },
    ].filter((i) => matchesPrefix(i.label));
  }

  if (activeClause === "ORDER BY") {
    const items: AqlCompletionItem[] = [
      { label: "DESC", insertText: "DESC", kind: "operator", detail: "Highest first" },
      { label: "ASC", insertText: "ASC", kind: "operator", detail: "Lowest first" },
      { label: "LIMIT", insertText: "LIMIT 10", kind: "keyword", detail: "Limit returned rows" },
    ];
    return items.filter((i) => matchesPrefix(i.label));
  }

  if (activeClause === "WHERE") {
    const fieldItems: AqlCompletionItem[] = [
      { label: "project IN ()", insertText: 'project IN ("")', kind: "field", detail: "Include project slugs" },
      { label: "project NOT IN ()", insertText: 'project NOT IN ("")', kind: "field", detail: "Exclude project slugs" },
      { label: "label IN ()", insertText: 'label IN ("")', kind: "field", detail: "Include label names" },
      { label: "label NOT IN ()", insertText: 'label NOT IN ("")', kind: "field", detail: "Exclude label names" },
      { label: "assignee IN ()", insertText: 'assignee IN ("")', kind: "field", detail: "Include assignees" },
      { label: "status != \"\"", insertText: 'status != ""', kind: "field", detail: "Exclude status slug" },
      { label: "inherit_labels = true", insertText: "inherit_labels = true", kind: "field", detail: "Inherit parent Story labels" },
      { label: "include_timeoff = true", insertText: "include_timeoff = true", kind: "field", detail: "Include leave rows in flat ledger" },
      { label: "AND", insertText: "AND", kind: "operator", detail: "Combine conditions" },
      { label: "WINDOW", insertText: "WINDOW this_month", kind: "keyword", detail: "Date preset or range" },
      { label: "HAVING", insertText: "HAVING logged > 0", kind: "keyword", detail: "Filter rows by metric" },
      { label: "ORDER BY", insertText: "ORDER BY logged DESC", kind: "keyword", detail: "Sort rows" },
      { label: "LIMIT", insertText: "LIMIT 10", kind: "keyword", detail: "Cap result rows" },
    ];
    return fieldItems.filter((i) => matchesPrefix(i.label));
  }

  return KEYWORDS.filter(matchesPrefix).map((kw) => ({
    label: kw,
    insertText: kw === "FROM" ? "FROM worklogs" : `${kw} `,
    kind: "keyword",
    detail: "AQL clause",
  }));
}
