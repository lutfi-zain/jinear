#!/usr/bin/env node

const BASE_URL = process.env.KANEO_URL ?? "http://127.0.0.1:5173";
const PASSWORD = process.env.SEED_PASSWORD ?? "KaneoAgileLocal123!";

const USERS = [
  { name: "Rama S.", email: "rama@kaneo-lab.local", role: "owner" },
  { name: "Bima M.", email: "bima@kaneo-lab.local", role: "admin" },
  { name: "Annisa S.", email: "annisa@kaneo-lab.local", role: "member" },
  { name: "Dimas K.", email: "dimas@kaneo-lab.local", role: "member" },
  { name: "Viewer QA", email: "viewer@kaneo-lab.local", role: "viewer" },
];

class CookieClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  _storeCookies(headers) {
    const setCookies = headers.getSetCookie?.() ?? [];
    for (const raw of setCookies) {
      const [pair] = raw.split(";");
      if (!pair) continue;
      const idx = pair.indexOf("=");
      if (idx > 0) {
        this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
      }
    }
  }

  async req(method, path, body) {
    const headers = {
      "Content-Type": "application/json",
      Origin: this.baseUrl,
    };
    if (this.cookies.size > 0) {
      headers.Cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    }
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this._storeCookies(res.headers);
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    if (!res.ok) {
      const err = new Error(`${method} ${path} -> ${res.status}: ${text}`);
      err.status = res.status;
      throw err;
    }
    return json;
  }
}

async function ensureUser(client, user) {
  try {
    await client.req("POST", "/api/auth/sign-up/email", {
      name: user.name,
      email: user.email,
      password: PASSWORD,
    });
  } catch (err) {
    if (err.status !== 400 && err.status !== 409 && err.status !== 422) throw err;
  }
  const signed = await client.req("POST", "/api/auth/sign-in/email", {
    email: user.email,
    password: PASSWORD,
  });
  return signed.user;
}

