# Screen coverage and the infinite canvas

## Inventory first

Freeze the expected list from the brief and the current product before looking at finished frames. If scope changes, record why. Otherwise an omitted page can disappear from both the board and the count.

1. Enumerate every task for each role, including direct entry, onboarding, daily use, search, detail, create/edit, destructive actions, notifications, administration, help, settings, access failures and sign-out **where the product actually has them**. Include steps triggered outside the app. Account for each route, conditional tab, modal, wizard step, sheet, print view and non-URL outcome. Reconcile the list against navigation, role permissions and links in both directions.
2. For each page choose distinct states by consequence. Consider first use, populated, empty after filtering, loading, stale, validation, partial failure, offline, conflict, permission denied, success, cancellation and undo. Include a visible way out of each recoverable failure. Identify the triggering event or precondition for exceptional entry. Keep transient local variation in a component specimen unless it changes the decision. Do not multiply meaningless variants; explain exclusions.
3. Assign a stable `page.state` key, splitting roles or alternatives when content or permissions differ. Frame identity adds the viewport. For responsive web use the documented desktop and mobile sizes, otherwise start at 1280x800 and 390x844, then probe around actual breakpoints and at 320 CSS px. Use the correct platform set for native, kiosk or print. Do not reuse a scaled desktop screenshot as mobile evidence.
4. Each scene needs a purpose, realistic data, one clear next action or a deliberate terminal outcome, and the route or surface that owns it. Map every nonterminal control to its effect or scene. Describe preconditions, resulting data and side effects. Test what Back, reload, repeated submit, slow response, role change and retry do to that data. Use the viewer's session bindings for local drafts. If the question depends on durable storage, shared accounts or business logic, build an isolated app and link it from the handoff.

## Arrange and reconcile

- Put `system.gallery` first. Render a component gallery with the same CSS or library as the product, including type, color roles, layout, controls and their actual state variants. It is a reference, never a product entry. Keep the review legend and decision outside customer screens. Start playback at `entries[0]`.
- Lay out the main path in reading order. Pair each scene with its narrow and alternate viewports; group by journey. Put exceptions next to the action that triggers them. In the local builder order pages and states accordingly; it wraps groups automatically. For native boards add labeled connectors and named start points. For local scenes controls are the flow links. Include an edge table in the brief for conditional or external transitions.
- Compare sets, not just counts: `expected = agreed role/page/state keys × applicable views`; `missing = expected minus actual`; `extra = actual minus expected`. For integrations reject duplicate frame IDs and verify ownership, bounds, readable labels, real layers and working destinations. Separate structural coverage, actual rendered inspection and observed task success. Never mark a page verified merely because it was generated.

## Offline board contract, version 1

Use the bundled files as worked examples. Create original product content in `WORK`. From an earlier board, first reconcile scope with the product owner, then add the version, gallery, components, exceptions and transitions. Do not generate scope from the frames just to pass validation.

