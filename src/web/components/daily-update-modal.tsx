import { Button, Input, Label, Switch, Textarea } from "@kaneo/plugin-sdk/ui";
import {
  useT,
  useToast,
  useUpdateTask,
  type PluginProjectColumn,
  type PluginTask,
} from "@kaneo/plugin-sdk/web";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { isValidCalendarDate, todayLocal } from "../../shared/dates.js";
import { MAX_DAILY_ACTUAL_DAYS, MAX_PLAN_DAYS, type TaskEffortDocument } from "../../shared/schemas.js";
import { useAgileMutations } from "../hooks/use-agile-queries.js";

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
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const selected = options.find((opt) => opt.value === value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const idx = options.findIndex((o) => o.value === value);
      const nextIdx =
        e.key === "ArrowDown"
          ? Math.min(options.length - 1, idx + 1)
          : Math.max(0, idx - 1);
      const nextOpt = options[nextIdx];
      if (nextOpt) onChange(nextOpt.value);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen((prev) => !prev);
    }
  };

  return (
    <div ref={rootRef} className="agile:relative agile:w-full">
      <button
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        aria-invalid={ariaInvalid}
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className="agile:flex agile:h-9 agile:w-full agile:cursor-pointer agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:border agile:border-input agile:bg-background agile:px-3 agile:text-left agile:text-sm agile:text-foreground agile:shadow-xs agile:transition-colors hover:agile:bg-accent/50 focus-visible:agile:outline-none focus-visible:agile:ring-2 focus-visible:agile:ring-ring disabled:agile:cursor-not-allowed disabled:agile:opacity-50"
      >
        <span className={`agile:truncate ${selected ? "" : "agile:text-muted-foreground"}`}>
          {selected ? selected.label : placeholder}
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`agile:shrink-0 agile:text-muted-foreground agile:transition-transform agile:duration-150 ${
            open ? "agile:rotate-180" : ""
          }`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          className="agile:absolute agile:left-0 agile:right-0 agile:top-[calc(100%+4px)] agile:z-50 agile:max-h-56 agile:overflow-y-auto agile:rounded-md agile:border agile:border-border agile:bg-popover agile:p-1 agile:text-popover-foreground agile:shadow-md"
        >
          {options.length === 0 ? (
            <div className="agile:px-2.5 agile:py-1.5 agile:text-xs agile:text-muted-foreground">
              No options
            </div>
          ) : (
            options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`agile:flex agile:w-full agile:cursor-pointer agile:items-center agile:justify-between agile:gap-2 agile:rounded-sm agile:px-2.5 agile:py-1.5 agile:text-left agile:text-xs agile:transition-colors ${
                    isSelected
                      ? "agile:bg-accent agile:font-medium agile:text-accent-foreground"
                      : "hover:agile:bg-accent/60 hover:agile:text-accent-foreground"
                  }`}
                >
                  <span className="agile:truncate">{opt.label}</span>
                  {isSelected && (
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className="agile:shrink-0"
                    >
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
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
}: DailyUpdateModalProps) {
  const t = useT();
  const toast = useToast();
  const updateTask = useUpdateTask();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const finalStatusSlugs = new Set(columns.filter((c) => c.isFinal).map((c) => c.slug));
  const mutations = useAgileMutations({
    workspaceId,
    projectId,
    allTasks,
    finalStatusSlugs,
    mirrorCustomFields,
    canUpdateProjects,
  });

  const resolvedDate = initialDate ?? todayLocal();
  const [date, setDate] = useState(resolvedDate);
  const [status, setStatus] = useState(task.status);
  const [planDays, setPlanDays] = useState(String(effortDoc?.planDays ?? 0));
  const [actualDays, setActualDays] = useState(
    String(effortDoc?.dailyLogs[resolvedDate]?.actualDays ?? 0),
  );
  const [note, setNote] = useState(effortDoc?.dailyLogs[resolvedDate]?.note ?? "");
  const [isBlocker, setIsBlocker] = useState(
    Boolean(effortDoc?.dailyLogs[resolvedDate]?.isBlocker),
  );
  const [trackedUpdatedAt, setTrackedUpdatedAt] = useState<string | null>(
    effortDoc?.updatedAt ?? null,
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const d = initialDate ?? todayLocal();
    setDate(d);
    setStatus(task.status);
    setPlanDays(String(effortDoc?.planDays ?? 0));
    setActualDays(String(effortDoc?.dailyLogs[d]?.actualDays ?? 0));
    setNote(effortDoc?.dailyLogs[d]?.note ?? "");
    setIsBlocker(Boolean(effortDoc?.dailyLogs[d]?.isBlocker));
    setTrackedUpdatedAt(effortDoc?.updatedAt ?? null);
    if (dialogRef.current && !dialogRef.current.open) {
      dialogRef.current.showModal?.();
    }
  }, [open, task.id, task.status, initialDate, effortDoc]);

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    const entry = effortDoc?.dailyLogs[nextDate];
    setActualDays(String(entry?.actualDays ?? 0));
    setNote(entry?.note ?? "");
    setIsBlocker(Boolean(entry?.isBlocker));
  };

  const validationError = useMemo(() => {
    if (!isValidCalendarDate(date)) {
      return { field: "date" as const, message: "Enter a valid YYYY-MM-DD calendar date." };
    }
    const parsedPlan = Number(planDays);
    if (!Number.isFinite(parsedPlan) || parsedPlan < 0 || parsedPlan > MAX_PLAN_DAYS) {
      return { field: "planDays" as const, message: `Plan (d) must be between 0 and ${MAX_PLAN_DAYS}.` };
    }
    const parsedActual = Number(actualDays);
    if (!Number.isFinite(parsedActual) || parsedActual < 0 || parsedActual > MAX_DAILY_ACTUAL_DAYS) {
      return {
        field: "actualDays" as const,
        message: `Actual (d) must be between 0 and ${MAX_DAILY_ACTUAL_DAYS}.`,
      };
    }
    return null;
  }, [date, planDays, actualDays]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUpdateTasks || saving || validationError) return;
    setSaving(true);
    try {
      const parsedPlan = Number(planDays);
      const parsedActual = Number(actualDays);

      const res = await mutations.putDaily.mutateAsync({
        taskId: task.id,
        date,
        actualDays: parsedActual,
        note,
        isBlocker,
        planDays: parsedPlan,
        expectedUpdatedAt: trackedUpdatedAt,
      });
      // Advance trackedUpdatedAt immediately so retrying a failed status update avoids 409 Conflict
      setTrackedUpdatedAt(res.record.updatedAt);

      if (status !== task.status) {
        await updateTask(task.id, { status });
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

  return (
    <div
      className="agile:fixed agile:inset-0 agile:z-50 agile:flex agile:items-center agile:justify-center agile:bg-black/50 agile:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <dialog
        ref={dialogRef}
        open={open}
        aria-modal="true"
        aria-label={t("daily.title")}
        onCancel={(e) => {
          e.preventDefault();
          onClose();
        }}
        className="agile:relative agile:m-0 agile:w-full agile:max-w-md agile:rounded-lg agile:border agile:border-border agile:bg-background agile:p-5 agile:text-foreground agile:shadow-lg"
      >
      <form onSubmit={handleSubmit} className="agile:space-y-3">
        <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
          <h3 className="agile:text-sm agile:font-semibold agile:text-balance">
            {t("daily.title")} · {task.title}
          </h3>
          <Button type="button" size="xs" variant="ghost" onClick={onClose}>
            {t("common.close")}
          </Button>
        </div>

        <div className="agile:grid agile:grid-cols-2 agile:gap-2">
          <div className="agile:space-y-1">
            <Label htmlFor="agile-daily-status">{t("daily.status")}</Label>
            <Select
              id="agile-daily-status"
              value={status}
              disabled={!canUpdateTasks || saving}
              options={columns.map((col) => ({ value: col.slug, label: col.name }))}
              onChange={setStatus}
            />
          </div>
          <div className="agile:space-y-1">
            <Label htmlFor="agile-daily-date">{t("daily.date")}</Label>
            <Input
              id="agile-daily-date"
              type="date"
              value={date}
              aria-invalid={validationError?.field === "date"}
              disabled={!canUpdateTasks || saving}
              onChange={(e) => handleDateChange(e.target.value)}
            />
          </div>
        </div>

        <div className="agile:grid agile:grid-cols-2 agile:gap-2">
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
              disabled={!canUpdateTasks || saving}
              onChange={(e) => setPlanDays(e.target.value)}
            />
          </div>
          <div className="agile:space-y-1">
            <Label htmlFor="agile-daily-actual">{t("common.actual")}</Label>
            <Input
              id="agile-daily-actual"
              type="number"
              min={0}
              max={3}
              step={0.25}
              value={actualDays}
              aria-invalid={validationError?.field === "actualDays"}
              disabled={!canUpdateTasks || saving}
              onChange={(e) => setActualDays(e.target.value)}
            />
            <div className="agile:flex agile:items-center agile:gap-1">
              {["0.5", "1", "1.5"].map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  size="xs"
                  aria-pressed={actualDays === preset}
                  variant={actualDays === preset ? "default" : "outline"}
                  disabled={!canUpdateTasks || saving}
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
            rows={3}
            value={note}
            disabled={!canUpdateTasks || saving}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="agile:flex agile:items-center agile:justify-between">
          <Label htmlFor="agile-daily-blocker">{t("daily.isBlocker")}</Label>
          <Switch
            id="agile-daily-blocker"
            checked={isBlocker}
            disabled={!canUpdateTasks || saving}
            onCheckedChange={setIsBlocker}
          />
        </div>

        {validationError && (
          <p role="alert" className="agile:text-xs agile:text-destructive">
            {validationError.message}
          </p>
        )}

        <div className="agile:flex agile:justify-end agile:gap-2 agile:pt-2">
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" size="sm" disabled={!canUpdateTasks || saving || Boolean(validationError)}>
            {t("daily.saveUpdate")}
          </Button>
        </div>
      </form>
      </dialog>
    </div>
  );
}
