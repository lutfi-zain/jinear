import { Button, Input, Label } from "@kaneo/plugin-sdk/ui";
import { useCurrentUser, useT, useToast } from "@kaneo/plugin-sdk/web";
import { useEffect, useState } from "react";
import {
  MAX_SHARED_VIEWS,
  savedViewConfigSchema,
  type SavedViewConfig,
  type SavedViewRecord,
} from "../../shared/schemas.js";
import { useAgileMutations } from "../hooks/use-agile-queries.js";
import { ModalDialog } from "./modal-dialog.js";

const PERSONAL_VIEWS_PREFIX = "agile:personal-pivot-views:v2:";

export function getPersonalViewsStorageKey(workspaceId: string): string {
  return `${PERSONAL_VIEWS_PREFIX}${workspaceId}`;
}

export function loadPersonalPivotViews(workspaceId: string): SavedViewRecord[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) return [];
    const raw = window.localStorage.getItem(getPersonalViewsStorageKey(workspaceId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedViewRecord =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        savedViewConfigSchema.safeParse(item.config).success,
    );
  } catch {
    return [];
  }
}

export function savePersonalPivotViews(
  workspaceId: string,
  views: SavedViewRecord[],
): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    window.localStorage.setItem(
      getPersonalViewsStorageKey(workspaceId),
      JSON.stringify(views.slice(0, MAX_SHARED_VIEWS)),
    );
    return true;
  } catch {
    return false;
  }
}

