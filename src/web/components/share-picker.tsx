import { Badge } from "@kaneo/plugin-sdk/ui";
import { useId } from "react";
import type { ShareVisibility } from "../../shared/schemas.js";
import type { WorkspaceMemberDTO } from "../hooks/use-agile-queries.js";

export type SharePickerProps = {
  visibility: ShareVisibility;
  sharedUserIds: string[];
  members: WorkspaceMemberDTO[];
  canShareWorkspace: boolean;
  onChange: (next: { visibility: ShareVisibility; sharedUserIds: string[] }) => void;
};

export function ShareVisibilityBadge({
  visibility,
  sharedUserIds,
}: {
  visibility: ShareVisibility;
  sharedUserIds?: string[];
}) {
  if (visibility === "workspace") {
    return (
      <Badge variant="outline" size="sm">
        Workspace
      </Badge>
    );
  }
  if (visibility === "users") {
    const count = sharedUserIds?.length ?? 0;
    return (
      <Badge variant="outline" size="sm">
        Shared ({count})
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" size="sm">
      Personal
    </Badge>
  );
}

export function SharePicker({
  visibility,
  sharedUserIds,
  members,
  canShareWorkspace,
  onChange,
}: SharePickerProps) {
  const groupLabelId = useId();
  const toggleUser = (userId: string) => {
    const exists = sharedUserIds.includes(userId);
    onChange({
      visibility: "users",
      sharedUserIds: exists
        ? sharedUserIds.filter((id) => id !== userId)
        : [...sharedUserIds, userId],
    });
  };

  return (
    <div className="agile:space-y-2 agile:text-xs">
      <span id={groupLabelId} className="agile:text-xs agile:font-medium">
        Sharing Scope
      </span>
      <div
        role="group"
        aria-labelledby={groupLabelId}
        className="agile:grid agile:grid-cols-3 agile:gap-1.5"
      >
        {(
          [
            { key: "personal", label: "Personal", desc: "Only me" },
            { key: "users", label: "Selected Users", desc: "Pick members" },
            { key: "workspace", label: "Workspace", desc: "Everyone" },
          ] as const
        ).map((opt) => {
          const disabled = opt.key !== "personal" && !canShareWorkspace;
          const active = visibility === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() =>
                onChange({
                  visibility: opt.key,
                  sharedUserIds: opt.key === "users" ? sharedUserIds : [],
                })
              }
              className={`agile:flex agile:cursor-pointer agile:flex-col agile:items-start agile:gap-0.5 agile:rounded-md agile:border agile:px-3 agile:py-2 agile:text-left agile:transition-colors agile:disabled:cursor-not-allowed agile:disabled:opacity-40 ${
                active
                  ? "agile:border-foreground/40 agile:bg-accent"
                  : "agile:border-border/70 agile:hover:bg-muted/40"
              }`}
            >
              <span className="agile:font-medium">{opt.label}</span>
              <span className="agile:text-[10px] agile:text-muted-foreground">{opt.desc}</span>
            </button>
          );
        })}
      </div>

      {visibility === "users" && (
        <div className="agile:max-h-36 agile:space-y-1 agile:overflow-y-auto agile:rounded agile:border agile:border-border/70 agile:bg-muted/15 agile:p-2">
          {members.length === 0 ? (
            <p className="agile:text-muted-foreground">No workspace members found.</p>
          ) : (
            members.map((m) => {
              const checked = sharedUserIds.includes(m.id);
              return (
                <label
                  key={m.id}
                  className="agile:flex agile:cursor-pointer agile:items-center agile:justify-between agile:gap-2 agile:rounded agile:px-1.5 agile:py-1 agile:hover:bg-muted/40"
                >
                  <div className="agile:flex agile:items-center agile:gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleUser(m.id)}
                    />
                    <span>{m.name}</span>
                  </div>
                  <span className="agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                    {m.role}
                  </span>
                </label>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
