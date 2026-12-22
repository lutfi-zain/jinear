import type { PluginStorage } from "@kaneo/plugin-sdk/server";
import { describe, expect, it } from "vitest";
import {
  createDashboardLayout,
  createSavedQuery,
  createVisualization,
  deleteSavedQuery,
  listDashboardLayouts,
  listSavedQueries,
  listVisualizations,
  updateSavedQuery,
} from "../src/server/storage";
import { BUILT_IN_STARTER_VIEWS } from "../src/shared/pivot";

function createMemoryStorage(): PluginStorage & { raw: Map<string, { value: unknown; updatedAt: string }> } {
  const raw = new Map<string, { value: unknown; updatedAt: string }>();
  return {
    raw,
    async get<T>(key: string) {
      return raw.get(key)?.value as T | undefined;
    },
    async set(key: string, value: unknown) {
      raw.set(key, { value, updatedAt: new Date().toISOString() });
    },
    async delete(key: string) {
      raw.delete(key);
    },
    async list<T>(options?: { prefix?: string; limit?: number }) {
      const prefix = options?.prefix ?? "";
      const limit = options?.limit ?? 1000;
      return [...raw.keys()]
        .filter((k) => k.startsWith(prefix))
        .sort()
        .slice(0, limit)
        .map((key) => ({
          key,
          value: raw.get(key)!.value as T,
          updatedAt: raw.get(key)!.updatedAt,
        }));
    },
  };
}

describe("Dashboard Studio per-key storage & sharing ACL", () => {
  it("enforces personal, selected-users, and workspace visibility plus owner/admin write ACL", async () => {
    const storage = createMemoryStorage();
    const cfg = BUILT_IN_STARTER_VIEWS[0]!.config;

    // Personal query by u-rama
    const qPersonal = await createSavedQuery(storage, "ws-1", "u-rama", true, {
      name: "Rama Personal",
      description: "",
      visibility: "personal",
      sharedUserIds: [],
      config: cfg,
    });

    // Shared with u-bima only
    const qUsers = await createSavedQuery(storage, "ws-1", "u-rama", true, {
      name: "Rama + Bima",
      description: "",
      visibility: "users",
      sharedUserIds: ["u-bima"],
      config: cfg,
    });

    // Workspace-wide query
    const qWorkspace = await createSavedQuery(storage, "ws-1", "u-rama", true, {
      name: "Team Query",
      description: "",
      visibility: "workspace",
      sharedUserIds: [],
      config: cfg,
    });

    // Per-key isolation (3 separate KV keys)
    expect([...storage.raw.keys()].every((k) => k.startsWith("query:"))).toBe(true);
    expect(storage.raw.size).toBe(3);

    // u-rama sees all 3
    expect((await listSavedQueries(storage, "u-rama", false)).queries.map((q) => q.id).sort()).toEqual(
      [qPersonal.id, qUsers.id, qWorkspace.id].sort(),
    );

    // u-bima sees users + workspace (NOT personal)
    expect((await listSavedQueries(storage, "u-bima", false)).queries.map((q) => q.name)).toEqual([
      "Rama + Bima",
      "Team Query",
    ]);

    // u-charlie sees workspace only
    expect((await listSavedQueries(storage, "u-charlie", false)).queries.map((q) => q.name)).toEqual([
      "Team Query",
    ]);

    // Admin sees all 3
    expect((await listSavedQueries(storage, "u-admin", true)).queries).toHaveLength(3);

    // Viewer cannot create workspace-shared query
    await expect(
      createSavedQuery(storage, "ws-1", "u-viewer", false, {
        name: "Illegal Share",
        description: "",
        visibility: "workspace",
        sharedUserIds: [],
        config: cfg,
      }),
    ).rejects.toThrow(/task update permission/i);

    // Non-owner non-admin cannot edit or delete
    await expect(
      updateSavedQuery(storage, "ws-1", qUsers.id, "u-bima", false, true, {
        name: "Hijacked",
        description: "",
        visibility: "users",
        sharedUserIds: ["u-bima"],
        config: cfg,
      }),
    ).rejects.toThrow(/Only the owner or a Workspace Admin/i);

    await expect(deleteSavedQuery(storage, "ws-1", qPersonal.id, "u-bima", false)).rejects.toThrow(
      /Only the owner or a Workspace Admin/i,
    );

    // Visualization & Dashboard Layout ACL
    const viz = await createVisualization(storage, "ws-1", "u-rama", true, {
      name: "Donut Card",
      description: "",
      queryId: qUsers.id,
      vizType: "donut",
      options: { showLegend: true, showValues: true, limit: 12 },
      visibility: "users",
      sharedUserIds: ["u-bima"],
    });
    expect((await listVisualizations(storage, "u-bima", false)).visualizations).toHaveLength(1);
    expect((await listVisualizations(storage, "u-charlie", false)).visualizations).toHaveLength(0);

    await createDashboardLayout(storage, "ws-1", "u-rama", true, {
      name: "Executive Layout",
      description: "",
      visibility: "users",
      sharedUserIds: ["u-bima"],
      rows: [
        {
          id: "row-1",
          title: "Top",
          columns: [{ id: "col-1", span: 12, items: [{ kind: "viz", vizId: viz.id }] }],
        },
      ],
    });
    expect((await listDashboardLayouts(storage, "u-bima", false)).dashboards).toHaveLength(1);
    expect((await listDashboardLayouts(storage, "u-charlie", false)).dashboards).toHaveLength(0);
  });
});