function todayIsoDate(offsetDays = 0) {
  const dt = new Date(Date.now() + offsetDays * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

async function main() {
  const adminClient = new CookieClient(BASE_URL);
  const seededUsers = [];

  for (const u of USERS) {
    const c = new CookieClient(BASE_URL);
    const created = await ensureUser(c, u);
    seededUsers.push({ ...u, id: created.id });
  }

  await ensureUser(adminClient, USERS[0]);

  // Create or reuse Kaneo Lab workspace via Better Auth organization API
  const workspaces = await adminClient.req("GET", "/api/auth/organization/list");
  let workspace = workspaces.find((w) => w.name === "Kaneo Lab");
  if (!workspace) {
    workspace = await adminClient.req("POST", "/api/auth/organization/create", {
      name: "Kaneo Lab",
      slug: "kaneo-lab",
    });
  }
  await adminClient.req("POST", "/api/auth/organization/set-active", {
    organizationId: workspace.id,
  });

  // Invite and accept remaining members if missing
  const members = await adminClient.req("GET", `/api/workspace/${workspace.id}/members`);
  const existingIds = new Set(members.map((m) => m.id));
  for (const u of seededUsers.slice(1)) {
    if (!existingIds.has(u.id)) {
      const invite = await adminClient.req("POST", "/api/auth/organization/invite-member", {
        email: u.email,
        role: u.role,
        organizationId: workspace.id,
      });
      if (invite?.id) {
        const memberClient = new CookieClient(BASE_URL);
        await ensureUser(memberClient, u);
        await memberClient.req("POST", "/api/auth/organization/accept-invitation", {
          invitationId: invite.id,
        });
      }
    }
  }

  // Enable agile plugin
  await adminClient.req("PUT", `/api/plugins/kaneo-plugin-agile/workspace/${workspace.id}`, {
    enabled: true,
    settings: {
      workingDays: ["mon", "tue", "wed", "thu", "fri"],
      dailyCapacityDays: 1,
      mirrorCustomFields: false,
    },
  });

  // Create or reuse MED project
  const projects = await adminClient.req(
    "GET",
    `/api/project?workspaceId=${workspace.id}&includeArchived=false`,
  );
  let project = projects.find((p) => p.slug === "MED");
  if (!project) {
    project = await adminClient.req("POST", "/api/project", {
      workspaceId: workspace.id,
      name: "MED Agile Rollout",
      slug: "MED",
      icon: "LayoutGrid",
    });
  }

  const existingTasksRes = await adminClient.req(
    "GET",
    `/api/task/tasks/${project.id}?page=1&relatedPage=1&limit=100`,
  );
  const existingCount =
    (existingTasksRes.data?.columns ?? []).reduce((s, c) => s + (c.tasks?.length ?? 0), 0) +
    (existingTasksRes.data?.plannedTasks?.length ?? 0);

  if (existingCount === 0) {
    const storyIds = [];
    for (let s = 1; s <= 4; s++) {
      const story = await adminClient.req("POST", `/api/task/${project.id}`, {
        title: `Story ${s}: Core Agile Capability ${s}`,
        description: "",
        status: "in-progress",
        priority: "high",
      });
      storyIds.push(story.id);
    }

    const assignees = seededUsers.filter((u) => u.role !== "viewer");
    const today = todayIsoDate(0);

    for (let i = 1; i <= 51; i++) {
      const storyId = storyIds[(i - 1) % 4];
      const assignee = i <= 45 ? assignees[(i - 1) % assignees.length] : null;
      const scheduled = i <= 36;
      const startOffset = ((i - 1) % 7) - 2;
      const spanDays = 1 + ((i - 1) % 3);
      const taskStart = todayIsoDate(startOffset);
      const taskDue = todayIsoDate(startOffset + spanDays);
      const task = await adminClient.req("POST", `/api/task/${project.id}`, {
        title: `MED Sub-task ${i}`,
        description: "",
        status: i % 5 === 0 ? "done" : i % 2 === 0 ? "in-progress" : "to-do",
        priority: "medium",
        userId: assignee?.id ?? undefined,
        startDate: scheduled ? `${taskStart}T00:00:00.000Z` : undefined,
        dueDate: scheduled ? `${taskDue}T00:00:00.000Z` : undefined,
      });

      await adminClient.req("POST", "/api/task-relation", {
        sourceTaskId: storyId,
        targetTaskId: task.id,
        relationType: "subtask",
      });

      await adminClient.req("PUT", `/api/plugins/kaneo-plugin-agile/projects/${project.id}/tasks/${task.id}/daily/${today}`, {
        planDays: 2,
        actualDays: i % 5 === 0 ? 2 : 0.5,
        note: i === 2 ? "Waiting external API sandbox" : "Progressing normally",
        isBlocker: i === 2,
      });
    }
  }

  // Idempotently ensure leaves and holiday exist for all UI views
  const timeoffRes = await adminClient.req(
    "GET",
    `/api/plugins/kaneo-plugin-agile/workspaces/${workspace.id}/timeoff?from=${todayIsoDate(-7)}&to=${todayIsoDate(14)}`,
  );
  const existingEntries = timeoffRes.entries ?? [];
  const existingHolidays = timeoffRes.holidays ?? [];

  if (!existingEntries.some((e) => e.status === "waiting_approval")) {
    await adminClient.req("POST", `/api/plugins/kaneo-plugin-agile/workspaces/${workspace.id}/timeoff`, {
      kind: "full_day",
      userId: seededUsers[2].id,
      memberName: seededUsers[2].name,
      startDate: todayIsoDate(1),
      endDate: todayIsoDate(1),
      note: "Family leave",
      initialStatus: "waiting_approval",
    });
  }

  if (!existingEntries.some((e) => e.status === "approved")) {
    await adminClient.req("POST", `/api/plugins/kaneo-plugin-agile/workspaces/${workspace.id}/timeoff`, {
      kind: "half_day",
      userId: seededUsers[3].id,
      memberName: seededUsers[3].name,
      startDate: todayIsoDate(0),
      endDate: todayIsoDate(0),
      note: "Dentist appointment",
      initialStatus: "approved",
    });
  }

  if (existingHolidays.length === 0) {
    await adminClient.req("POST", `/api/plugins/kaneo-plugin-agile/workspaces/${workspace.id}/holidays`, {
      startDate: todayIsoDate(4),
      note: "Workspace Demo Day",
    });
  }

  console.log("Seeded Kaneo Lab / MED cleanly:", {
    workspaceId: workspace.id,
    projectId: project.id,
    url: `${BASE_URL}/dashboard/workspace/${workspace.id}/project/${project.id}/board`,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
