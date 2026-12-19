import { Badge, Button, Input, Label, Textarea } from "@kaneo/plugin-sdk/ui";
import { useCurrentUser, usePlugin, usePreferences, useT, useToast } from "@kaneo/plugin-sdk/web";
import { useEffect, useMemo, useRef, useState } from "react";
import { computeDayEffectiveCapacity } from "../../shared/capacity.js";
import {
  addDaysUtc,
  eachDayUtc,
  isValidCalendarDate,
  isWithinUtcWindow,
  spanDaysInclusive,
  startOfWeekUtc,
  todayLocal,
} from "../../shared/dates.js";
import {
  MAX_TIMEOFF_SPAN_DAYS,
  sanitizeAgileSettings,
  type HolidayRecord,
  type TimeoffRecord,
} from "../../shared/schemas.js";
import { useAgileMutations, type WorkspaceMemberDTO } from "../hooks/use-agile-queries.js";
import { Select } from "./daily-update-modal.js";

export type TimeoffModalProps = {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  members: WorkspaceMemberDTO[];
  existingLeaves: TimeoffRecord[];
  holidays: HolidayRecord[];
  restrictLeaveApprovers: boolean;
  approverUserIds: string[];
  canManageSettings: boolean;
  canUpdateTasks: boolean;
  existingRecord?: TimeoffRecord | null;
  defaultUserId?: string;
  defaultDate?: string;
};