1. Freeze `scope.json` separately: an array of `{id,role,route,states}` for **product pages only**. Treat the route as a template or meaningful surface identifier. A new role with different permissions needs its own ID. On scope changes record evidence and authorization in the brief before revising this file. Compare with the original sources again: no validator can detect jobs omitted from both lists.
2. In `board.json` set `version: 1`, `title`, `lang`, `views`, `pages`, `entries` and `flows`. See `board.schema.json` for the input contract and its `$defs.scope` for the separate inventory. Use lowercase ASCII identifiers starting with a letter, then letters, digits or hyphens. `views` maps names to integer `[width,height]` pairs. Include a phone width of 320 to 440 and desktop of at least 1024 unless a missing platform has a written `viewportException`. Every declared scene renders in every view.
3. Each page has a unique `id`, display `name`, `role`, `route`, `states` and a list of `components`. The first page is `system` with only `gallery`. For **each product page** include `empty`, `loading` and `error` states, or provide a specific reason per omitted state in that page's `exceptions` object. Example: `"exceptions":{"empty":"This receipt is only created after a confirmed order."}` when both loading and error are modeled. Do not exempt the entire app, or leave obsolete exceptions. Add any other relevant states from discovery.
4. Write one `<page>.<state>.html` body fragment per scene and one shared `style.css`. Use real headings, labeled fields, inline data images and responsive CSS. Use only trusted, reviewed content. The sandbox blocks page scripts and the document policy blocks network assets and form actions. Do not embed secrets or run unreviewed HTML.
5. List `entries` in priority order, including independent system events such as offline failure. Never make every scene an entry to hide missing links. Define one `{from,to,label}` per distinct directed pair in `flows`, with scene IDs and an action label. The corresponding source fragment must contain `data-go="page.state"` on a button or form. Every declared destination must exist, every actual transition must be declared, and every product scene must be reachable. Document further business conditions in the brief. A link in markup is not proof a disabled control can be activated.
6. Auto placement pairs viewport siblings and wraps groups. The minimum `gap` is 48 px, default 90, maximum 400. To position individual frames supply `positions` overrides such as `{"swap.review/phone":[8000,105]}`. Use integer coordinates, x at least 0 and y at least 100. Leave 90 px above frames for captions in addition to vertical gutters. Fix collisions or tight spacing rather than reducing the review scale.

## Play, submit and recover

For navigation use `<button data-go="roster.ready">Back</button>`. For a local form use:

```html
<form data-go="request.pending" autocomplete="off">
  <label>Reason<input name="reason" data-store required maxlength="120"></label>
  <button type="submit">Request approval</button>
  <button type="button" data-clear data-go="roster.ready">Cancel</button>
</form>
```

Use a plain submit button. `data-go` on the button would navigate before native validation. A valid form submission stores opted-in named text inputs, textareas and single selects in memory for this run. Read a value with `<span data-bind="reason">Example reason</span>`; the viewer inserts literal text. A later opted-in field with the same name also restores it. Use distinct names for unrelated values. Add `data-clear` to a withdrawing or cancelling transition. Restart, closing Play or starting another frame clears session data. Never use real credentials or personal information. Directly opening the receipt shows its fixture, not a previous participant's reason.

## Compare and verify

- Optional `experiments`: declare `axes` with unique `id`, `label` and distinct `options`. Supply 2 to 5 named `variants`, each with one `values` entry per axis. Choose behaviorally different alternatives. Use CSS such as `[data-axis-layout="stack"] section {flex-direction:column}`. Bind each numeric `parameters` item (`id`, `label`, `min`, `max`, `step`, `value`, `unit`) to `var(--tune-space,24px)` for an ID of `space`. Use `[]` for no sliders. Fit defaults and maxima to the step grid. Avoid inert options: verify that every axis and parameter visibly changes its target.
- In the Mix Matrix compare the same task, viewport and fixture. Record `axis | options | base | chosen | trade-off | keep or reject`. Use the variant picker to select a base. In **Mix & tune** change one axis at a time, then adjust sliders. Save the resulting mix independently of the presets. Test the combination at both sizes. A style switch cannot test a different access rule; use separate role scenes for behavioral differences.
- Run `python3 "$SKILL_DIR/scripts/board.py" "$WORK/board.json" --out "$WORK/preview.html" --handoff "$WORK/handoff.json"` and open the HTML in an isolated browser. Drag or scroll to pan, center with the index, inspect at 1:1, and press Play. Flow map shows labeled directed connectors; selecting either end starts that scene at the current viewport. Check actual state transfer by playing through the source control.
- Run **Audit DOM** for each candidate under review. It renders each frame at its own dimensions and checks labels, keyboard indicators, heading structure, missing alt, duplicate IDs, overflow, approximate text contrast and phone sizing. Open flagged frames and save the report. Manually check complex backgrounds, keyboard interaction, focus recovery, zoom, reduced motion, assistive technology, and touch on real devices. Do not equate a clean structural or DOM check with a passed usability study.
