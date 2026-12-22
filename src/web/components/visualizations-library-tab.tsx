import { Button, Input, Label, Switch } from "@kaneo/plugin-sdk/ui";
import { useToast } from "@kaneo/plugin-sdk/web";
import { useMemo, useState } from "react";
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
  ShareVisibility,
  TaskEffortDocument,
  VisualizationRecord,
  VizType,
} from "../../shared/schemas.js";
import {
  useAgileMutations,
  useTimeoffData,
  type WorkspaceMemberDTO,
} from "../hooks/use-agile-queries.js";
import { OptionPopover } from "./option-popover.js";
import { SharePicker, ShareVisibilityBadge } from "./share-picker.js";
import { VizRenderer } from "./viz-renderer.js";

export const VIZ_TYPE_CATALOG: readonly {
  type: VizType;
  label: string;
  desc: string;
}[] = [
  { type: "table", label: "Pivot Table", desc: "Matrix rows × columns with totals & CSV" },
  { type: "flat", label: "Flat Ledger", desc: "Chronological worklog & leave list" },
  { type: "bar", label: "Horizontal Bar", desc: "Ranked bar comparison per row" },
  { type: "column", label: "Vertical Column", desc: "Column chart for side-by-side totals" },
  { type: "stacked_bar", label: "Stacked Bar", desc: "Logged + Remaining + Time-Off breakdown" },
  { type: "donut", label: "Donut Ring", desc: "Proportional share of logged MD" },
  { type: "kpi", label: "KPI Hero Card", desc: "Single big number with key deltas" },
  { type: "progress", label: "Progress List", desc: "Completion bars vs planned estimate" },
] as const;

export type VisualizationsLibraryTabProps = {
  workspaceId: string;
  currentUserId: string | null;
  canShareWorkspace: boolean;
  isAdmin: boolean;
  savedQueries: SavedQueryRecord[];
  visualizations: VisualizationRecord[];
  projects: PivotProjectInput[];
  pivotTasks: PivotTaskInput[];
  relationsByProjectId: Record<string, TaskRelationDTO[]>;
  effortByTaskId: Record<string, TaskEffortDocument>;
  workspaceLabels: WorkspaceLabelDTO[];
  members: WorkspaceMemberDTO[];
  settings: AgileSettings;
  localToday: string;
  weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6;
};