export function TimeoffModal({
  open,
  onClose,
  workspaceId,
  members,
  existingLeaves,
  holidays,
  restrictLeaveApprovers,
  approverUserIds,
  canManageSettings,
  canUpdateTasks,
  existingRecord,
  defaultUserId,
  defaultDate,
}: TimeoffModalProps) {
  const t = useT();
  const toast = useToast();
  const plugin = usePlugin();
  const prefs = usePreferences();
  const currentUser = useCurrentUser();
  const settings = sanitizeAgileSettings(plugin.settings);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const mutations = useAgileMutations({ workspaceId });

  const nonViewerMembers = members.filter((m) => m.role !== "viewer");
  const initialDate = defaultDate ?? todayLocal();
  const initialMember =
    defaultUserId ??
    (currentUser && nonViewerMembers.some((m) => m.id === currentUser.id)
      ? currentUser.id
      : nonViewerMembers[0]?.id ?? "");

  const [userId, setUserId] = useState(initialMember);
  const [kind, setKind] = useState<"full_day" | "half_day">("full_day");
  const [startDate, setStartDate] = useState(initialDate);
  const [endDate, setEndDate] = useState(initialDate);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (existingRecord) {
      setUserId(existingRecord.userId);
      setKind(existingRecord.kind);
      setStartDate(existingRecord.startDate);
      setEndDate(existingRecord.endDate);
      setNote(existingRecord.note);
    } else {
      const d = defaultDate ?? todayLocal();
      setUserId(initialMember);
      setKind("full_day");
      setStartDate(d);
      setEndDate(d);
      setNote("");
    }
    if (dialogRef.current && !dialogRef.current.open) {
      dialogRef.current.showModal?.();
    }
  }, [open, existingRecord, defaultDate, initialMember]);

  const isAuthorizedApprover =
    !restrictLeaveApprovers ||
    canManageSettings ||
    (currentUser !== null && approverUserIds.includes(currentUser.id));

  // Before -> After weekly effective capacity diff
  const createValidationError = useMemo(() => {
    if (existingRecord) return null;
    if (!userId) return "Select a team member.";
    if (!isValidCalendarDate(startDate) || !isValidCalendarDate(endDate || startDate)) {
      return "Enter valid YYYY-MM-DD start and end dates.";
    }
    const resolvedEnd = endDate || startDate;
    if (resolvedEnd < startDate) {
      return "End date must be on or after start date.";
    }
    if (spanDaysInclusive(startDate, resolvedEnd) > MAX_TIMEOFF_SPAN_DAYS) {
      return `Time-off span cannot exceed ${MAX_TIMEOFF_SPAN_DAYS} days.`;
    }
    if (!isWithinUtcWindow(startDate, -365, 365)) {
      return "Start date must be within ±365 days of today.";
    }
    return null;
  }, [existingRecord, userId, startDate, endDate]);

  const weeklyDiff = useMemo(() => {
    const anchor = existingRecord ? existingRecord.startDate : startDate;
    if (!anchor || !isValidCalendarDate(anchor)) return { before: 0, after: 0 };
    const weekStart = startOfWeekUtc(anchor, prefs.weekStartsOn);
    const weekDays = eachDayUtc(weekStart, addDaysUtc(weekStart, 6));
    const targetUser = existingRecord ? existingRecord.userId : userId;

    const sumFor = (list: TimeoffRecord[]) =>
      weekDays.reduce(
        (sum, date) =>
          sum +
          computeDayEffectiveCapacity({
            date,
            workingDays: settings.workingDays,
            dailyCapacityDays: settings.dailyCapacityDays,
            assigneeId: targetUser || null,
            leaves: list,
            holidays,
          }),
        0,
      );

    const before = sumFor(existingLeaves);
    const simulated: TimeoffRecord = existingRecord
      ? { ...existingRecord, status: "approved" }
      : {
          id: "preview",
          kind,
          status: "approved",
          userId,
          memberName: "",
          startDate,
          endDate: endDate || startDate,
          note,
          createdBy: currentUser?.id ?? "",
          createdAt: "",
          decidedBy: null,
          decidedAt: null,
        };
    const after = sumFor([
      ...existingLeaves.filter((l) => l.id !== existingRecord?.id),
      simulated,
    ]);
    return { before, after };
  }, [
    existingRecord,
    startDate,
    endDate,
    kind,
    userId,
    note,
    prefs.weekStartsOn,
    settings.workingDays,
    settings.dailyCapacityDays,
    existingLeaves,
    holidays,
    currentUser?.id,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleCreate = async (initialStatus: "waiting_approval" | "approved") => {
    if (!canUpdateTasks || saving || !userId || createValidationError) return;
    const member = members.find((m) => m.id === userId);
    setSaving(true);
    try {
      await mutations.createTimeoff.mutateAsync({
        kind,
        userId,
        memberName: member?.name ?? userId,
        startDate,
        endDate: endDate || startDate,
        note,
        initialStatus,
      });
      toast.success(
        initialStatus === "approved" ? t("timeoff.saveApprove") : t("timeoff.submitRequest"),
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save time-off");
    } finally {
      setSaving(false);
    }
  };

  const handleDecision = async (decision: "approved" | "rejected") => {
    if (!existingRecord || !canUpdateTasks || saving) return;
    setSaving(true);
    try {
      await mutations.decideTimeoff.mutateAsync({ leaveId: existingRecord.id, decision });
      toast.success(decision === "approved" ? t("timeoff.approved") : t("timeoff.rejected"));
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update leave decision");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!existingRecord || !canUpdateTasks || saving) return;
    setSaving(true);
    try {
      await mutations.deleteTimeoff.mutateAsync(existingRecord.id);
      toast.success(t("common.delete"));
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete leave");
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
        aria-label={existingRecord ? t("timeoff.detailTitle") : t("timeoff.recordTitle")}
        onCancel={(e) => {
          e.preventDefault();
          onClose();
        }}
        className="agile:relative agile:m-0 agile:w-full agile:max-w-md agile:rounded-lg agile:border agile:border-border agile:bg-background agile:p-5 agile:text-foreground agile:shadow-lg"
      >
      <div className="agile:space-y-3">
        <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
          <h3 className="agile:text-sm agile:font-semibold agile:text-balance">
            {existingRecord ? t("timeoff.detailTitle") : t("timeoff.recordTitle")}
          </h3>
          <Button type="button" size="xs" variant="ghost" onClick={onClose}>
            {t("common.close")}
          </Button>
        </div>

        <p className="agile:text-xs agile:text-muted-foreground">
          {restrictLeaveApprovers ? t("timeoff.restrictedHint") : t("timeoff.openTrustHint")}
        </p>

        {existingRecord ? (
          <div className="agile:space-y-2 agile:rounded-md agile:border agile:border-border agile:p-3 agile:text-xs">
            <div className="agile:flex agile:items-center agile:justify-between">
              <strong>{existingRecord.memberName}</strong>
              <Badge variant="outline">
                {existingRecord.status === "waiting_approval"
                  ? t("timeoff.waitingApproval")
                  : existingRecord.status === "approved"
                    ? t("timeoff.approved")
                    : t("timeoff.rejected")}
              </Badge>
            </div>
            <div className="agile:font-mono agile:tabular-nums">
              {existingRecord.startDate} → {existingRecord.endDate} (
              {existingRecord.kind === "full_day" ? t("timeoff.fullDay") : t("timeoff.halfDay")})
            </div>
            {existingRecord.note && (
              <p className="agile:text-muted-foreground">{existingRecord.note}</p>
            )}
          </div>
        ) : (
          <div className="agile:space-y-2.5">
            <div className="agile:space-y-1">
              <Label htmlFor="agile-to-member">{t("timeoff.member")}</Label>
              <Select
                id="agile-to-member"
                value={userId}
                disabled={!canUpdateTasks || saving}
                aria-invalid={createValidationError === "Select a team member."}
                options={nonViewerMembers.map((m) => ({ value: m.id, label: m.name }))}
                onChange={setUserId}
              />
            </div>

            <div className="agile:flex agile:gap-2">
              <Button
                type="button"
                size="sm"
                aria-pressed={kind === "full_day"}
                variant={kind === "full_day" ? "default" : "outline"}
                disabled={!canUpdateTasks || saving}
                onClick={() => setKind("full_day")}
              >
                {t("timeoff.fullDay")}
              </Button>
              <Button
                type="button"
                size="sm"
                aria-pressed={kind === "half_day"}
                variant={kind === "half_day" ? "default" : "outline"}
                disabled={!canUpdateTasks || saving}
                onClick={() => setKind("half_day")}
              >
                {t("timeoff.halfDay")}
              </Button>
            </div>

            <div className="agile:grid agile:grid-cols-2 agile:gap-2">
              <div className="agile:space-y-1">
                <Label htmlFor="agile-to-start">Start</Label>
                <Input
                  id="agile-to-start"
                  type="date"
                  value={startDate}
                  disabled={!canUpdateTasks || saving}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="agile:space-y-1">
                <Label htmlFor="agile-to-end">End</Label>
                <Input
                  id="agile-to-end"
                  type="date"
                  value={endDate}
                  disabled={!canUpdateTasks || saving}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>

            <div className="agile:space-y-1">
              <Label htmlFor="agile-to-note">Note</Label>
              <Textarea
                id="agile-to-note"
                maxLength={1000}
                rows={2}
                value={note}
                disabled={!canUpdateTasks || saving}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="agile:rounded agile:bg-muted/30 agile:px-3 agile:py-1.5 agile:font-mono agile:text-xs agile:tabular-nums">
          Weekly capacity: {weeklyDiff.before.toFixed(1)}d → {weeklyDiff.after.toFixed(1)}d
        </div>

        {createValidationError && (
          <p role="alert" className="agile:text-xs agile:text-destructive">
            {createValidationError}
          </p>
        )}

        <div className="agile:flex agile:flex-wrap agile:justify-end agile:gap-2 agile:pt-1">
          {existingRecord ? (
            <>
              {canUpdateTasks && (
                <Button type="button" size="sm" variant="outline" disabled={saving} onClick={handleDelete}>
                  {t("common.delete")}
                </Button>
              )}
              {existingRecord.status === "waiting_approval" &&
                canUpdateTasks &&
                isAuthorizedApprover && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={() => void handleDecision("rejected")}
                    >
                      {t("timeoff.reject")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={saving}
                      onClick={() => void handleDecision("approved")}
                    >
                      {t("timeoff.approve")}
                    </Button>
                  </>
                )}
            </>
          ) : (
            <>
              <Button type="button" size="sm" variant="outline" onClick={onClose}>
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canUpdateTasks || saving || Boolean(createValidationError)}
                onClick={() => void handleCreate("waiting_approval")}
              >
                {t("timeoff.submitRequest")}
              </Button>
              {isAuthorizedApprover && (
                <Button
                  type="button"
                  size="sm"
                  disabled={!canUpdateTasks || saving || Boolean(createValidationError)}
                  onClick={() => void handleCreate("approved")}
                >
                  {t("timeoff.saveApprove")}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
      </dialog>
    </div>
  );
}
