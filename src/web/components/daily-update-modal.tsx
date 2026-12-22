import { Badge, Button, Input, Label, Switch, Textarea } from "@kaneo/plugin-sdk/ui";
import {
  useCurrentUser,
  useT,
  useToast,
  useUpdateTask,
  type PluginProjectColumn,
  type PluginTask,
} from "@kaneo/plugin-sdk/web";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { isValidCalendarDate, todayLocal } from "../../shared/dates.js";
import { normalizeTaskWorklogs } from "../../shared/rollup.js";
import {
  getEffectivePlanUpdatedAt,
  MAX_DAILY_ACTUAL_DAYS,
  MAX_PLAN_DAYS,
  type TaskEffortDocument,
} from "../../shared/schemas.js";
import {
  patchTaskInBundleCache,
  useAgileMutations,
  type WorkspaceMemberDTO,
} from "../hooks/use-agile-queries.js";
import { DatePicker } from "./date-picker.js";
import { ModalDialog } from "./modal-dialog.js";
import { OptionPopover } from "./option-popover.js";

export type SelectOption = {
  value: string;
  label: string;
};

type SelectProps = {
  id?: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  onChange: (value: string) => void;
};

export function Select({
  id,
  value,
  options,
  placeholder = "Select…",
  disabled = false,
  "aria-invalid": ariaInvalid,
  onChange,
}: SelectProps) {
  return (
    <OptionPopover
      id={id}
      value={value}
      options={options}
      placeholder={placeholder}
      disabled={disabled}
      size="md"
      ariaInvalid={ariaInvalid}
      onChange={onChange}
      className="agile:w-full"
    />
  );
}

export type DailyUpdateModalProps = {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  projectId: string;
  task: PluginTask;
  columns: PluginProjectColumn[];
  initialDate?: string;
  effortDoc?: TaskEffortDocument;
  allTasks: PluginTask[];
  canUpdateTasks: boolean;
  canUpdateProjects: boolean;
  mirrorCustomFields: boolean;
  /** Optional compact cell Log Work mode (uses /worklogs/:date/:userId) */
  compactMode?: boolean;
  /** Optional target userId (defaults to current user) */
  targetUserId?: string;
  /** Optional workspace members list for admin contributor selector & teammate summary */
  members?: WorkspaceMemberDTO[];
  /** Optional Workspace Admin capability flag */
  canManageSettings?: boolean;
  /** Optional read-only inspection mode (non-admin viewing teammate cell) */
  readOnly?: boolean;
};

