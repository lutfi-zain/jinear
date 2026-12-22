import type { FlatWorklogResult, PivotResult } from "../../shared/pivot.js";
import type { SavedViewConfig, VizOptions, VizType } from "../../shared/schemas.js";
import { PivotTable } from "./pivot-table.js";

export type VizRendererProps = {
  vizType: VizType;
  result: PivotResult | FlatWorklogResult;
  config: SavedViewConfig;
  title: string;
  options?: Partial<VizOptions>;
  hideExport?: boolean;
  embedded?: boolean;
};

const PALETTE = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--info)",
  "var(--success)",
  "var(--warning)",
] as const;

type SeriesItem = {
  key: string;
  label: string;
  logged: number;
  remaining: number;
  estimate: number;
  timeOff: number;
};

function extractSeries(
  result: PivotResult | FlatWorklogResult,
  limit: number,
): SeriesItem[] {
  if (result.mode === "flat_worklog") {
    return result.memberSummaries.slice(0, limit).map((m) => ({
      key: m.userId,
      label: m.memberName,
      logged: m.loggedDays,
      remaining: 0,
      estimate: m.netCapacityDays,
      timeOff: m.timeOffDays,
    }));
  }
  return result.rows.slice(0, limit).map((r) => ({
    key: r.key,
    label: r.taskKey ? `${r.taskKey} ${r.label}` : r.label,
    logged: r.summary.windowLogged ?? 0,
    remaining: r.summary.remaining ?? 0,
    estimate: r.summary.estimate ?? 0,
    timeOff: r.summary.timeOff ?? 0,
  }));
}

