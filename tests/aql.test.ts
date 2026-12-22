import { describe, expect, it } from "vitest";
import {
  applyAqlPostOps,
  formatAql,
  getAqlCompletions,
  parseAql,
  resolveRelativeWindow,
} from "../src/shared/aql";
import { BUILT_IN_STARTER_VIEWS } from "../src/shared/pivot";
import type { PivotResult } from "../src/shared/pivot";

describe("AQL parser, formatter, and autocomplete", () => {
  it("round-trips a starter config through formatAql and parseAql", () => {
    const starter = BUILT_IN_STARTER_VIEWS[0]!.config;
    const text = formatAql(starter);
    expect(text).toContain("FROM worklogs");
    expect(text).toContain("GROUP BY assignee");
    expect(text).toContain("COLS label");

    const parsed = parseAql(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.config.mode).toBe("pivot");
      expect(parsed.config.rows).toBe("assignee");
      expect(parsed.config.cols).toBe("label");
      expect(parsed.config.metrics).toEqual(["logged", "timeoff", "capacity_delta"]);
    }
  });

  it("parses WHERE filters, slug resolution, and WINDOW date ranges", () => {
    const text = `
      FROM worklogs
      SELECT logged, estimate, remaining
      GROUP BY project_task
      COLS week
      WHERE project IN ("MED") AND label IN ("Regulatory", "Operational Support") AND inherit_labels = false
      WINDOW 2026-12-01..2026-12-31
    `;
    const parsed = parseAql(text, { med: "proj-med-1", MED: "proj-med-1" });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.config.filters.projectIds).toEqual(["proj-med-1"]);
      expect(parsed.config.filters.labelNames).toEqual(["Regulatory", "Operational Support"]);
      expect(parsed.config.inheritParentLabels).toBe(false);
      expect(parsed.config.filters.from).toBe("2026-12-01");
      expect(parsed.config.filters.to).toBe("2026-12-31");
    }
  });

  it("returns clear errors on invalid axes or inverted windows", () => {
    expect(parseAql("FROM worklogs GROUP BY label COLS label").ok).toBe(false);
    expect(parseAql("FROM worklogs WINDOW 2026-12-31..2026-12-01").ok).toBe(false);
    expect(parseAql("FROM unknown_source SELECT logged").ok).toBe(false);
    expect(parseAql("   ").ok).toBe(false);
  });

  it("provides context-aware autocomplete for keywords, metrics, axes, and live values", () => {
    const ctx = {
      projectSlugs: ["MED", "PAC"],
      memberNames: ["Rama S.", "Bima M."],
      labelNames: ["Regulatory", "System Enhancement"],
      statusSlugs: ["todo", "done"],
    };

    const afterFrom = getAqlCompletions("FROM ", 5, ctx);
    expect(afterFrom.map((c) => c.label)).toContain("worklogs");
    expect(afterFrom.map((c) => c.label)).toContain("worklogs_flat");

    const inSelect = getAqlCompletions("FROM worklogs SELECT log", 24, ctx);
    expect(inSelect.map((c) => c.label)).toContain("logged");

    const afterGroupBy = getAqlCompletions("FROM worklogs GROUP BY ", 23, ctx);
    expect(afterGroupBy.map((c) => c.label)).toContain("project_task");

    const insideProjectIn = getAqlCompletions('WHERE project IN ("M', 20, ctx);
    expect(insideProjectIn.map((c) => c.label)).toContain("MED");

    const insideLabelIn = getAqlCompletions('WHERE label IN ("Reg', 20, ctx);
    expect(insideLabelIn.map((c) => c.label)).toContain("Regulatory");

    const afterWindow = getAqlCompletions("WINDOW ", 7, ctx);
    expect(afterWindow.map((c) => c.label)).toContain("this_month");
    expect(afterWindow.map((c) => c.label)).toContain("last_30d");

    const afterOrder = getAqlCompletions("ORDER BY ", 9, ctx);
    expect(afterOrder.map((c) => c.label)).toContain("logged");
  });

  it("parses AQL v2 relative WINDOW, NOT IN, HAVING, ORDER BY, LIMIT and applies post-ops", () => {
    const win = resolveRelativeWindow("last_7d", "2026-12-22");
    expect(win).toEqual({ from: "2026-12-16", to: "2026-12-22" });

    const q = `
      FROM worklogs
      SELECT logged, estimate, remaining
      GROUP BY assignee
      COLS label
      WHERE label NOT IN ("Deprecated") AND status != "archived"
      WINDOW this_month
      HAVING logged >= 5
      ORDER BY logged DESC
      LIMIT 2
    `;
    const parsed = parseAql(q, undefined, "2026-12-22");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.config.filters.from).toBe("2026-12-01");
    expect(parsed.config.filters.to).toBe("2026-12-31");
    expect(parsed.postOps.negativeFilters).toEqual([
      { field: "label", values: ["Deprecated"] },
      { field: "status", values: ["archived"] },
    ]);
    expect(parsed.postOps.having).toEqual([{ metric: "logged", op: ">=", value: 5 }]);
    expect(parsed.postOps.orderBy).toEqual({ field: "logged", direction: "desc" });
    expect(parsed.postOps.limit).toBe(2);

    const mockPivot: PivotResult = {
      mode: "pivot",
      columns: [],
      rows: [
        {
          key: "a",
          label: "Annisa",
          cells: {},
          summary: { windowLogged: 8, allTimeLogged: 8, estimate: 10, remaining: 2, overrun: 0, completedUnderrun: 0 },
        },
        {
          key: "b",
          label: "Bima",
          cells: {},
          summary: { windowLogged: 3, allTimeLogged: 3, estimate: 5, remaining: 2, overrun: 0, completedUnderrun: 0 },
        },
        {
          key: "c",
          label: "Rama",
          cells: {},
          summary: { windowLogged: 15, allTimeLogged: 15, estimate: 12, remaining: 0, overrun: 3, completedUnderrun: 0 },
        },
        {
          key: "d",
          label: "Dimas",
          cells: {},
          summary: { windowLogged: 6, allTimeLogged: 6, estimate: 6, remaining: 0, overrun: 0, completedUnderrun: 0 },
        },
      ],
      fullTotals: { windowLogged: 32, allTimeLogged: 32, estimate: 33, remaining: 4, overrun: 3, completedUnderrun: 0 },
      warnings: [],
    };

    const out = applyAqlPostOps(mockPivot, parsed.postOps);
    expect(out.rows.map((r) => r.label)).toEqual(["Rama", "Annisa"]);
  });
});
