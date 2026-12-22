# ERD v3 Redesign Proposal (`kaneo-plugin-agile`)

Dokumen ini merangkum **cacat struktural model data saat ini (V2)** yang berjalan di atas `plugin_storage` KV Kaneo, serta usulan **ERD v3** yang bersih dan langsung selaras dengan kebutuhan `draft 2026.xlsx` (Sheet 1: *Capacity Matrix Plan vs Actual* dan Sheet 2: *Weekly Plan vs Actual*).

---

## 1. Masalah pada Model Data Saat Ini (V2)

1. **`TaskEffortDocument` mencampur *master* dan *fact* + dual-schema**
   - Satu KV key (`task:project:<projectId>:task:<taskId>`) menyimpan `planDays` (estimate), legacy `dailyLogs[date]`, **dan** `worklogs[date][userId]`.
   - Setiap update catatan harian menulis ulang seluruh dokumen task dan membutuhkan dua timestamp concurrency (`planUpdatedAt` vs `updatedAt`) serta fungsi migrasi lazy `materializeDateInWorklogs`.
2. **Tidak ada index Worklog per `userId` atau `YYYY-MM`**
   - Query timesheet / capacity per orang atau per bulan harus memindai **seluruh dokumen task di semua project** (dibatasi `MAX_LIST_LIMIT = 1000` per project → rawan `truncated`).
3. **Key `TimeoffRecord` diprefix bulan `startDate`** (`timeoff:YYYY-MM_<id>`)
   - Query rentang tanggal harus memindai mundur sampai 12 bulan untuk menangkap cuti lintas bulan. `memberName` didenormalisasi sehingga stale saat user berganti nama.
4. **Hierarki Parent → Subtask memakai graph M:N (`relations`)**
   - Task bisa punya >1 parent dan cycle, sehingga [rollup.ts](../src/shared/rollup.ts) wajib menjalankan *cycle-breaker* setiap render dan berisiko double-count di roll-up.
5. **`config:saved-views` satu dokumen JSON 64 KB + mutex in-memory**
   - `withEntityLock` hanya aman untuk 1 proses Node. Pada deployment multi-instance, concurrent save dapat saling menimpa.

---

## 2. Usulan ERD v3 (Relasional / SQL Target)

```mermaid
erDiagram
  WORKSPACES ||--o{ PROJECTS : contains
  PROJECTS ||--o{ WORKSTREAMS : budgets
  PROJECTS ||--o{ TASKS : contains
  WORK_CATEGORIES ||--o{ TASKS : classifies
  TASKS ||--o{ TASKS : "parent_task_id (1:N tree)"
  TASKS ||--o| TASK_PLANS : estimates
  TASKS ||--o{ WORKLOGS : logs
  USERS ||--o{ WORKLOGS : logs
  USERS ||--o{ TIMEOFF_REQUESTS : requests
  WORKSPACES ||--o{ HOLIDAYS : defines
  WORKSPACES ||--o{ SAVED_VIEWS : stores

  TASK_PLANS {
    text task_id PK
    numeric plan_days
    text updated_by
    timestamptz updated_at
  }

  WORKLOGS {
    uuid id PK
    text workspace_id FK
    text project_id FK
    text task_id FK
    text user_id FK
    date work_date
    numeric actual_days
    text note
    boolean is_blocker
    timestamptz updated_at
  }

  WORK_CATEGORIES {
    text id PK
    text workspace_id FK
    text name
    int sort_order
  }

  WORKSTREAMS {
    uuid id PK
    text project_id FK
    text name
    numeric budget_md
    int fiscal_year
  }

  TIMEOFF_REQUESTS {
    uuid id PK
    text workspace_id FK
    text user_id FK
    date start_date
    date end_date
    text kind "full_day | half_day"
    text status "waiting_approval | approved | rejected"
    text note
    text decided_by
    timestamptz decided_at
  }

  SAVED_VIEWS {
    uuid id PK
    text workspace_id FK
    text owner_user_id FK
    text name
    jsonb config
    timestamptz updated_at
  }
```

### Keunggulan Utama
- **`task_plans` terpisah dari `worklogs`**: estimate tidak lagi ikut terkunci/tertulis ulang saat log harian diperbarui.
- **Query Sheet 1 (`Capacity Matrix`) menjadi 1 query agregasi**:
  `GROUP BY project_id, user_id, category_id` dengan `SUM(plan_days)` dan `SUM(actual_days)`.
- **Query Sheet 2 (`Weekly Plan vs Actual`) menjadi 1 query window**:
  `WHERE work_date BETWEEN :from AND :to` memakai composite index `(workspace_id, work_date, user_id)`.
- **Strict 1:N Tree (`parent_task_id`)**: menghilangkan cycle-breaker dan double-count pada roll-up Story.
- **Saved Views per baris (`SAVED_VIEWS`)**: atomic insert/update/delete tanpa bottleneck 64 KB single-doc atau mutex in-memory.

---

## 3. Jalur Migrasi Bertahap (Tanpa Breaking Change)

1. **Tahap 1 (Sudah diterapkan):** Konstanta `STANDARD_WORK_CATEGORIES` di [schemas.ts](../src/shared/schemas.ts) mengikuti 6 kategori `draft 2026.xlsx`:
   - `System Enhancement`
   - `Tech / Security Upgrade`
   - `Regulatory`
   - `Platform Integration`
   - `Operational Support`
   - `Product Development`
2. **Tahap 2 (Bila masih di KV `plugin_storage`):** Split key menjadi `plan:<taskId>`, `wl:<YYYY-MM>:<userId>:<taskId>`, dan `view:<viewId>` + hapus penulisan `dailyLogs` legacy.
3. **Tahap 3 (Kaneo Core SQL):** Migrasi tabel relasional `task_plans`, `worklogs`, `work_categories`, `workstreams`, `timeoff_requests`, `saved_views` dengan API read/write terpusat.