export function VizRenderer({
  vizType,
  result,
  config,
  title,
  options,
  hideExport = false,
  embedded = false,
}: VizRendererProps) {
  const limit = options?.limit ?? 20;
  const showLegend = options?.showLegend ?? true;
  const showValues = options?.showValues ?? true;
  const accent = options?.accentColor || "var(--foreground)";

  if (vizType === "table" || vizType === "flat") {
    return (
      <PivotTable
        result={result}
        config={config}
        viewName={title}
        chartType="table"
        hideExport={hideExport}
        embedded={embedded}
      />
    );
  }

  if (vizType === "stacked_bar") {
    return (
      <PivotTable
        result={result}
        config={config}
        viewName={title}
        chartType="bar"
        hideExport={hideExport}
        embedded={embedded}
      />
    );
  }

  const series = extractSeries(result, limit);
  const totalLogged = result.fullTotals.windowLogged ?? 0;
  const totalEst = result.fullTotals.estimate ?? 0;
  const totalRem = result.fullTotals.remaining ?? 0;
  const totalOff = result.fullTotals.timeOff ?? 0;

  if (vizType === "kpi") {
    const pct = totalEst > 0 ? Math.round((totalLogged / totalEst) * 100) : null;
    return (
      <div
        data-testid="viz-kpi"
        className="agile:flex agile:flex-col agile:justify-center agile:gap-1 agile:py-3"
      >
        <div
          className="agile:font-mono agile:text-3xl agile:font-semibold agile:tabular-nums"
          style={{ color: accent }}
        >
          {totalLogged.toFixed(1)}d
        </div>
        <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-2 agile:font-mono agile:text-[11px] agile:tabular-nums agile:text-muted-foreground">
          {totalEst > 0 && <span>Est {totalEst.toFixed(1)}d</span>}
          {totalRem > 0 && <span>Rem {totalRem.toFixed(1)}d</span>}
          {totalOff > 0 && <span>Off {totalOff.toFixed(1)}d</span>}
          {pct !== null && <span>({pct}%)</span>}
        </div>
      </div>
    );
  }

  if (series.length === 0) {
    return (
      <p className="agile:py-6 agile:text-center agile:text-xs agile:text-muted-foreground">
        No data matches this query.
      </p>
    );
  }

  if (vizType === "bar") {
    const maxVal = Math.max(1, ...series.map((s) => Math.max(s.logged, s.estimate)));
    return (
      <div data-testid="viz-bar" className="agile:space-y-2.5 agile:py-1">
        {series.map((s) => {
          const pct = Math.min(100, (s.logged / maxVal) * 100);
          return (
            <div key={s.key} className="agile:space-y-1 agile:text-xs">
              <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
                <span title={s.label} className="agile:truncate agile:font-medium">
                  {s.label}
                </span>
                {showValues && (
                  <span className="agile:shrink-0 agile:font-mono agile:text-[11px] agile:tabular-nums agile:text-muted-foreground">
                    {s.logged.toFixed(1)}d
                  </span>
                )}
              </div>
              <div className="agile:h-2 agile:w-full agile:overflow-hidden agile:rounded-full agile:bg-muted">
                <div
                  className="agile:h-full agile:rounded-full agile:opacity-85 agile:transition-[width]"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: accent,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (vizType === "column") {
    const maxVal = Math.max(1, ...series.map((s) => s.logged));
    return (
      <div data-testid="viz-column" className="agile:overflow-x-auto agile:py-2">
        <div className="agile:flex agile:h-48 agile:min-w-[320px] agile:items-end agile:gap-2 agile:border-b agile:border-border agile:px-2 agile:pb-1">
          {series.map((s) => {
            const pct = Math.max(s.logged > 0 ? 4 : 0, Math.min(100, (s.logged / maxVal) * 100));
            return (
              <div
                key={s.key}
                title={`${s.label}: ${s.logged.toFixed(1)}d`}
                className="agile:flex agile:h-full agile:flex-1 agile:flex-col agile:items-center agile:justify-end agile:gap-1"
              >
                {showValues && (
                  <span className="agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-muted-foreground">
                    {s.logged.toFixed(1)}
                  </span>
                )}
                <div
                  className="agile:w-full agile:max-w-[44px] agile:rounded-t agile:opacity-85 agile:transition-[height]"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: accent,
                  }}
                />
                <span className="agile:w-full agile:truncate agile:text-center agile:text-[10px] agile:text-muted-foreground">
                  {s.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (vizType === "donut") {
    const positive = series.filter((s) => s.logged > 0);
    const sum = positive.reduce((acc, s) => acc + s.logged, 0) || 1;
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    return (
      <div
        data-testid="viz-donut"
        className="agile:flex agile:flex-wrap agile:items-center agile:justify-center agile:gap-6 agile:py-2"
      >
        <svg viewBox="0 0 144 144" className="agile:h-36 agile:w-36 agile:shrink-0">
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="20"
            className="agile:text-muted"
          />
          {positive.map((s, idx) => {
            const frac = s.logged / sum;
            const dash = frac * circumference;
            const currentOffset = offset;
            offset += dash;
            return (
              <circle
                key={s.key}
                cx="72"
                cy="72"
                r={radius}
                fill="none"
                stroke={PALETTE[idx % PALETTE.length]}
                strokeWidth="20"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-currentOffset}
                transform="rotate(-90 72 72)"
              >
                <title>
                  {s.label}: {s.logged.toFixed(1)}d ({Math.round(frac * 100)}%)
                </title>
              </circle>
            );
          })}
          <text
            x="72"
            y="70"
            textAnchor="middle"
            className="agile:fill-foreground agile:font-mono agile:text-[15px] agile:font-semibold"
          >
            {sum.toFixed(1)}d
          </text>
          <text
            x="72"
            y="86"
            textAnchor="middle"
            className="agile:fill-muted-foreground agile:text-[10px]"
          >
            logged
          </text>
        </svg>

        {showLegend && (
          <div className="agile:max-h-40 agile:space-y-1 agile:overflow-y-auto agile:text-xs">
            {positive.map((s, idx) => (
              <div key={s.key} className="agile:flex agile:items-center agile:gap-2">
                <span
                  className="agile:h-2.5 agile:w-2.5 agile:shrink-0 agile:rounded-sm"
                  style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                />
                <span className="agile:max-w-[140px] agile:truncate">{s.label}</span>
                {showValues && (
                  <span className="agile:font-mono agile:text-[11px] agile:tabular-nums agile:text-muted-foreground">
                    {s.logged.toFixed(1)}d ({Math.round((s.logged / sum) * 100)}%)
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // vizType === "progress"
  return (
    <div data-testid="viz-progress" className="agile:space-y-2.5 agile:py-1">
      {series.map((s) => {
        const denom = Math.max(s.estimate, s.logged + s.remaining, 1);
        const pct = Math.min(100, Math.round((s.logged / denom) * 100));
        return (
          <div key={s.key} className="agile:space-y-1 agile:text-xs">
            <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
              <span title={s.label} className="agile:truncate agile:font-medium">
                {s.label}
              </span>
              {showValues && (
                <span className="agile:shrink-0 agile:font-mono agile:text-[11px] agile:tabular-nums agile:text-muted-foreground">
                  {s.logged.toFixed(1)} / {denom.toFixed(1)}d ({pct}%)
                </span>
              )}
            </div>
            <div className="agile:h-2 agile:w-full agile:overflow-hidden agile:rounded-full agile:bg-muted">
              <div
                className="agile:h-full agile:rounded-full agile:opacity-85 agile:transition-[width]"
                style={{
                  width: `${pct}%`,
                  backgroundColor: accent,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