export function VisualizationsLibraryTab({
  workspaceId,
  currentUserId,
  canShareWorkspace,
  isAdmin,
  savedQueries,
  visualizations,
  projects,
  pivotTasks,
  relationsByProjectId,
  effortByTaskId,
  workspaceLabels,
  members,
  settings,
  localToday,
  weekStartsOn,
}: VisualizationsLibraryTabProps) {
  const toast = useToast();
  const mutations = useAgileMutations({ workspaceId });

  const allQueryOptions = useMemo(
    () => [
      ...BUILT_IN_STARTER_VIEWS.map((sv) => ({
        id: sv.id,
        name: `${sv.name} (Seeded)`,
        config: sv.config,
      })),
      ...savedQueries.map((q) => ({
        id: q.id,
        name: q.name,
        config: q.config,
      })),
    ],
    [savedQueries],
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("Capacity Donut");
  const [description, setDescription] = useState("");
  const [queryId, setQueryId] = useState<string>(BUILT_IN_STARTER_VIEWS[0]!.id);
  const [vizType, setVizType] = useState<VizType>("donut");
  const [accentColor, setAccentColor] = useState("#2563eb");
  const [showLegend, setShowLegend] = useState(true);
  const [showValues, setShowValues] = useState(true);
  const [limit, setLimit] = useState(20);
  const [visibility, setVisibility] = useState<ShareVisibility>("personal");
  const [sharedUserIds, setSharedUserIds] = useState<string[]>([]);

  const activeQuery =
    allQueryOptions.find((q) => q.id === queryId) ?? allQueryOptions[0]!;

  const timeoffQuery = useTimeoffData(
    workspaceId,
    activeQuery.config.filters.from ?? localToday,
    activeQuery.config.filters.to ?? localToday,
  );

  const previewResult = useMemo(() => {
    const input = {
      config: activeQuery.config,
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
    return activeQuery.config.mode === "flat_worklog"
      ? computeFlatWorklogs(input)
      : computePivot(input);
  }, [
    activeQuery,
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
  ]);

  const loadForEdit = (v: VisualizationRecord) => {
    setEditingId(v.id);
    setName(v.name);
    setDescription(v.description);
    setQueryId(v.queryId);
    setVizType(v.vizType);
    setAccentColor(v.options.accentColor ?? "#2563eb");
    setShowLegend(v.options.showLegend ?? true);
    setShowValues(v.options.showValues ?? true);
    setLimit(v.options.limit ?? 20);
    setVisibility(v.visibility);
    setSharedUserIds(v.sharedUserIds);
  };

  const handleNew = () => {
    setEditingId(null);
    setName("New Visualization");
    setDescription("");
    setQueryId(BUILT_IN_STARTER_VIEWS[0]!.id);
    setVizType("bar");
    setAccentColor("#2563eb");
    setShowLegend(true);
    setShowValues(true);
    setLimit(20);
    setVisibility("personal");
    setSharedUserIds([]);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("Visualization name is required.");
      return;
    }
    try {
      const payload = {
        name: name.trim(),
        description,
        queryId,
        vizType,
        options: { accentColor, showLegend, showValues, limit },
        visibility,
        sharedUserIds,
      };
      if (editingId) {
        await mutations.updateViz.mutateAsync({ vizId: editingId, ...payload });
        toast.success("Visualization updated");
      } else {
        const res = await mutations.createViz.mutateAsync(payload);
        setEditingId(res.visualization.id);
        toast.success("Visualization saved");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save visualization");
    }
  };

  const handleDelete = async (vizId: string) => {
    try {
      await mutations.deleteViz.mutateAsync(vizId);
      if (editingId === vizId) handleNew();
      toast.success("Visualization deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete visualization");
    }
  };

  const canModifyEditing = useMemo(() => {
    if (!editingId) return true;
    const rec = visualizations.find((v) => v.id === editingId);
    if (!rec) return false;
    return isAdmin || rec.ownerUserId === currentUserId;
  }, [editingId, visualizations, isAdmin, currentUserId]);

  return (
    <div
      data-testid="visualizations-library-tab"
      className="agile:grid agile:grid-cols-1 agile:gap-4 agile:lg:grid-cols-12"
    >
      {/* Library List */}
      <aside className="agile:space-y-3 agile:rounded-md agile:border agile:border-border agile:bg-card agile:p-4 agile:lg:col-span-4">
        <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
          <h2 className="agile:text-sm agile:font-medium">
            Visualizations ({visualizations.length})
          </h2>
          <Button type="button" size="xs" onClick={handleNew}>
            + New Viz
          </Button>
        </div>

        {visualizations.length === 0 ? (
          <p className="agile:rounded-md agile:border agile:border-dashed agile:border-border agile:p-3 agile:text-xs agile:text-muted-foreground">
            Create reusable chart, donut, KPI, or table cards linked to any query and drop them into any dashboard layout.
          </p>
        ) : (
          <div className="agile:space-y-1.5">
            {visualizations.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => loadForEdit(v)}
                className={`agile:flex agile:w-full agile:cursor-pointer agile:flex-col agile:gap-1 agile:rounded-md agile:border agile:p-2.5 agile:text-left agile:text-xs agile:transition-colors ${
                  editingId === v.id
                    ? "agile:border-foreground/40 agile:bg-accent"
                    : "agile:border-border/70 agile:hover:bg-muted/40"
                }`}
              >
                <div className="agile:flex agile:w-full agile:items-center agile:justify-between agile:gap-2">
                  <span className="agile:truncate agile:font-medium">{v.name}</span>
                  <ShareVisibilityBadge
                    visibility={v.visibility}
                    sharedUserIds={v.sharedUserIds}
                  />
                </div>
                <span className="agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                  {v.vizType} · {allQueryOptions.find((q) => q.id === v.queryId)?.name ?? v.queryId}
                </span>
              </button>
            ))}
          </div>
        )}
      </aside>

      {/* Builder & Preview */}
      <section className="agile:space-y-4 agile:rounded-md agile:border agile:border-border agile:bg-card agile:p-4 agile:lg:col-span-8">
        <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2">
          <h2 className="agile:text-sm agile:font-medium">
            {editingId ? "Edit Visualization" : "Create Visualization"}
          </h2>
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
              disabled={!canModifyEditing || mutations.createViz.isPending || mutations.updateViz.isPending}
              onClick={() => void handleSave()}
            >
              {editingId ? "Save Changes" : "Save Visualization"}
            </Button>
          </div>
        </div>

        <div className="agile:grid agile:grid-cols-1 agile:gap-3 agile:md:grid-cols-2">
          <div className="agile:space-y-1">
            <Label htmlFor="viz-name">Card Name</Label>
            <Input
              id="viz-name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="agile:space-y-1">
            <Label htmlFor="viz-query">Source Query</Label>
            <OptionPopover
              id="viz-query"
              value={queryId}
              size="sm"
              searchable={true}
              searchPlaceholder="Search queries..."
              options={allQueryOptions.map((q) => ({ value: q.id, label: q.name }))}
              onChange={(val) => setQueryId(val)}
              className="agile:w-full"
            />
          </div>
        </div>

        {/* Visualization Type Picker */}
        <div className="agile:space-y-1.5">
          <span id="viz-type-group-label" className="agile:text-xs agile:font-medium">
            Visualization Type
          </span>
          <div
            role="group"
            aria-labelledby="viz-type-group-label"
            className="agile:grid agile:grid-cols-2 agile:gap-2 agile:sm:grid-cols-4"
          >
            {VIZ_TYPE_CATALOG.map((vt) => (
              <button
                key={vt.type}
                type="button"
                aria-pressed={vizType === vt.type}
                onClick={() => setVizType(vt.type)}
                className={`agile:flex agile:cursor-pointer agile:flex-col agile:items-start agile:gap-0.5 agile:rounded-md agile:border agile:p-2.5 agile:text-left agile:text-xs agile:transition-colors ${
                  vizType === vt.type
                    ? "agile:border-foreground/40 agile:bg-accent"
                    : "agile:border-border/70 agile:hover:bg-muted/40"
                }`}
              >
                <span className="agile:font-medium">{vt.label}</span>
                <span className="agile:text-[10px] agile:text-muted-foreground">{vt.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Display Options */}
        <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-4 agile:rounded-md agile:border agile:border-border/70 agile:bg-muted/20 agile:p-3 agile:text-xs">
          <label className="agile:flex agile:items-center agile:gap-1.5">
            <span>Accent</span>
            <input
              type="color"
              value={accentColor}
              onChange={(e) => setAccentColor(e.target.value)}
              className="agile:h-6 agile:w-8 agile:cursor-pointer agile:rounded agile:border agile:border-border"
            />
          </label>
          <label className="agile:flex agile:cursor-pointer agile:items-center agile:gap-1.5">
            <Switch checked={showLegend} onCheckedChange={setShowLegend} />
            <span>Legend</span>
          </label>
          <label className="agile:flex agile:cursor-pointer agile:items-center agile:gap-1.5">
            <Switch checked={showValues} onCheckedChange={setShowValues} />
            <span>Values</span>
          </label>
          <label className="agile:flex agile:items-center agile:gap-1.5">
            <span>Limit</span>
            <Input
              type="number"
              min={1}
              max={100}
              value={limit}
              onChange={(e) => setLimit(Math.max(1, Math.min(100, Number(e.target.value) || 20)))}
              className="agile:h-7 agile:w-16"
            />
          </label>
        </div>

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

        <div className="agile:space-y-2 agile:border-t agile:border-border agile:pt-3">
          <div className="agile:text-xs agile:font-semibold">Live Preview</div>
          <div className="agile:rounded-md agile:border agile:border-border agile:p-3">
            <VizRenderer
              vizType={vizType}
              result={previewResult}
              config={activeQuery.config}
              title={name}
              options={{ accentColor, showLegend, showValues, limit }}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
