import { useMemo } from "react";
import type { WorkspaceMemberDTO } from "../hooks/use-agile-queries.js";
import { OptionPopover, type OptionPopoverItem } from "./option-popover.js";

function initials(name: string | null | undefined): string {
  if (!name?.trim()) return "?";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function AvatarBadge({ label, unassigned = false }: { label: string; unassigned?: boolean }) {
  return (
    <span
      className={`agile:inline-flex agile:h-4 agile:w-4 agile:shrink-0 agile:items-center agile:justify-center agile:rounded-full agile:font-mono agile:text-[8px] ${
        unassigned
          ? "agile:border agile:border-dashed agile:border-border agile:text-muted-foreground"
          : "agile:border agile:border-border agile:bg-muted/60 agile:text-foreground"
      }`}
    >
      {unassigned ? "?" : initials(label)}
    </span>
  );
}

export type AssigneePopoverProps = {
  assigneeId: string | null;
  assigneeName: string | null | undefined;
  members: readonly WorkspaceMemberDTO[];
  taskTitle: string;
  canAssign: boolean;
  onAssign: (nextAssigneeId: string | null) => void;
};

export function AssigneePopover({
  assigneeId,
  assigneeName,
  members,
  taskTitle,
  canAssign,
  onAssign,
}: AssigneePopoverProps) {
  const options = useMemo<OptionPopoverItem[]>(() => {
    const assignable = members.filter((m) => m.role !== "viewer");
    return [
      {
        value: "",
        label: "Unassigned",
        icon: <AvatarBadge label="?" unassigned />,
      },
      ...assignable.map((m) => ({
        value: m.id,
        label: m.name || m.email,
        icon: <AvatarBadge label={m.name || m.email} />,
      })),
    ];
  }, [members]);

  if (!canAssign) {
    return (
      <span
        data-col="assignee"
        title={assigneeName ?? "Unassigned"}
        className="agile:inline-flex agile:h-5 agile:w-6 agile:items-center agile:justify-center agile:rounded-full agile:border agile:border-border agile:bg-muted/40 agile:font-mono agile:text-[9px]"
      >
        {initials(assigneeName)}
      </span>
    );
  }

  return (
    <div data-col="assignee" className="agile:flex agile:w-6 agile:justify-center">
      <OptionPopover
        value={assigneeId ?? ""}
        options={options}
        searchable={true}
        searchPlaceholder="Assign to..."
        menuWidth={224}
        align="left"
        onChange={(next) => onAssign(next || null)}
        trigger={({ open, toggle }) => (
          <button
            type="button"
            aria-label={`Change assignee for ${taskTitle}`}
            aria-expanded={open}
            title={`${assigneeName ?? "Unassigned"} (click to reassign)`}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
            className={`agile:inline-flex agile:h-5 agile:w-5 agile:cursor-pointer agile:items-center agile:justify-center agile:rounded-full agile:border agile:font-mono agile:text-[9px] agile:transition-colors agile:focus-visible:outline-none agile:focus-visible:ring-1 agile:focus-visible:ring-ring ${
              assigneeId
                ? "agile:border-border agile:bg-muted/40 agile:text-foreground agile:hover:border-foreground/45 agile:hover:bg-accent"
                : "agile:border-dashed agile:border-border agile:text-muted-foreground agile:hover:border-foreground/45 agile:hover:text-foreground"
            } ${open ? "agile:ring-1 agile:ring-ring" : ""}`}
          >
            {initials(assigneeName)}
          </button>
        )}
      />
    </div>
  );
}
