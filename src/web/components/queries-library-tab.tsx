import { Badge, Button, Input, Label, Switch } from "@kaneo/plugin-sdk/ui";
import { useToast } from "@kaneo/plugin-sdk/web";
import { useMemo, useState } from "react";
import { applyAqlPostOps, formatAql, parseAql } from "../../shared/aql.js";
import {
  clonePivotConfig,
  coerceValidPivotConfig,
} from "../../shared/dashboard-blocks.js";
import {
  BUILT_IN_STARTER_VIEWS,
  computeFlatWorklogs,
  computePivot,
  type PivotProjectInput,
  type PivotTaskInput,
  type WorkspaceLabelDTO,
} from "../../shared/pivot.js";
import type { TaskRelationDTO } from "../../shared/rollup.js";
import type {
  AgileSettings,
  SavedQueryRecord,
  SavedViewConfig,
  ShareVisibility,
  TaskEffortDocument,
} from "../../shared/schemas.js";
import {
  useAgileMutations,
  useTimeoffData,
  type WorkspaceMemberDTO,
} from "../hooks/use-agile-queries.js";
import { AqlEditor } from "./aql-editor.js";
import { DatePicker } from "./date-picker.js";
import { OptionPopover } from "./option-popover.js";
import { SharePicker, ShareVisibilityBadge } from "./share-picker.js";
import { VizRenderer } from "./viz-renderer.js";

export type QueriesLibraryTabProps = {
  workspaceId: string;
  currentUserId: string | null;
  canShareWorkspace: boolean;
  isAdmin: boolean;
  savedQueries: SavedQueryRecord[];
  projects: PivotProjectInput[];
  pivotTasks: PivotTaskInput[];
  relationsByProjectId: Record<string, TaskRelationDTO[]>;
  effortByTaskId: Record<string, TaskEffortDocument>;
  workspaceLabels: WorkspaceLabelDTO[];
  labelChoices: Array<{ key: string; display: string }>;
  members: WorkspaceMemberDTO[];
  settings: AgileSettings;
  localToday: string;
  weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6;
};

