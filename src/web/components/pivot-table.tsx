import { Badge, Button } from "@kaneo/plugin-sdk/ui";
import { useT } from "@kaneo/plugin-sdk/web";
import {
  serializePivotCsv,
  type FlatWorklogResult,
  type PivotResult,
} from "../../shared/pivot.js";
import type { SavedViewConfig } from "../../shared/schemas.js";

export type PivotTableProps = {
  result: PivotResult | FlatWorklogResult;
  config: SavedViewConfig;
  viewName?: string;
  chartType?: "table" | "bar";
  hideExport?: boolean;
  embedded?: boolean;
  onExportCsv?: (csv: string, filename: string) => void;
};

export function buildPivotCsvFilename(viewName = "pivot-report"): string {
  const slug =
    viewName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "pivot-report";
  return `${slug}.csv`;
}

export function exportPivotCsvFile(
  result: PivotResult | FlatWorklogResult,
  viewName = "pivot-report",
): void {
  downloadCsvFile(serializePivotCsv(result), buildPivotCsvFilename(viewName));
}

function formatWarning(code: string, t: ReturnType<typeof useT>): string {
  if (code === "TIMEOFF_WINDOW_CLAMPED") {
    return t("pivot.timeoffClampedWarning");
  }
  if (code === "LABELS_UNAVAILABLE") {
    return "Workspace labels could not be loaded; tasks are grouped as Unlabeled.";
  }
  if (code.startsWith("MULTI_LABEL_ATTRIBUTED:")) {
    const count = code.split(":")[1] ?? "0";
    return `${count} multi-label task(s) attributed 100% to their earliest matching label (primary_first).`;
  }
  if (code === "WINDOW_TRUNCATED") {
    return "Date window was bounded to the maximum supported span (24 months / 52 weeks).";
  }
  if (code === "STORAGE_TRUNCATED") {
    return t("common.truncatedBanner");
  }
  if (code === "PARTIAL_WORKSPACE_SCOPE") {
    return t("dashboard.partialScope");
  }
  return code;
}

function downloadCsvFile(csv: string, filename: string): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function fmtNum(val: number | undefined): string {
  if (val === undefined) return "—";
  return val.toFixed(1);
}

function fmtDelta(val: number | undefined): string {
  if (val === undefined) return "—";
  return `${val > 0 ? "+" : ""}${val.toFixed(1)}`;
}

