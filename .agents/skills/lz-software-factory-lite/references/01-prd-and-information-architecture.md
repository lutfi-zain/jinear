# Pillar 01: PRD, Domain Model & Information Architecture

Complete this pillar first on pure greenfield ideas, or update missing sections when entering non-linearly with an existing brief. Goal: define **what** the product solves, **who** acts inside it, **what is deliberately out of scope**, and **how entities and screens organize content** before writing UI or schema code.

## 1. Frontier Clarification Interview

Work in rounds rather than dumping 20 unrelated questions or guessing silently:
- Map open decisions into a dependency tree. Ask only questions whose prerequisites are already known.
- Recommend a pragmatic default option for each question so the user can approve quickly or override directly.
- Discover workspace and filesystem facts yourself; reserve interview rounds strictly for product scope, business rules, compliance, and user priorities.

## 2. Two-Layer Contract: PRD + Information Architecture

### Layer A: Product Requirements (`docs/PRD.md`)
1. **Primary Goal & Core Outcome:** State the core user pain solved and a single concrete verification outcome (what must work end-to-end on demo day).
2. **Actors, Personas & Access Matrix:** List every human role and external/system actor alongside their working environment (desktop operator, mobile field user, unauthenticated client via capability link) and exact permissions.
3. **Feature Scope & Hard MVP Cut Line:** Present an explicit `In-Scope (MVP)` vs `Out-of-Scope (Deferred Phase 2)` table. Every deferred feature prevents scope creep during AI code generation.
4. **Business Rules & Worst-Case Edge Cases:** Document calculation precision (integer minor currency units or exact decimal numeric types, tax rounding rules), sequence lock behavior, duplicate handling, empty-state triggers (`0` items), and overload cases (`100+` line items, extra-long names).
5. **Non-Functional Floor:** Mobile viewport width (`390px`), target latency, security posture, and testable acceptance criteria.

### Layer B: Information Architecture & Domain Model (`docs/IA.md`, `GLOSSARY.md`)
Separate three distinct structures that teams routinely confuse:

1. **Entities, Attributes & Cardinality (Conceptual Data Dictionary):**
   - Entity list with required vs nullable attributes, canonical data types, formatting rules, and invariants (for example E.164 phone format, allowed state transitions).
   - Explicit relationships (`1:1`, `1:N`, `M:N`) and deletion behavior (`RESTRICT` vs `CASCADE`).
2. **Taxonomy & State Rules:**
   - Persistent states stored in the database (`DRAFT`, `UNPAID`, `PARTIAL_PAID`, `PAID`, `VOID`).
   - Computed or derived badges calculated at query/render time (`OVERDUE` when `due_date < current_date AND remaining > 0`).
3. **Underlying Sitemap & Content Mapping vs Visible Navigation:**
   - **Sitemap / Route Tree:** Every URL route, whether it requires auth, and exactly which entity attributes appear on that route.
   - **Visible Navigation:** Primary sidebar/top nav links (capped to real MVP routes), filter tabs, search triggers, and at most one dominant primary CTA per view.
   - **Touchpoints & Channels:** Desktop browser, `390px` mobile web, public read-only link, external deep link (such as prefilled messaging links), and downloadable documents (A4 PDF).

## 3. Canonical Domain Vocabulary (`GLOSSARY.md`)

Establish a single domain language as terms solidify so code, SQL columns, UI labels, and tests never drift into synonyms (`customer` vs `client` vs `account`):
- Challenge overloaded words immediately when drafting the PRD (`"Do you mean the workspace Owner or an invited Staff member?"`).
- Keep `GLOSSARY.md` free of framework or SQL implementation details; define only canonical domain nouns, states, and invariants.

## Completion Criteria

- [ ] `docs/PRD.md`, `docs/IA.md`, and `GLOSSARY.md` each include a `Research log` line linking `.factory/research/01.md` with domain/regulatory sources, check date, specialist/MCP used, and any `Gap:` note.
- [ ] `docs/PRD.md` locks core goal, personas/role matrix, explicit `In-Scope (MVP)` vs `Out-of-Scope` table, worst-case edge bounds (`0`, `1`, `100+`), and acceptance scenarios.
- [ ] `docs/IA.md` separates Entities/Cardinality, Persistent vs Derived State Taxonomy, Sitemap/Routes, Visible Navigation, and Content-to-Screen attribute mapping.
- [ ] `GLOSSARY.md` defines core domain terms and state invariants without synonyms or SQL/framework implementation jargon.
