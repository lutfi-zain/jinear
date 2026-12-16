# Developer handoff and export

## Produce a reproducible snapshot

Run the same compiler once for the viewer and the layout contract, from any directory:

```sh
python3 "$SKILL_DIR/scripts/board.py" "$WORK/board.json" \
  --out "$WORK/preview.html" --handoff "$WORK/handoff.json"
```

Open the standalone preview offline. Confirm the selected start, each alternate entry, error recovery and return path. Choose the intended viewport before following a Flow map link. If exploring variants, save the winning configuration with **Save mix**. Use **Audit DOM** on that configuration, save the completed report, and record any remaining manual checks. Never include real user data or confidential research in the export.

| Deliverable | Contract |
|---|---|
| `brief.md` or existing product spec | Decision, evidence, outstanding hypotheses, scope changes, scenario and acceptance checks. |
| Source | Frozen `scope.json`, editable `board.json`, shared `style.css` and every declared fragment. Include the builder version or revision for reproducibility. |
| `preview.html` | Standalone playback with fixture data. Deliver as a private artifact, not production code. |
| `handoff.json` | Machine-readable page, role, route, component, exception, entry, flow and calculated frame metadata. No scene HTML, stylesheet or participant input. It describes the intended design, not verification results or remote publication. |
| `design-mix.json` | Selected axis options and numeric parameter values as strings. Match IDs to `experiments.axes` and `parameters` for semantics and units. To make it the default, put that named combination first and update numeric defaults, rebuild and rerun checks. Avoid duplicating presets. |
| `dom-audit.json` | Findings per scene and viewport with the tested design settings. Check that the design matches the chosen mix. No findings is not a WCAG pass. |
| Native receipt when requested | Provider, file and revision, role and route, scene/view key, target node ID, actual position and size, screenshot reference, verified links and blockers. No credentials. |

## Explain how to implement the decision

1. For each frame join `key` to its page ID (before the dot) and `view` to its viewport. `x` and `y` are board coordinates in CSS pixels, not component offsets. Exclude `system.gallery` from product route counts. Use the shared gallery and the actual component library to resolve each component's source path, props, slots, tokens and states. Mark new components as proposals.
2. For each edge provide: role and entry condition, action and validation, destination or recovery, required data, who owns edits, and which side effects are simulated. A button in a prototype does not implement a permission check. Capture focus placement, keyboard equivalent, cancellation, reduced motion, failure messaging and repeat-submit behavior. Attach the behavior to a testable acceptance criterion.
3. Reconcile the frozen inventory with the actual delivery. List missing and extra keys, exceptions with rationale, changed deep links and the rollback plan for brownfield routes. For an export with print views, verify paper size, margins, clipping and page breaks independently of screen widths. Export each requested PNG, PDF or native design at the agreed scale; reopen it. Do not claim that a raster image is editable.
4. Separate planned, generated, visually inspected and task-tested counts. Record the environment and viewport, open issues, evidence and next owner. Name any native target that is not synced. Never mark production readiness solely from the prototype.

Example acceptance criterion: given a reviewer-approved fixture, submitting a blank reason keeps focus in the review form. A valid reason appears as literal text on the pending receipt. The original shift is still assigned. Withdrawing clears that draft; the next attempt starts blank.