export function PivotTable({
  result,
  config,
  viewName = "pivot-report",
  chartType = "table",
  hideExport = false,
  embedded = false,
  onExportCsv,
}: PivotTableProps) {
  const t = useT();

  const handleExport = () => {
    const csv = serializePivotCsv(result);
    const filename = buildPivotCsvFilename(viewName);
    if (onExportCsv) {
      onExportCsv(csv, filename);
    } else {
      downloadCsvFile(csv, filename);
    }
  };

  const showCapacityCols =
    config.mode === "pivot" &&
    config.rows === "assignee" &&
    (config.metrics.includes("timeoff") || config.metrics.includes("capacity_delta"));

  return (
    <div className="agile:space-y-3" data-testid="pivot-table-root">
      {/* Warnings & Export Toolbar */}
      {(result.warnings.length > 0 || !hideExport) && (
        <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2">
          <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1.5">
            {result.warnings.map((w) => (
              <Badge key={w} variant="outline" size="sm">
                {formatWarning(w, t)}
              </Badge>
            ))}
          </div>
          {!hideExport && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="agile:min-h-[44px] agile:sm:min-h-[28px]"
              onClick={handleExport}
            >
              {t("pivot.exportCsv")}
            </Button>
          )}
        </div>
      )}

      {chartType === "bar" ? (
        <div
          data-testid="pivot-bar-chart"
          className="agile:space-y-2.5 agile:rounded-md agile:border agile:border-border agile:bg-card agile:p-3"
        >
          {result.mode === "flat_worklog" ? (
            result.memberSummaries.length === 0 ? (
              <p className="agile:py-4 agile:text-center agile:text-xs agile:text-muted-foreground">
                No worklog entries to visualize in this window.
              </p>
            ) : (
              (() => {
                const maxVal = Math.max(
                  1,
                  ...result.memberSummaries.map((m) =>
                    Math.max(m.loggedDays + m.timeOffDays, m.netCapacityDays),
                  ),
                );
                return result.memberSummaries.map((ms) => {
                  const logPct = Math.min(100, (ms.loggedDays / maxVal) * 100);
                  const offPct = Math.min(100 - logPct, (ms.timeOffDays / maxVal) * 100);
                  return (
                    <div key={ms.userId} className="agile:space-y-1 agile:text-xs">
                      <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
                        <span className="agile:truncate agile:font-medium">{ms.memberName}</span>
                        <span className="agile:shrink-0 agile:font-mono agile:text-[11px] agile:tabular-nums agile:text-muted-foreground">
                          Log {ms.loggedDays.toFixed(1)}d · Off {ms.timeOffDays.toFixed(1)}d · Net{" "}
                          {ms.netCapacityDays.toFixed(1)}d
                        </span>
                      </div>
                      <div
                        title={`${ms.memberName}: ${ms.loggedDays.toFixed(1)}d logged, ${ms.timeOffDays.toFixed(1)}d time-off, ${ms.netCapacityDays.toFixed(1)}d net capacity`}
                        className="agile:flex agile:h-3 agile:w-full agile:overflow-hidden agile:rounded-full agile:bg-muted"
                      >
                        {logPct > 0 && (
                          <div
                            className="agile:h-full agile:bg-info"
                            style={{ width: `${logPct}%` }}
                          />
                        )}
                        {offPct > 0 && (
                          <div
                            className="agile:h-full agile:bg-warning/80"
                            style={{ width: `${offPct}%` }}
                          />
                        )}
                      </div>
                    </div>
                  );
                });
              })()
            )
          ) : result.rows.length === 0 ? (
            <p className="agile:py-4 agile:text-center agile:text-xs agile:text-muted-foreground">
              No matching rows for this pivot configuration.
            </p>
          ) : (
            (() => {
              const showCap = showCapacityCols;
              const maxVal = Math.max(
                1,
                ...result.rows.map((r) =>
                  Math.max(
                    r.summary.windowLogged + (r.summary.remaining ?? 0),
                    r.summary.estimate ?? 0,
                    showCap ? r.summary.baselineWorkingDays ?? 0 : 0,
                  ),
                ),
              );
              return (
                <>
                  <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-3 agile:pb-1 agile:text-[11px] agile:text-muted-foreground">
                    <span className="agile:inline-flex agile:items-center agile:gap-1">
                      <span className="agile:h-2 agile:w-2 agile:rounded-sm agile:bg-success" />
                      Logged (MD)
                    </span>
                    <span className="agile:inline-flex agile:items-center agile:gap-1">
                      <span className="agile:h-2 agile:w-2 agile:rounded-sm agile:bg-info/70" />
                      Remaining (MD)
                    </span>
                    {showCap && (
                      <span className="agile:inline-flex agile:items-center agile:gap-1">
                        <span className="agile:h-2 agile:w-2 agile:rounded-sm agile:bg-warning/80" />
                        Time-Off (MD)
                      </span>
                    )}
                  </div>
                  {result.rows.slice(0, 40).map((row) => {
                    const logged = row.summary.windowLogged ?? 0;
                    const rem = row.summary.remaining ?? 0;
                    const off = showCap ? row.summary.timeOff ?? 0 : 0;
                    const cap = showCap ? row.summary.baselineWorkingDays : undefined;
                    const logPct = Math.min(100, (logged / maxVal) * 100);
                    const remPct = Math.min(100 - logPct, (rem / maxVal) * 100);
                    const offPct = Math.min(100 - logPct - remPct, (off / maxVal) * 100);
                    const labelText = row.taskKey ? `${row.taskKey} ${row.label}` : row.label;
                    return (
                      <div key={row.key} className="agile:space-y-1 agile:text-xs">
                        <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
                          <span title={labelText} className="agile:truncate agile:font-medium">
                            {row.taskKey ? (
                              <span className="agile:mr-1.5 agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                                {row.taskKey}
                              </span>
                            ) : null}
                            {row.label}
                          </span>
                          <span className="agile:shrink-0 agile:font-mono agile:text-[11px] agile:tabular-nums agile:text-muted-foreground">
                            {logged.toFixed(1)}d logged
                            {rem > 0 ? ` · ${rem.toFixed(1)}d rem` : ""}
                            {showCap && off > 0 ? ` · ${off.toFixed(1)}d off` : ""}
                            {cap !== undefined ? ` / ${cap.toFixed(1)}d cap` : ""}
                          </span>
                        </div>
                        <div
                          title={`${labelText}: ${logged.toFixed(1)}d logged, ${rem.toFixed(1)}d remaining${cap !== undefined ? `, ${cap.toFixed(1)}d capacity` : ""}`}
                          className="agile:flex agile:h-3 agile:w-full agile:overflow-hidden agile:rounded-full agile:bg-muted"
                        >
                          {logPct > 0 && (
                            <div
                              className="agile:h-full agile:bg-success"
                              style={{ width: `${logPct}%` }}
                            />
                          )}
                          {remPct > 0 && (
                            <div
                              className="agile:h-full agile:bg-info/70"
                              style={{ width: `${remPct}%` }}
                            />
                          )}
                          {offPct > 0 && (
                            <div
                              className="agile:h-full agile:bg-warning/80"
                              style={{ width: `${offPct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {result.rows.length > 40 && (
                    <p className="agile:text-[11px] agile:text-muted-foreground">
                      Showing top 40 of {result.rows.length} rows. Switch to Table or Export CSV for full data.
                    </p>
                  )}
                </>
              );
            })()
          )}
        </div>
      ) : result.mode === "flat_worklog" ? (
        <div className="agile:space-y-3">
          {/* Member Summary Strip */}
          {result.memberSummaries.length > 0 && (
            <div className="agile:grid agile:grid-cols-1 agile:gap-2 agile:sm:grid-cols-2 agile:lg:grid-cols-4">
              {result.memberSummaries.map((ms) => (
                <div
                  key={ms.userId}
                  className="agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-3 agile:text-xs"
                >
                  <div className="agile:font-semibold">{ms.memberName}</div>
                  <div className="agile:mt-1 agile:flex agile:flex-wrap agile:gap-2 agile:font-mono agile:text-[11px] agile:tabular-nums agile:text-muted-foreground">
                    <span>Log: {ms.loggedDays.toFixed(1)}d</span>
                    <span>Off: {ms.timeOffDays.toFixed(1)}d</span>
                    <span>Net: {ms.netCapacityDays.toFixed(1)}d</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Flat Worklog Ledger Table */}
          <div
            className={
              embedded
                ? "agile:overflow-x-auto agile:border-t agile:border-border/60"
                : "agile:overflow-x-auto agile:rounded-md agile:border agile:border-border agile:bg-card"
            }
          >
            <table className="agile:w-full agile:border-collapse agile:text-left agile:text-xs">
              <thead className="agile:border-b agile:border-border agile:bg-muted/20">
                <tr>
                  <th className="agile:px-3 agile:py-2 agile:font-medium">Date</th>
                  <th className="agile:px-3 agile:py-2 agile:font-medium">Kind</th>
                  <th className="agile:px-3 agile:py-2 agile:font-medium">Task</th>
                  <th className="agile:px-3 agile:py-2 agile:font-medium">Labels</th>
                  <th className="agile:px-3 agile:py-2 agile:font-medium">Member</th>
                  <th className="agile:px-3 agile:py-2 agile:text-right agile:font-medium">Days</th>
                  <th className="agile:px-3 agile:py-2 agile:font-medium">Note</th>
                </tr>
              </thead>
              <tbody>
                {result.entries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="agile:px-3 agile:py-6 agile:text-center agile:text-muted-foreground"
                    >
                      No worklog or time-off entries in this window.
                    </td>
                  </tr>
                ) : (
                  result.entries.map((entry, idx) => (
                    <tr
                      key={`${entry.kind}:${entry.date}:${entry.taskKey}:${entry.userId}:${idx}`}
                      className="agile:border-b agile:border-border/50 last:agile:border-b-0"
                    >
                      <td className="agile:whitespace-nowrap agile:px-3 agile:py-2 agile:font-mono agile:tabular-nums">
                        {entry.date}
                      </td>
                      <td className="agile:px-3 agile:py-2">
                        <Badge
                          variant={entry.kind === "timeoff" ? "secondary" : "outline"}
                          size="sm"
                        >
                          {entry.kind === "timeoff" ? "Time-off" : "Worklog"}
                        </Badge>
                      </td>
                      <td className="agile:px-3 agile:py-2">
                        {entry.taskKey ? (
                          <span className="agile:mr-1.5 agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                            {entry.taskKey}
                          </span>
                        ) : null}
                        <span className="agile:font-medium">{entry.title}</span>
                      </td>
                      <td className="agile:px-3 agile:py-2 agile:text-muted-foreground">
                        {entry.labels.length > 0 ? entry.labels.join(", ") : "—"}
                      </td>
                      <td className="agile:px-3 agile:py-2">{entry.memberName}</td>
                      <td className="agile:px-3 agile:py-2 agile:text-right agile:font-mono agile:tabular-nums">
                        {entry.days.toFixed(1)}d
                      </td>
                      <td className="agile:max-w-[240px] agile:truncate agile:px-3 agile:py-2 agile:text-muted-foreground">
                        {entry.isBlocker && (
                          <Badge variant="destructive" size="sm">
                            !
                          </Badge>
                        )}{" "}
                        {entry.note || "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot className="agile:border-t agile:border-border agile:bg-muted/20 agile:font-mono agile:font-semibold agile:tabular-nums">
                <tr>
                  <td colSpan={5} className="agile:px-3 agile:py-2">
                    Total ({result.entries.length} entries)
                  </td>
                  <td className="agile:px-3 agile:py-2 agile:text-right">
                    {fmtNum(
                      (result.fullTotals.windowLogged ?? 0) + (result.fullTotals.timeOff ?? 0),
                    )}
                    d
                  </td>
                  <td className="agile:px-3 agile:py-2 agile:text-[11px] agile:font-normal agile:text-muted-foreground">
                    Log {fmtNum(result.fullTotals.windowLogged)}d · Off{" "}
                    {fmtNum(result.fullTotals.timeOff)}d
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        /* Pivot Matrix Table */
        <div
          className={
            embedded
              ? "agile:overflow-x-auto agile:border-t agile:border-border/60"
              : "agile:overflow-x-auto agile:rounded-md agile:border agile:border-border agile:bg-card"
          }
        >
          <table className="agile:w-full agile:border-collapse agile:text-left agile:text-xs">
            <thead className="agile:border-b agile:border-border agile:bg-muted/20">
              <tr>
                <th className="agile:min-w-[200px] agile:px-3 agile:py-2 agile:font-medium">
                  {config.rows === "assignee"
                    ? "Assignee"
                    : config.rows === "project"
                      ? "Project"
                      : config.rows === "story"
                        ? "Initiative / Story"
                        : config.rows === "project_task"
                          ? "Project / Task"
                          : config.rows === "label"
                            ? "Label"
                            : "Status"}
                </th>
                {result.columns.map((col) => (
                  <th
                    key={col.key}
                    className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:text-[11px] agile:font-medium"
                  >
                    {col.label}
                  </th>
                ))}
                <th className="agile:whitespace-nowrap agile:border-l agile:border-border agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:text-[11px] agile:font-medium">
                  Logged
                </th>
                {config.metrics.includes("estimate") && (
                  <th className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:text-[11px] agile:font-medium">
                    Est
                  </th>
                )}
                {config.metrics.includes("remaining") && (
                  <th className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:text-[11px] agile:font-medium">
                    Rem
                  </th>
                )}
                {showCapacityCols && (
                  <>
                    <th className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:text-[11px] agile:font-medium">
                      Time-Off
                    </th>
                    <th className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:text-[11px] agile:font-medium">
                      Cap
                    </th>
                    <th className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:text-[11px] agile:font-medium">
                      Delta
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {result.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      2 +
                      result.columns.length +
                      (config.metrics.includes("estimate") ? 1 : 0) +
                      (config.metrics.includes("remaining") ? 1 : 0) +
                      (showCapacityCols ? 3 : 0)
                    }
                    className="agile:px-3 agile:py-6 agile:text-center agile:text-muted-foreground"
                  >
                    No matching rows for this pivot configuration.
                  </td>
                </tr>
              ) : (
                (() => {
                  const rendered: React.ReactNode[] = [];
                  let lastParentKey: string | undefined;

                  for (const row of result.rows) {
                    if (
                      (config.rows === "project_task" || config.rows === "story") &&
                      row.parentKey &&
                      row.parentKey !== lastParentKey
                    ) {
                      lastParentKey = row.parentKey;
                      rendered.push(
                        <tr
                          key={`group:${row.parentKey}`}
                          className="agile:border-b agile:border-border/60 agile:bg-muted/25"
                        >
                          <td
                            colSpan={
                              2 +
                              result.columns.length +
                              (config.metrics.includes("estimate") ? 1 : 0) +
                              (config.metrics.includes("remaining") ? 1 : 0) +
                              (showCapacityCols ? 3 : 0)
                            }
                            className="agile:px-3 agile:py-1.5 agile:font-semibold"
                          >
                            {row.projectSlug ? (
                              <span className="agile:mr-1.5 agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                                {row.projectSlug.toUpperCase()}
                              </span>
                            ) : null}
                            {row.parentLabel ?? row.parentKey}
                          </td>
                        </tr>,
                      );
                    }

                    rendered.push(
                      <tr
                        key={row.key}
                        className="agile:border-b agile:border-border/50 last:agile:border-b-0"
                      >
                        <td
                          className={`agile:px-3 agile:py-2 agile:font-medium ${
                            config.rows === "project_task" || config.rows === "story" ? "agile:pl-6" : ""
                          }`}
                        >
                          {row.taskKey ? (
                            <span className="agile:mr-1.5 agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                              {row.taskKey}
                            </span>
                          ) : null}
                          <span>{row.label}</span>
                        </td>
                        {result.columns.map((col) => {
                          const cell = row.cells[col.key];
                          const isForecastBucket =
                            col.kind === "overdue" ||
                            col.kind === "unscheduled" ||
                            col.kind === "beyond_window";
                          const loggedVal = cell?.logged ?? 0;
                          const forecastVal = cell?.forecast ?? 0;
                          const remVal = cell?.remaining ?? 0;

                          let display = "—";
                          if (isForecastBucket) {
                            const v = forecastVal > 0 ? forecastVal : remVal;
                            display = v > 0 ? fmtNum(v) : "—";
                          } else if (loggedVal > 0 && forecastVal > 0) {
                            display = `${fmtNum(loggedVal)} + ${fmtNum(forecastVal)}`;
                          } else if (loggedVal > 0) {
                            display = fmtNum(loggedVal);
                          } else if (forecastVal > 0) {
                            display = `${fmtNum(forecastVal)}*`;
                          }

                          return (
                            <td
                              key={col.key}
                              className="agile:whitespace-nowrap agile:border-l agile:border-border/50 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:tabular-nums"
                            >
                              {display}
                            </td>
                          );
                        })}
                        <td className="agile:whitespace-nowrap agile:border-l agile:border-border agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:font-medium agile:tabular-nums">
                          {fmtNum(row.summary.windowLogged)}
                        </td>
                        {config.metrics.includes("estimate") && (
                          <td className="agile:whitespace-nowrap agile:border-l agile:border-border/50 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:tabular-nums">
                            {fmtNum(row.summary.estimate)}
                          </td>
                        )}
                        {config.metrics.includes("remaining") && (
                          <td className="agile:whitespace-nowrap agile:border-l agile:border-border/50 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:tabular-nums">
                            {fmtNum(row.summary.remaining)}
                          </td>
                        )}
                        {showCapacityCols && (
                          <>
                            <td className="agile:whitespace-nowrap agile:border-l agile:border-border/50 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:tabular-nums">
                              {fmtNum(row.summary.timeOff)}
                            </td>
                            <td className="agile:whitespace-nowrap agile:border-l agile:border-border/50 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:tabular-nums">
                              {fmtNum(row.summary.baselineWorkingDays)}
                            </td>
                            <td
                              className={`agile:whitespace-nowrap agile:border-l agile:border-border/50 agile:px-2.5 agile:py-2 agile:text-right agile:font-mono agile:font-medium agile:tabular-nums ${
                                (row.summary.capacityDelta ?? 0) > 0
                                  ? "agile:text-destructive-foreground"
                                  : (row.summary.capacityDelta ?? 0) < 0
                                    ? "agile:text-warning-foreground"
                                    : "agile:text-success-foreground"
                              }`}
                            >
                              {fmtDelta(row.summary.capacityDelta)}
                            </td>
                          </>
                        )}
                      </tr>,
                    );
                  }
                  return rendered;
                })()
              )}
            </tbody>
            <tfoot className="agile:border-t agile:border-border agile:bg-muted/20 agile:font-mono agile:font-semibold agile:tabular-nums">
              <tr>
                <td className="agile:px-3 agile:py-2">Total</td>
                {result.columns.map((col) => {
                  const colSum = result.rows.reduce((acc, r) => {
                    const c = r.cells[col.key];
                    if (!c) return acc;
                    return acc + c.logged + c.forecast;
                  }, 0);
                  return (
                    <td
                      key={col.key}
                      className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right"
                    >
                      {colSum > 0 ? colSum.toFixed(1) : "—"}
                    </td>
                  );
                })}
                <td className="agile:whitespace-nowrap agile:border-l agile:border-border agile:px-2.5 agile:py-2 agile:text-right">
                  {fmtNum(result.fullTotals.windowLogged)}
                </td>
                {config.metrics.includes("estimate") && (
                  <td className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right">
                    {fmtNum(result.fullTotals.estimate)}
                  </td>
                )}
                {config.metrics.includes("remaining") && (
                  <td className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right">
                    {fmtNum(result.fullTotals.remaining)}
                  </td>
                )}
                {showCapacityCols && (
                  <>
                    <td className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right">
                      {fmtNum(result.fullTotals.timeOff)}
                    </td>
                    <td className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right">
                      {fmtNum(result.fullTotals.baselineWorkingDays)}
                    </td>
                    <td className="agile:whitespace-nowrap agile:border-l agile:border-border/60 agile:px-2.5 agile:py-2 agile:text-right">
                      {fmtDelta(result.fullTotals.capacityDelta)}
                    </td>
                  </>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