export function DailyUpdateModal({
  open,
  onClose,
  workspaceId,
  projectId,
  task,
  columns,
  initialDate,
  effortDoc,
  allTasks,
  canUpdateTasks,
  canUpdateProjects,
  mirrorCustomFields,
  compactMode = false,
  targetUserId: initialTargetUserId,
  members = [],
  canManageSettings = false,
  readOnly = false,
}: DailyUpdateModalProps) {
  const t = useT();
  const toast = useToast();
  const updateTask = useUpdateTask();
  const currentUser = useCurrentUser();
  const queryClient = useQueryClient();

  const actorId = currentUser?.id ?? task.assigneeId ?? "unassigned";
  const effectiveEditable = canUpdateTasks && !readOnly;

  const finalStatusSlugs = useMemo(
    () => new Set(columns.filter((c) => c.isFinal).map((c) => c.slug)),
    [columns],
  );
  const mutations = useAgileMutations({
    workspaceId,
    projectId,
    allTasks,
    finalStatusSlugs,
    mirrorCustomFields,
    canUpdateProjects,
  });

  const normalizedWorklogs = useMemo(() => normalizeTaskWorklogs(effortDoc), [effortDoc]);

  const resolvedDate = initialDate ?? todayLocal();
  const resolvedUserId = initialTargetUserId ?? actorId;

  const [date, setDate] = useState(resolvedDate);
  const [selectedUserId, setSelectedUserId] = useState(resolvedUserId);
  const [status, setStatus] = useState(task.status);
  const [planDays, setPlanDays] = useState(String(effortDoc?.planDays ?? 0));
  const [actualDays, setActualDays] = useState(
    String(normalizedWorklogs[resolvedDate]?.[resolvedUserId]?.actualDays ?? 0),
  );
  const [note, setNote] = useState(normalizedWorklogs[resolvedDate]?.[resolvedUserId]?.note ?? "");
  const [isBlocker, setIsBlocker] = useState(
    Boolean(normalizedWorklogs[resolvedDate]?.[resolvedUserId]?.isBlocker),
  );
  const [trackedPlanUpdatedAt, setTrackedPlanUpdatedAt] = useState<string | null>(
    getEffectivePlanUpdatedAt(effortDoc),
  );
  const [trackedEntryUpdatedAt, setTrackedEntryUpdatedAt] = useState<string | null>(
    normalizedWorklogs[resolvedDate]?.[resolvedUserId]?.updatedAt ?? null,
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const d = initialDate ?? todayLocal();
    const uid = initialTargetUserId ?? actorId;
    const entry = normalizedWorklogs[d]?.[uid];
    setDate(d);
    setSelectedUserId(uid);
    setStatus(task.status);
    setPlanDays(String(effortDoc?.planDays ?? 0));
    setActualDays(String(entry?.actualDays ?? 0));
    setNote(entry?.note ?? "");
    setIsBlocker(Boolean(entry?.isBlocker));
    setTrackedPlanUpdatedAt(getEffectivePlanUpdatedAt(effortDoc));
    setTrackedEntryUpdatedAt(entry?.updatedAt ?? null);
  }, [open, task.id, task.status, initialDate, initialTargetUserId, actorId, effortDoc, normalizedWorklogs]);

  const syncEntryFields = (nextDate: string, nextUserId: string) => {
    const entry = normalizedWorklogs[nextDate]?.[nextUserId];
    setActualDays(String(entry?.actualDays ?? 0));
    setNote(entry?.note ?? "");
    setIsBlocker(Boolean(entry?.isBlocker));
    setTrackedEntryUpdatedAt(entry?.updatedAt ?? null);
  };

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    syncEntryFields(nextDate, selectedUserId);
  };

  const handleContributorChange = (nextUserId: string) => {
    setSelectedUserId(nextUserId);
    syncEntryFields(date, nextUserId);
  };

  const validationError = useMemo(() => {
    if (!isValidCalendarDate(date)) {
      return { field: "date" as const, message: "Enter a valid YYYY-MM-DD calendar date." };
    }
    if (!compactMode) {
      const parsedPlan = Number(planDays);
      if (!Number.isFinite(parsedPlan) || parsedPlan < 0 || parsedPlan > MAX_PLAN_DAYS) {
        return {
          field: "planDays" as const,
          message: `Plan (d) must be between 0 and ${MAX_PLAN_DAYS}.`,
        };
      }
    }
    const parsedActual = Number(actualDays);
    if (!Number.isFinite(parsedActual) || parsedActual < 0 || parsedActual > MAX_DAILY_ACTUAL_DAYS) {
      return {
        field: "actualDays" as const,
        message: `Actual (d) must be between 0 and ${MAX_DAILY_ACTUAL_DAYS}.`,
      };
    }
    return null;
  }, [date, planDays, actualDays, compactMode]);

  const teammatesOnDate = Object.entries(normalizedWorklogs[date] ?? {}).filter(
    ([uid]) => uid !== selectedUserId,
  );
  const memberNameById = new Map(members.map((m) => [m.id, m.name]));
  const hasExistingEntry = Boolean(normalizedWorklogs[date]?.[selectedUserId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveEditable || saving || validationError) return;
    setSaving(true);
    try {
      const parsedActual = Number(actualDays);
      if (compactMode) {
        const res = await mutations.upsertWorklog.mutateAsync({
          projectId,
          allTasks,
          finalStatusSlugs,
          taskId: task.id,
          date,
          userId: selectedUserId,
          actualDays: parsedActual,
          note,
          isBlocker,
          expectedEntryUpdatedAt: trackedEntryUpdatedAt,
        });
        const nextEntry = normalizeTaskWorklogs(res.record)[date]?.[selectedUserId];
        setTrackedEntryUpdatedAt(nextEntry?.updatedAt ?? null);
        toast.success(t("daily.saveUpdate"));
        onClose();
        return;
      }

      const parsedPlan = Number(planDays);
      const res = await mutations.putDaily.mutateAsync({
        projectId,
        allTasks,
        finalStatusSlugs,
        taskId: task.id,
        date,
        actualDays: parsedActual,
        note,
        isBlocker,
        planDays: parsedPlan,
        expectedPlanUpdatedAt: trackedPlanUpdatedAt,
        expectedEntryUpdatedAt: trackedEntryUpdatedAt,
      });
      setTrackedPlanUpdatedAt(getEffectivePlanUpdatedAt(res.record));
      const nextEntry = normalizeTaskWorklogs(res.record)[date]?.[actorId];
      setTrackedEntryUpdatedAt(nextEntry?.updatedAt ?? null);

      if (status !== task.status) {
        await updateTask(task.id, { status });
        patchTaskInBundleCache(queryClient, workspaceId, projectId, task.id, { status });
      }
      toast.success(t("daily.saveUpdate"));
      onClose();
    } catch (err) {
      const statusCode = (err as { status?: number })?.status;
      if (statusCode === 409) {
        toast.error(t("daily.conflict"));
      } else {
        toast.error(err instanceof Error ? err.message : "Failed to save daily update");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleClearEntry = async () => {
    if (!effectiveEditable || saving || !compactMode) return;
    setSaving(true);
    try {
      await mutations.deleteWorklog.mutateAsync({
        projectId,
        allTasks,
        finalStatusSlugs,
        taskId: task.id,
        date,
        userId: selectedUserId,
        expectedEntryUpdatedAt: trackedEntryUpdatedAt,
      });
      toast.success(t("daily.clearEntry"));
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to clear entry");
    } finally {
      setSaving(false);
    }
  };

  const dialogTitle = readOnly
    ? t("daily.readOnlyTitle")
    : compactMode
      ? t("daily.logWorkTitle")
      : t("daily.title");

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`${dialogTitle} · ${task.title}`}
      closeLabel={t("common.close")}
      size="md"
    >
      <form onSubmit={handleSubmit} className="agile:space-y-3">

          {compactMode && (
            <div className="agile:grid agile:grid-cols-2 agile:gap-2">
              <div className="agile:space-y-1">
                <Label htmlFor="agile-daily-date">{t("daily.date")}</Label>
                <DatePicker
                  id="agile-daily-date"
                  value={date}
                  clearable={false}
                  size="md"
                  ariaInvalid={validationError?.field === "date"}
                  disabled={!effectiveEditable || saving}
                  onChange={handleDateChange}
                />
              </div>
              <div className="agile:space-y-1">
                <Label htmlFor="agile-daily-contributor">{t("daily.contributor")}</Label>
                {canManageSettings && members.length > 0 && !readOnly ? (
                  <Select
                    id="agile-daily-contributor"
                    value={selectedUserId}
                    disabled={saving}
                    options={members
                      .filter((m) => m.role !== "viewer")
                      .map((m) => ({ value: m.id, label: m.name }))}
                    onChange={handleContributorChange}
                  />
                ) : (
                  <div className="agile:flex agile:h-9 agile:items-center agile:rounded-md agile:border agile:border-border agile:bg-muted/20 agile:px-3 agile:text-xs">
                    {memberNameById.get(selectedUserId) ?? selectedUserId}
                  </div>
                )}
              </div>
            </div>
          )}

          {!compactMode && (
            <div className="agile:grid agile:grid-cols-2 agile:gap-2">
              <div className="agile:space-y-1">
                <Label htmlFor="agile-daily-status">{t("daily.status")}</Label>
                <Select
                  id="agile-daily-status"
                  value={status}
                  disabled={!effectiveEditable || saving}
                  options={columns.map((col) => ({ value: col.slug, label: col.name }))}
                  onChange={setStatus}
                />
              </div>
              <div className="agile:space-y-1">
                <Label htmlFor="agile-daily-date">{t("daily.date")}</Label>
                <DatePicker
                  id="agile-daily-date"
                  value={date}
                  clearable={false}
                  size="md"
                  ariaInvalid={validationError?.field === "date"}
                  disabled={!effectiveEditable || saving}
                  onChange={handleDateChange}
                />
              </div>
            </div>
          )}

          <div className={`agile:grid ${compactMode ? "agile:grid-cols-1" : "agile:grid-cols-2"} agile:gap-2`}>
            {!compactMode && (
              <div className="agile:space-y-1">
                <Label htmlFor="agile-daily-plan">{t("common.plan")}</Label>
                <Input
                  id="agile-daily-plan"
                  type="number"
                  min={0}
                  max={365}
                  step={0.25}
                  value={planDays}
                  aria-invalid={validationError?.field === "planDays"}
                  disabled={!effectiveEditable || saving}
                  onChange={(e) => setPlanDays(e.target.value)}
                />
              </div>
            )}
            <div className="agile:space-y-1">
              <Label htmlFor="agile-daily-actual">{t("common.actual")}</Label>
              <Input
                id="agile-daily-actual"
                type="number"
                autoFocus={effectiveEditable}
                data-autofocus={effectiveEditable ? "" : undefined}
                min={0}
                max={3}
                step={0.25}
                value={actualDays}
                aria-invalid={validationError?.field === "actualDays"}
                disabled={!effectiveEditable || saving}
                onChange={(e) => setActualDays(e.target.value)}
              />
              <div className="agile:flex agile:items-center agile:gap-1">
                {(compactMode ? ["0.25", "0.5", "0.75", "1"] : ["0.5", "1", "1.5"]).map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="xs"
                    aria-pressed={actualDays === preset}
                    variant={actualDays === preset ? "default" : "outline"}
                    disabled={!effectiveEditable || saving}
                    onClick={() => setActualDays(preset)}
                  >
                    {preset}d
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="agile:space-y-1">
            <Label htmlFor="agile-daily-note">{t("daily.note")}</Label>
            <Textarea
              id="agile-daily-note"
              maxLength={1000}
              rows={compactMode ? 2 : 3}
              value={note}
              disabled={!effectiveEditable || saving}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div className="agile:flex agile:items-center agile:justify-between">
            <Label htmlFor="agile-daily-blocker">{t("daily.isBlocker")}</Label>
            <Switch
              id="agile-daily-blocker"
              checked={isBlocker}
              disabled={!effectiveEditable || saving}
              onCheckedChange={setIsBlocker}
            />
          </div>

          {teammatesOnDate.length > 0 && (
            <div className="agile:rounded-md agile:border agile:border-border agile:bg-muted/20 agile:p-2 agile:text-xs">
              <div className="agile:mb-1 agile:font-medium agile:text-muted-foreground">
                Teammates logged on {date}
              </div>
              <div className="agile:flex agile:flex-wrap agile:gap-1.5">
                {teammatesOnDate.map(([uid, entry]) => (
                  <Badge key={uid} variant="secondary" size="sm">
                    {memberNameById.get(uid) ?? uid}: {entry.actualDays.toFixed(2)}d
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {validationError && (
            <p role="alert" className="agile:text-xs agile:text-destructive">
              {validationError.message}
            </p>
          )}

          <div className="agile:flex agile:items-center agile:justify-between agile:gap-2 agile:pt-2">
            <div>
              {compactMode && effectiveEditable && hasExistingEntry && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => void handleClearEntry()}
                >
                  {t("daily.clearEntry")}
                </Button>
              )}
            </div>
            <div className="agile:flex agile:gap-2">
              <Button type="button" size="sm" variant="outline" onClick={onClose}>
                {readOnly ? t("common.close") : t("common.cancel")}
              </Button>
              {!readOnly && (
                <Button
                  type="submit"
                  size="sm"
                  disabled={!effectiveEditable || saving || Boolean(validationError)}
                >
                  {t("daily.saveUpdate")}
                </Button>
              )}
            </div>
          </div>
        </form>
    </ModalDialog>
  );
}
