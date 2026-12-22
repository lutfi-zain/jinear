import {
  Badge,
  Button,
  Input,
  Label,
  Separator,
  Skeleton,
  Switch,
} from "@kaneo/plugin-sdk/ui";
import { useT, useToast, type SettingsPanelProps } from "@kaneo/plugin-sdk/web";
import { useEffect, useState } from "react";
import { addDaysUtc, todayUtc } from "../../shared/dates.js";
import {
  useAgileMutations,
  useMcpStatus,
  useTimeoffData,
  useWorkspaceApprovers,
  useWorkspaceCapabilities,
  useWorkspaceMembers,
} from "../hooks/use-agile-queries.js";
import { DatePicker } from "./date-picker.js";
import { TimeoffModal } from "./timeoff-modal.js";

export function AgileSettingsPanel({ workspaceId }: SettingsPanelProps) {
  const t = useT();
  const toast = useToast();
  const refToday = todayUtc();
  const from = addDaysUtc(refToday, -30);
  const to = addDaysUtc(refToday, 365);

  const membersQuery = useWorkspaceMembers(workspaceId);
  const capsQuery = useWorkspaceCapabilities(workspaceId);
  const approversQuery = useWorkspaceApprovers(workspaceId);
  const timeoffQuery = useTimeoffData(workspaceId, from, to);
  const mcpStatusQuery = useMcpStatus(workspaceId);

  const mutations = useAgileMutations({ workspaceId });

  const [restrict, setRestrict] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [holidayStart, setHolidayStart] = useState(refToday);
  const [holidayEnd, setHolidayEnd] = useState(refToday);
  const [holidayNote, setHolidayNote] = useState("");
  const [timeoffOpen, setTimeoffOpen] = useState(false);

  useEffect(() => {
    if (approversQuery.data) {
      setRestrict(approversQuery.data.restrictLeaveApprovers);
      setSelectedIds(approversQuery.data.approverUserIds);
    }
  }, [approversQuery.data]);

  const canManageSettings = Boolean(capsQuery.data?.manageSettings);
  const canUpdateTasks = Boolean(capsQuery.data?.updateTasks);
  const members = membersQuery.data ?? [];
  const nonViewerMembers = members.filter((m) => m.role !== "viewer");
  const nonViewerIds = new Set(nonViewerMembers.map((m) => m.id));
  const selectedNonViewerCount = selectedIds.filter((id) => nonViewerIds.has(id)).length;

  const isLoading =
    membersQuery.isLoading || capsQuery.isLoading || approversQuery.isLoading || timeoffQuery.isLoading;

  if (isLoading) {
    return (
      <div className="agile:space-y-3 agile:pt-3">
        <Skeleton className="agile:h-8 agile:w-full" />
        <Skeleton className="agile:h-20 agile:w-full" />
      </div>
    );
  }

  const toggleMember = (userId: string) => {
    if (!canManageSettings) return;
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const handleSaveApprovers = async () => {
    try {
      await mutations.updateApprovers.mutateAsync({
        restrictLeaveApprovers: restrict,
        approverUserIds: selectedIds,
      });
      toast.success(t("common.save"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save approvers");
    }
  };

  const handleAddHoliday = async () => {
    if (!holidayStart) return;
    try {
      await mutations.createHoliday.mutateAsync({
        startDate: holidayStart,
        endDate: holidayEnd || holidayStart,
        note: holidayNote,
      });
      setHolidayNote("");
      toast.success(t("settings.addHoliday"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add holiday");
    }
  };

  const handleDeleteHoliday = async (holidayId: string) => {
    try {
      await mutations.deleteHoliday.mutateAsync(holidayId);
      toast.success(t("common.delete"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete holiday");
    }
  };

  const holidays = timeoffQuery.data?.holidays ?? [];
  const mcpSupported = Boolean(mcpStatusQuery.data?.hostSupported);
  const mcpTools = mcpStatusQuery.data?.registeredTools ?? [];
  const mcpContractVersion = mcpStatusQuery.data?.contractVersion ?? 1;
  const mcpNamespace = mcpStatusQuery.data?.namespace ?? "agile";

  return (
    <div className="agile:mt-4 agile:max-w-[704px] agile:space-y-4 agile:text-sm">
      <Separator />

      {/* Approver Governance */}
      <div className="agile:space-y-3">
        <div className="agile:flex agile:items-center agile:justify-between agile:gap-3">
          <div>
            <Label htmlFor="agile-restrict-approvers">{t("settings.restrictApprovers")}</Label>
            <p className="agile:text-xs agile:text-muted-foreground">
              {restrict ? t("timeoff.restrictedHint") : t("timeoff.openTrustHint")}
            </p>
          </div>
          <Switch
            id="agile-restrict-approvers"
            checked={restrict}
            disabled={!canManageSettings || mutations.updateApprovers.isPending}
            onCheckedChange={(checked) => setRestrict(checked)}
          />
        </div>

        {restrict && (
          <div className="agile:space-y-2 agile:rounded-md agile:border agile:border-border agile:p-3">
            {selectedNonViewerCount === 0 && (
              <p
                role="alert"
                className="agile:rounded agile:border agile:border-border agile:bg-muted/40 agile:px-2.5 agile:py-1.5 agile:text-xs"
              >
                {t("settings.zeroApproverWarning")}
              </p>
            )}
            <div className="agile:flex agile:flex-wrap agile:gap-2">
              {nonViewerMembers.map((m) => {
                const active = selectedIds.includes(m.id);
                return (
                  <Button
                    key={m.id}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    disabled={!canManageSettings}
                    onClick={() => toggleMember(m.id)}
                  >
                    {m.name}
                  </Button>
                );
              })}
            </div>
          </div>
        )}

        <div className="agile:flex agile:items-center agile:gap-2">
          <Button
            type="button"
            size="sm"
            disabled={!canManageSettings || mutations.updateApprovers.isPending}
            onClick={handleSaveApprovers}
          >
            {t("common.save")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!canUpdateTasks}
            onClick={() => setTimeoffOpen((v) => !v)}
          >
            {t("timeoff.add")}
          </Button>
        </div>
        {timeoffOpen && (
          <TimeoffModal
            open={timeoffOpen}
            onClose={() => setTimeoffOpen(false)}
            workspaceId={workspaceId}
            members={members}
            existingLeaves={timeoffQuery.data?.entries ?? []}
            holidays={holidays}
            restrictLeaveApprovers={restrict}
            approverUserIds={selectedIds}
            canManageSettings={canManageSettings}
            canUpdateTasks={canUpdateTasks}
          />
        )}
      </div>

      <Separator />

      {/* Workspace Holidays */}
      <div className="agile:space-y-3">
        <div className="agile:flex agile:items-center agile:justify-between">
          <Label>{t("settings.holidays")}</Label>
          <Badge variant="outline">{holidays.length}</Badge>
        </div>

        <div className="agile:grid agile:grid-cols-1 agile:gap-2 agile:sm:grid-cols-4">
          <DatePicker
            ariaLabel="Holiday start"
            value={holidayStart}
            size="sm"
            clearable={false}
            disabled={!canManageSettings}
            onChange={setHolidayStart}
          />
          <DatePicker
            ariaLabel="Holiday end"
            value={holidayEnd}
            size="sm"
            clearable={false}
            disabled={!canManageSettings}
            onChange={setHolidayEnd}
          />
          <Input
            type="text"
            placeholder="Holiday note"
            value={holidayNote}
            disabled={!canManageSettings}
            onChange={(e) => setHolidayNote(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            disabled={!canManageSettings || mutations.createHoliday.isPending}
            onClick={handleAddHoliday}
          >
            {t("settings.addHoliday")}
          </Button>
        </div>

        <div className="agile:space-y-1.5">
          {holidays.map((h) => (
            <div
              key={h.id}
              className="agile:flex agile:items-center agile:justify-between agile:rounded-md agile:border agile:border-border agile:px-3 agile:py-1.5"
            >
              <span className="agile:font-mono agile:text-xs">
                {h.startDate}
                {h.endDate !== h.startDate ? ` → ${h.endDate}` : ""} {h.note ? `· ${h.note}` : ""}
              </span>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={!canManageSettings || mutations.deleteHoliday.isPending}
                onClick={() => handleDeleteHoliday(h.id)}
              >
                {t("common.delete")}
              </Button>
            </div>
          ))}
        </div>
      </div>

      <Separator />

      {/* Plugin MCP Tools Status Card */}
      <div
        className="agile:space-y-2.5 agile:rounded-md agile:border agile:border-border agile:bg-muted/15 agile:p-3"
        data-testid="settings-mcp-card"
      >
        <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2">
          <div className="agile:flex agile:items-center agile:gap-2">
            <Label>{t("settings.mcpTitle")}</Label>
            <span className="agile:font-mono agile:text-[11px] agile:text-muted-foreground">
              v{mcpContractVersion} · {mcpNamespace}
            </span>
          </div>
          <Badge variant={mcpSupported ? "default" : "outline"}>
            {mcpSupported ? t("settings.mcpActive") : t("settings.mcpInactive")}
          </Badge>
        </div>

        {mcpSupported ? (
          <div className="agile:flex agile:flex-wrap agile:gap-1.5">
            {mcpTools.map((tool) => (
              <Badge key={tool} variant="secondary" size="sm">
                <span className="agile:font-mono">{tool}</span>
              </Badge>
            ))}
          </div>
        ) : (
          <p className="agile:text-xs agile:text-muted-foreground">
            {t("settings.mcpUpgradeHint")}
          </p>
        )}
      </div>
    </div>
  );
}