export function QueriesLibraryTab({
  workspaceId,
  currentUserId,
  canShareWorkspace,
  isAdmin,
  savedQueries,
  projects,
  pivotTasks,
  relationsByProjectId,
  effortByTaskId,
  workspaceLabels,
  labelChoices,
  members,
  settings,
  localToday,
  weekStartsOn,
}: QueriesLibraryTabProps) {
  const toast = useToast();
  const mutations = useAgileMutations({ workspaceId });

  const projectSlugById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of projects) map[p.id] = p.slug;
    return map;
  }, [projects]);

  const projectIdBySlug = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of projects) {
      map[p.slug.toLowerCase()] = p.id;
      map[p.slug] = p.id;
    }
    return map;
  }, [projects]);

  const statusSlugs = useMemo(
    () => [...new Set(pivotTasks.map((t) => t.status))].sort(),
    [pivotTasks],
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("New Agile Query");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<ShareVisibility>("personal");
  const [sharedUserIds, setSharedUserIds] = useState<string[]>([]);
  const [config, setConfig] = useState<SavedViewConfig>(() =>
    clonePivotConfig(BUILT_IN_STARTER_VIEWS[0]!.config),
  );
  const [editorMode, setEditorMode] = useState<"visual" | "aql">("visual");
  const [aqlText, setAqlText] = useState(() =>
    formatAql(BUILT_IN_STARTER_VIEWS[0]!.config, projectSlugById),
  );
  const [previewViz, setPreviewViz] = useState<"table" | "bar">("table");

  const timeoffQuery = useTimeoffData(
    workspaceId,
    config.filters.from ?? localToday,
    config.filters.to ?? localToday,
  );

  const activePostOps = useMemo(() => {
    const parsed = parseAql(aqlText, projectIdBySlug, localToday);
    return parsed.ok ? parsed.postOps : undefined;
  }, [aqlText, projectIdBySlug, localToday]);

  const previewResult = useMemo(() => {
    const input = {
      config,
      projects,
      tasks: pivotTasks,
      relationsByProjectId,
      effortByTaskId,
      workspaceLabels,
      members: members.map((m) => ({ id: m.id, name: m.name, role: m.role })),
      leaves: timeoffQuery.data?.entries ?? [],
      holidays: timeoffQuery.data?.holidays ?? [],
      workingDays: settings.workingDays,
      dailyCapacityDays: settings.dailyCapacityDays,
      today: localToday,
      weekStartsOn,
    };
    const raw =
      config.mode === "flat_worklog"
        ? computeFlatWorklogs(input)
        : computePivot(input);
    return applyAqlPostOps(raw, activePostOps);
  }, [
    config,
    projects,
    pivotTasks,
    relationsByProjectId,
    effortByTaskId,
    workspaceLabels,
    members,
    timeoffQuery.data,
    settings.workingDays,
    settings.dailyCapacityDays,
    localToday,
    weekStartsOn,
    activePostOps,
  ]);

  const applyConfig = (next: SavedViewConfig) => {
    const valid = coerceValidPivotConfig(next);
    setConfig(valid);
    setAqlText(formatAql(valid, projectSlugById));
  };

  const loadForEdit = (q: SavedQueryRecord) => {
    setEditingId(q.id);
    setName(q.name);
    setDescription(q.description);
    setVisibility(q.visibility);
    setSharedUserIds(q.sharedUserIds);
    setConfig(clonePivotConfig(q.config));
    setAqlText(q.aql || formatAql(q.config, projectSlugById));
  };

  const cloneStarter = (starter: (typeof BUILT_IN_STARTER_VIEWS)[number]) => {
    setEditingId(null);
    setName(`${starter.name} (Copy)`);
    setDescription("");
    setVisibility("personal");
    setSharedUserIds([]);
    applyConfig(clonePivotConfig(starter.config));
  };

  const handleNew = () => {
    setEditingId(null);
    setName("New Query");
    setDescription("");
    setVisibility("personal");
    setSharedUserIds([]);
    applyConfig(clonePivotConfig(BUILT_IN_STARTER_VIEWS[0]!.config));
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("Query name is required.");
      return;
    }
    try {
      if (editingId) {
        await mutations.updateQuery.mutateAsync({
          queryId: editingId,
          name: name.trim(),
          description,
          visibility,
          sharedUserIds,
          config,
          aql: aqlText,
        });
        toast.success("Query updated");
      } else {
        const res = await mutations.createQuery.mutateAsync({
          name: name.trim(),
          description,
          visibility,
          sharedUserIds,
          config,
          aql: aqlText,
        });
        setEditingId(res.query.id);
        toast.success("Query saved");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save query");
    }
  };

  const handleDelete = async (queryId: string) => {
    try {
      await mutations.deleteQuery.mutateAsync(queryId);
      if (editingId === queryId) handleNew();
      toast.success("Query deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete query");
    }
  };

  const canModifyEditing = useMemo(() => {
    if (!editingId) return true;
    const rec = savedQueries.find((q) => q.id === editingId);
    if (!rec) return false;
    return isAdmin || rec.ownerUserId === currentUserId;
  }, [editingId, savedQueries, isAdmin, currentUserId]);

  const toggleProject = (pid: string) => {
    const exists = config.filters.projectIds.includes(pid);
    applyConfig({
      ...config,
      filters: {
        ...config.filters,
        projectIds: exists
          ? config.filters.projectIds.filter((id) => id !== pid)
          : [...config.filters.projectIds, pid],
      },
    });
  };

  const toggleLabel = (lbl: string) => {
    const exists = config.filters.labelNames.includes(lbl);
    applyConfig({
      ...config,
      filters: {
        ...config.filters,
        labelNames: exists
          ? config.filters.labelNames.filter((x) => x !== lbl)
          : [...config.filters.labelNames, lbl],
      },
    });
  };

  return (
    <div
      data-testid="queries-library-tab"
      className="agile:grid agile:grid-cols-1 agile:gap-4 agile:lg:grid-cols-12"
    >
      {/* Left Library Rail */}
      <aside className="agile:space-y-4 agile:rounded-md agile:border agile:border-border agile:bg-card agile:p-4 agile:lg:col-span-4">
        <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
          <h2 className="agile:text-sm agile:font-medium">Query Library</h2>
          <Button type="button" size="xs" onClick={handleNew}>
            + New Query
          </Button>
        </div>

        <div className="agile:space-y-1.5">
          <div className="agile:text-[11px] agile:font-medium agile:text-muted-foreground">
            Saved Queries ({savedQueries.length})
          </div>
          {savedQueries.length === 0 ? (
            <p className="agile:rounded-md agile:border agile:border-dashed agile:border-border agile:p-3 agile:text-xs agile:text-muted-foreground">
              No custom queries yet. Clone a seeded query below or click + New Query.
            </p>
          ) : (
            savedQueries.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => loadForEdit(q)}
                className={`agile:flex agile:w-full agile:cursor-pointer agile:flex-col agile:gap-1 agile:rounded-md agile:border agile:p-2.5 agile:text-left agile:text-xs agile:transition-colors ${
                  editingId === q.id
                    ? "agile:border-foreground/40 agile:bg-accent"
                    : "agile:border-border/70 agile:hover:bg-muted/40"
                }`}
              >
                <div className="agile:flex agile:w-full agile:items-center agile:justify-between agile:gap-2">
                  <span className="agile:truncate agile:font-medium">{q.name}</span>
                  <ShareVisibilityBadge
                    visibility={q.visibility}
                    sharedUserIds={q.sharedUserIds}
                  />
                </div>
                <span className="agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                  {q.config.mode === "flat_worklog"
                    ? "flat_worklog"
                    : `${q.config.rows} × ${q.config.cols}`}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="agile:space-y-1.5">
          <div className="agile:text-[11px] agile:font-medium agile:text-muted-foreground">
            Seeded Queries
          </div>
          {BUILT_IN_STARTER_VIEWS.map((sv) => (
            <div
              key={sv.id}
              className="agile:flex agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:border agile:border-border/60 agile:p-2.5 agile:text-xs"
            >
              <div className="agile:min-w-0">
                <div className="agile:truncate agile:font-medium">{sv.name}</div>
                <div className="agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                  {sv.config.mode === "flat_worklog"
                    ? "flat_worklog"
                    : `${sv.config.rows} × ${sv.config.cols}`}
                </div>
              </div>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => cloneStarter(sv)}
              >
                Clone
              </Button>
            </div>
          ))}
        </div>
      </aside>

      {/* Right Query Studio */}
      <section className="agile:space-y-4 agile:rounded-md agile:border agile:border-border agile:bg-card agile:p-4 agile:lg:col-span-8">
        <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2">
          <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-2">
            <h2 className="agile:text-sm agile:font-medium">
              {editingId ? "Edit Query" : "Create Query"}
            </h2>
            <div className="agile:inline-flex agile:overflow-hidden agile:rounded-md agile:border agile:border-border agile:bg-muted/40 agile:p-0.5">
              <button
                type="button"
                onClick={() => setEditorMode("visual")}
                className={`agile:h-6 agile:cursor-pointer agile:rounded-sm agile:px-2.5 agile:text-[11px] agile:font-medium agile:transition-colors ${
                  editorMode === "visual"
                    ? "agile:bg-card agile:text-foreground"
                    : "agile:text-muted-foreground agile:hover:text-foreground"
                }`}
              >
                Visual Builder
              </button>
              <button
                type="button"
                onClick={() => {
                  setAqlText(formatAql(config, projectSlugById));
                  setEditorMode("aql");
                }}
                className={`agile:h-6 agile:cursor-pointer agile:rounded-sm agile:px-2.5 agile:text-[11px] agile:font-medium agile:transition-colors ${
                  editorMode === "aql"
                    ? "agile:bg-card agile:text-foreground"
                    : "agile:text-muted-foreground agile:hover:text-foreground"
                }`}
              >
                AQL Editor
              </button>
            </div>
          </div>

          <div className="agile:flex agile:items-center agile:gap-2">
            {editingId && canModifyEditing && (
              <Button
                type="button"
                size="xs"
                variant="destructive-outline"
                onClick={() => void handleDelete(editingId)}
              >
                Delete
              </Button>
            )}
            <Button
              type="button"
              size="xs"
              disabled={!canModifyEditing || mutations.createQuery.isPending || mutations.updateQuery.isPending}
              onClick={() => void handleSave()}
            >
              {editingId ? "Save Changes" : "Save Query"}
            </Button>
          </div>
        </div>

        <div className="agile:grid agile:grid-cols-1 agile:gap-3 agile:md:grid-cols-2">
          <div className="agile:space-y-1">
            <Label htmlFor="q-name">Query Name</Label>
            <Input
              id="q-name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="agile:space-y-1">
            <Label htmlFor="q-desc">Description</Label>
            <Input
              id="q-desc"
              type="text"
              maxLength={300}
              placeholder="What question does this query answer?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        {editorMode === "visual" ? (
          <div className="agile:space-y-3 agile:rounded-md agile:border agile:border-border/70 agile:bg-muted/20 agile:p-3 agile:text-xs">
            <div className="agile:grid agile:grid-cols-1 agile:gap-3 agile:sm:grid-cols-3">
              <div className="agile:space-y-1">
                <Label htmlFor="q-mode">Source / Mode</Label>
                <OptionPopover
                  id="q-mode"
                  value={config.mode}
                  size="sm"
                  searchable={false}
                  options={[
                    { value: "pivot", label: "Pivot Matrix" },
                    { value: "flat_worklog", label: "Flat Worklog" },
                  ]}
                  onChange={(val) =>
                    applyConfig({ ...config, mode: val as SavedViewConfig["mode"] })
                  }
                  className="agile:w-full"
                />
              </div>
              <div className="agile:space-y-1">
                <Label htmlFor="q-rows">Group By (Rows)</Label>
                <OptionPopover
                  id="q-rows"
                  value={config.rows}
                  size="sm"
                  disabled={config.mode === "flat_worklog"}
                  options={[
                    { value: "assignee", label: "Assignee" },
                    { value: "project", label: "Project" },
                    { value: "story", label: "Initiative / Story" },
                    { value: "project_task", label: "Project / Task" },
                    { value: "label", label: "Label" },
                    { value: "status", label: "Status" },
                  ]}
                  onChange={(val) =>
                    applyConfig({ ...config, rows: val as SavedViewConfig["rows"] })
                  }
                  className="agile:w-full"
                />
              </div>
              <div className="agile:space-y-1">
                <Label htmlFor="q-cols">Columns</Label>
                <OptionPopover
                  id="q-cols"
                  value={config.cols}
                  size="sm"
                  disabled={config.mode === "flat_worklog"}
                  options={[
                    { value: "label", label: "Label" },
                    { value: "assignee", label: "Assignee / Member" },
                    { value: "month", label: "Month" },
                    { value: "week", label: "Week" },
                    { value: "project", label: "Project" },
                    { value: "none", label: "None" },
                  ]}
                  onChange={(val) =>
                    applyConfig({ ...config, cols: val as SavedViewConfig["cols"] })
                  }
                  className="agile:w-full"
                />
              </div>
            </div>
            <div className="agile:grid agile:grid-cols-1 agile:gap-3 agile:sm:grid-cols-2">
              <div className="agile:space-y-1">
                <Label htmlFor="q-start-date">From</Label>
                <DatePicker
                  id="q-start-date"
                  value={config.filters.from ?? ""}
                  size="sm"
                  placeholder="Any start"
                  onChange={(iso) =>
                    applyConfig({
                      ...config,
                      filters: { ...config.filters, from: iso || null },
                    })
                  }
                />
              </div>
              <div className="agile:space-y-1">
                <Label htmlFor="q-end-date">To</Label>
                <DatePicker
                  id="q-end-date"
                  value={config.filters.to ?? ""}
                  size="sm"
                  align="right"
                  placeholder="Any end"
                  onChange={(iso) =>
                    applyConfig({
                      ...config,
                      filters: { ...config.filters, to: iso || null },
                    })
                  }
                />
              </div>
            </div>

            <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-3">
              {projects.length > 0 && (
                <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1">
                  <span className="agile:text-muted-foreground">Projects:</span>
                  {projects.map((p) => {
                    const active = config.filters.projectIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleProject(p.id)}
                        className={`agile:cursor-pointer agile:rounded-md agile:border agile:px-2 agile:py-1 agile:font-mono agile:text-[11px] agile:font-medium agile:transition-colors ${
                          active
                            ? "agile:border-foreground/40 agile:bg-accent agile:text-foreground"
                            : "agile:border-border/70 agile:bg-background agile:hover:bg-muted/40"
                        }`}
                      >
                        {p.slug.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              )}

              {labelChoices.length > 0 && (
                <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1">
                  <span className="agile:text-muted-foreground">Labels:</span>
                  {labelChoices.map((l) => {
                    const active = config.filters.labelNames.includes(l.display);
                    return (
                      <button
                        key={l.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleLabel(l.display)}
                        className={`agile:cursor-pointer agile:rounded-md agile:border agile:px-2 agile:py-1 agile:text-[11px] agile:font-medium agile:transition-colors ${
                          active
                            ? "agile:border-foreground/40 agile:bg-accent agile:text-foreground"
                            : "agile:border-border/70 agile:bg-background agile:hover:bg-muted/40"
                        }`}
                      >
                        {l.display}
                      </button>
                    );
                  })}
                </div>
              )}

              <label className="agile:flex agile:cursor-pointer agile:items-center agile:gap-1.5">
                <Switch
                  checked={config.inheritParentLabels}
                  onCheckedChange={(checked) =>
                    applyConfig({ ...config, inheritParentLabels: checked })
                  }
                />
                <span>Inherit parent labels</span>
              </label>
            </div>
          </div>
        ) : (
          <AqlEditor
            value={aqlText}
            projectIdBySlug={projectIdBySlug}
            context={{
              projectSlugs: projects.map((p) => p.slug.toUpperCase()),
              memberNames: members.map((m) => m.name),
              labelNames: labelChoices.map((l) => l.display),
              statusSlugs,
            }}
            onChange={(text, parsed) => {
              setAqlText(text);
              if (parsed) setConfig(coerceValidPivotConfig(parsed));
            }}
          />
        )}

        <SharePicker
          visibility={visibility}
          sharedUserIds={sharedUserIds}
          members={members}
          canShareWorkspace={canShareWorkspace}
          onChange={({ visibility: v, sharedUserIds: ids }) => {
            setVisibility(v);
            setSharedUserIds(ids);
          }}
        />

        {/* Live Preview */}
        <div className="agile:space-y-2 agile:border-t agile:border-border agile:pt-3">
          <div className="agile:flex agile:items-center agile:justify-between">
            <span className="agile:text-xs agile:font-semibold">Live Preview</span>
            <div className="agile:flex agile:items-center agile:gap-1">
              <Button
                type="button"
                size="xs"
                variant={previewViz === "table" ? "default" : "outline"}
                onClick={() => setPreviewViz("table")}
              >
                Table
              </Button>
              <Button
                type="button"
                size="xs"
                variant={previewViz === "bar" ? "default" : "outline"}
                onClick={() => setPreviewViz("bar")}
              >
                Bar
              </Button>
            </div>
          </div>
          <VizRenderer
            vizType={config.mode === "flat_worklog" && previewViz === "table" ? "flat" : previewViz}
            result={previewResult}
            config={config}
            title={name}
          />
        </div>
      </section>
    </div>
  );
}