function generateLocalViewId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `local_${crypto.randomUUID()}`;
  }
  return `local_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export type SaveViewScope = "shared" | "personal";

export type SaveViewModalProps = {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  config: SavedViewConfig;
  editingView?: SavedViewRecord | null;
  editingScope?: SaveViewScope;
  canUpdateTasks: boolean;
  canManageSettings: boolean;
  onSaved: (view: SavedViewRecord, scope: SaveViewScope) => void;
  onDeleted?: (viewId: string, scope: SaveViewScope) => void;
};

export function SaveViewModal({
  open,
  onClose,
  workspaceId,
  config,
  editingView = null,
  editingScope,
  canUpdateTasks,
  canManageSettings,
  onSaved,
  onDeleted,
}: SaveViewModalProps) {
  const t = useT();
  const toast = useToast();
  const currentUser = useCurrentUser();
  const mutations = useAgileMutations({ workspaceId });

  const [name, setName] = useState(editingView?.name ?? "");
  const [scope, setScope] = useState<SaveViewScope>(
    editingScope ?? (canUpdateTasks ? "shared" : "personal"),
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(editingView?.name ?? "");
    setScope(editingScope ?? (canUpdateTasks ? "shared" : "personal"));
    setErrorMsg(null);
  }, [open, editingView, editingScope, canUpdateTasks]);

  const isEditingExisting = Boolean(editingView);
  const canEditShared =
    canUpdateTasks &&
    (!editingView ||
      editingScope !== "shared" ||
      editingView.ownerUserId === currentUser?.id ||
      canManageSettings);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 80) {
      setErrorMsg("View name must be between 1 and 80 characters.");
      return;
    }

    const parsedConfig = savedViewConfigSchema.safeParse(config);
    if (!parsedConfig.success) {
      setErrorMsg(parsedConfig.error.issues[0]?.message ?? "Invalid pivot configuration.");
      return;
    }

    setErrorMsg(null);
    setSaving(true);
    try {
      if (scope === "personal") {
        const existing = loadPersonalPivotViews(workspaceId);
        const now = new Date().toISOString();
        if (isEditingExisting && editingView && editingScope === "personal") {
          const updated: SavedViewRecord = {
            ...editingView,
            name: trimmed,
            config: parsedConfig.data,
            updatedAt: now,
          };
          const next = existing.map((v) => (v.id === updated.id ? updated : v));
          if (!savePersonalPivotViews(workspaceId, next)) {
            setErrorMsg("Browser storage is unavailable.");
            return;
          }
          toast.success(t("pivot.saveView"));
          onSaved(updated, "personal");
          onClose();
        } else {
          if (existing.length >= MAX_SHARED_VIEWS) {
            setErrorMsg(`Maximum ${MAX_SHARED_VIEWS} personal presets reached.`);
            return;
          }
          const created: SavedViewRecord = {
            id: generateLocalViewId(),
            workspaceId,
            name: trimmed,
            ownerUserId: currentUser?.id ?? "local",
            config: parsedConfig.data,
            createdAt: now,
            updatedAt: now,
          };
          if (!savePersonalPivotViews(workspaceId, [...existing, created])) {
            setErrorMsg("Browser storage is unavailable.");
            return;
          }
          toast.success(t("pivot.saveView"));
          onSaved(created, "personal");
          onClose();
        }
        return;
      }

      // Workspace (Shared) via server config:saved-views
      if (!canEditShared) {
        setErrorMsg("You do not have permission to edit this shared view.");
        return;
      }
      if (isEditingExisting && editingView && editingScope === "shared") {
        const res = await mutations.updateSavedView.mutateAsync({
          viewId: editingView.id,
          name: trimmed,
          config: parsedConfig.data,
          expectedUpdatedAt: editingView.updatedAt,
        });
        toast.success(t("pivot.saveView"));
        onSaved(res.view, "shared");
        onClose();
      } else {
        const res = await mutations.createSavedView.mutateAsync({
          name: trimmed,
          config: parsedConfig.data,
        });
        toast.success(t("pivot.saveView"));
        onSaved(res.view, "shared");
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save view.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingView || !editingScope) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      if (editingScope === "personal") {
        const existing = loadPersonalPivotViews(workspaceId);
        const next = existing.filter((v) => v.id !== editingView.id);
        savePersonalPivotViews(workspaceId, next);
        toast.success(t("common.delete"));
        onDeleted?.(editingView.id, "personal");
        onClose();
        return;
      }
      await mutations.deleteSavedView.mutateAsync(editingView.id);
      toast.success(t("common.delete"));
      onDeleted?.(editingView.id, "shared");
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete view.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t("pivot.saveView")}
      closeLabel={t("common.close")}
      size="md"
    >
      <form onSubmit={handleSubmit} className="agile:space-y-3">
          <div className="agile:space-y-1">
            <Label htmlFor="agile-view-name">View name</Label>
            <Input
              id="agile-view-name"
              type="text"
              autoFocus
              data-autofocus=""
              maxLength={80}
              value={name}
              placeholder="e.g. Q1 Label Capacity"
              disabled={saving}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          {!isEditingExisting && (
            <div className="agile:space-y-1.5">
              <span id="save-view-scope-label" className="agile:text-xs agile:font-medium">
                Storage Scope
              </span>
              <div
                role="group"
                aria-labelledby="save-view-scope-label"
                className="agile:grid agile:grid-cols-2 agile:gap-2"
              >
                <button
                  type="button"
                  disabled={!canUpdateTasks || saving}
                  aria-pressed={scope === "shared"}
                  onClick={() => setScope("shared")}
                  className={`agile:min-h-[44px] agile:cursor-pointer agile:rounded agile:border agile:px-2.5 agile:text-xs agile:disabled:cursor-not-allowed agile:disabled:opacity-40 ${
                    scope === "shared"
                      ? "agile:border-foreground/60 agile:bg-accent agile:font-medium"
                      : "agile:border-border/70 agile:hover:bg-muted/40"
                  }`}
                >
                  {t("pivot.sharedWorkspace")}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={scope === "personal"}
                  onClick={() => setScope("personal")}
                  className={`agile:min-h-[44px] agile:cursor-pointer agile:rounded agile:border agile:px-2.5 agile:text-xs ${
                    scope === "personal"
                      ? "agile:border-foreground/60 agile:bg-accent agile:font-medium"
                      : "agile:border-border/70 agile:hover:bg-muted/40"
                  }`}
                >
                  {t("pivot.personalLocal")}
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="agile:text-xs agile:text-destructive">
              {errorMsg}
            </p>
          )}

          <div className="agile:flex agile:items-center agile:justify-between agile:gap-2 agile:pt-1">
            <div>
              {isEditingExisting && (editingScope === "personal" || canEditShared) && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => void handleDelete()}
                >
                  {t("common.delete")}
                </Button>
              )}
            </div>
            <div className="agile:flex agile:items-center agile:gap-2">
              <Button type="button" size="sm" variant="outline" onClick={onClose}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" size="sm" disabled={saving || (scope === "shared" && !canEditShared)}>
                {t("common.save")}
              </Button>
            </div>
          </div>
        </form>
    </ModalDialog>
  );
}
