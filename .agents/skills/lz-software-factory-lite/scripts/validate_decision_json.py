#!/usr/bin/env python3
"""
Validator and static HTML assembler for lz-software-factory-lite Decision Selector JSON files.

No HTTP server is started or required. When --out is passed alongside valid JSON,
the validated payload is embedded into the reusable HTML shell so agents or users
can open the resulting index.html directly via file:// without CORS errors.

Usage:
    python3 validate_decision_json.py [path/to/decision-data.json] [--json]
    python3 validate_decision_json.py .factory/decisions/stack.decision-data.json --out .factory/decisions/index.html
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

SUPPORTED_SCHEMA_VERSIONS = {"1.0.0"}
VALID_SELECTION_MODES = {"single", "multiple"}
VALID_TOOLTIP_TONES = {"positive", "negative", "neutral"}
VALID_LAYOUT_COLS = {"auto", "2", "3", 2, 3}
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]*$")

# Matches every rendered user-facing key in DEFAULT_UI inside assets/decision-board-fui.html
REQUIRED_UI_KEYS = (
    "navAria",
    "btnDetail",
    "btnSelectSingle",
    "btnSelectedSingle",
    "btnToggleOn",
    "btnToggleOff",
    "btnPrevStep",
    "btnNextStep",
    "btnCopy",
    "btnCopied",
    "btnCopyFallback",
    "recFlag",
    "libRecFlag",
    "statusSelected",
    "statusReady",
    "statusActiveSingle",
    "selectionSingleBadge",
    "selectionMultipleBadge",
    "summaryKicker",
    "noneSelected",
    "notePlaceholder",
    "noteAria",
    "previewOpen",
    "previewClose",
    "copyReady",
    "copyBlocked",
    "toastCopied",
    "heuristicButton",
    "heuristicAria",
    "heuristicKicker",
    "modalKicker",
    "modalWhat",
    "modalFit",
    "modalBestPractices",
    "modalDocs",
    "modalClose",
    "modalCloseAria",
    "modalConfirmSingle",
    "modalConfirmMultiAdd",
    "modalConfirmMultiKeep",
    "selectedCountWord",
    "noNotesWord",
    "emptyStepPrompt",
    "promptIntro",
    "promptNotesLabel",
    "promptOutro",
    "loadTitle",
    "loadSubtitle",
    "loadButton",
    "loadErrorPrefix",
    "emptyGroupMessage",
)


def is_non_empty_str(val: Any) -> bool:
    return isinstance(val, str) and len(val.strip()) > 0


def validate_url(url: Any) -> bool:
    if not is_non_empty_str(url):
        return False
    stripped = url.strip()
    if stripped != url or any(ch.isspace() for ch in stripped):
        return False
    parsed = urlparse(stripped)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return False
    if parsed.username or parsed.password or "@" in parsed.netloc:
        return False
    return True


def find_decoded_dashes(node: Any, path: str = "root") -> list[str]:
    """Catch literal and Unicode-escaped em/en dashes across all decoded strings."""
    hits: list[str] = []
    if isinstance(node, str):
        em = node.count("\u2014")
        en = node.count("\u2013")
        if em or en:
            hits.append(f"{path}: contains forbidden em_dash={em}, en_dash={en}")
    elif isinstance(node, list):
        for idx, item in enumerate(node):
            hits.extend(find_decoded_dashes(item, f"{path}[{idx}]"))
    elif isinstance(node, dict):
        for key, val in node.items():
            hits.extend(find_decoded_dashes(key, f"{path}.<key:{key}>"))
            hits.extend(find_decoded_dashes(val, f"{path}.{key}"))
    return hits


def validate_item(
    item: Any,
    loc: str,
    errors: list[str],
    seen_ids: set[str],
    counters: dict[str, int],
) -> None:
    if not isinstance(item, dict):
        errors.append(f"{loc}: item must be a JSON object")
        return

    counters["items"] += 1

    item_id = item.get("id")
    if not is_non_empty_str(item_id) or not SLUG_RE.match(item_id):
        errors.append(f"{loc}.id: must match ^[a-z0-9][a-z0-9_-]*$ (got {item_id!r})")
    elif item_id in seen_ids:
        errors.append(f"{loc}.id: duplicate item id {item_id!r} inside the same list")
    else:
        seen_ids.add(item_id)

    for key in ("index", "title", "subtitle", "description", "fitRationale"):
        if not is_non_empty_str(item.get(key)):
            errors.append(f"{loc}.{key}: required non-empty string")

    for bool_key in ("recommended", "defaultSelected"):
        if not isinstance(item.get(bool_key), bool):
            errors.append(f"{loc}.{bool_key}: must be boolean")

    tags = item.get("tags")
    if not isinstance(tags, list) or len(tags) > 5:
        errors.append(f"{loc}.tags: must be an array of 0..5 non-empty strings")
    else:
        for t_idx, tag in enumerate(tags):
            if not is_non_empty_str(tag):
                errors.append(f"{loc}.tags[{t_idx}]: must be non-empty string")

    meters = item.get("meters")
    if not isinstance(meters, list) or len(meters) > 4:
        errors.append(f"{loc}.meters: must be an array of 0..4 meter objects")
    else:
        for m_idx, meter in enumerate(meters):
            m_loc = f"{loc}.meters[{m_idx}]"
            if not isinstance(meter, dict):
                errors.append(f"{m_loc}: must be object")
                continue
            if not is_non_empty_str(meter.get("label")):
                errors.append(f"{m_loc}.label: required non-empty string")
            m_max = meter.get("max")
            m_val = meter.get("value")
            if not isinstance(m_max, int) or isinstance(m_max, bool) or not (1 <= m_max <= 5):
                errors.append(f"{m_loc}.max: integer 1..5 required (got {m_max!r})")
            elif not isinstance(m_val, int) or isinstance(m_val, bool) or not (0 <= m_val <= m_max):
                errors.append(f"{m_loc}.value: integer 0..{m_max} required (got {m_val!r})")

    tooltip = item.get("tooltip")
    if not isinstance(tooltip, dict):
        errors.append(f"{loc}.tooltip: required object")
    else:
        if not is_non_empty_str(tooltip.get("title")):
            errors.append(f"{loc}.tooltip.title: required non-empty string")
        sections = tooltip.get("sections")
        if not isinstance(sections, list) or not (1 <= len(sections) <= 4):
            errors.append(f"{loc}.tooltip.sections: must contain 1..4 sections")
        else:
            for s_idx, sec in enumerate(sections):
                s_loc = f"{loc}.tooltip.sections[{s_idx}]"
                if not isinstance(sec, dict):
                    errors.append(f"{s_loc}: must be object")
                    continue
                counters["tooltip_sections"] += 1
                if not is_non_empty_str(sec.get("heading")):
                    errors.append(f"{s_loc}.heading: required non-empty string")
                if sec.get("tone") not in VALID_TOOLTIP_TONES:
                    errors.append(f"{s_loc}.tone: must be one of {sorted(VALID_TOOLTIP_TONES)}")
                if "marker" in sec and sec["marker"] is not None:
                    mk = sec["marker"]
                    if not is_non_empty_str(mk) or len(mk.strip()) > 4:
                        errors.append(f"{s_loc}.marker: optional non-empty string up to 4 chars")
                points = sec.get("points")
                if not isinstance(points, list) or not points:
                    errors.append(f"{s_loc}.points: required non-empty array of strings")
                else:
                    for p_idx, pt in enumerate(points):
                        if not is_non_empty_str(pt):
                            errors.append(f"{s_loc}.points[{p_idx}]: required non-empty string")

    bps = item.get("bestPractices")
    if not isinstance(bps, list) or not bps:
        errors.append(f"{loc}.bestPractices: required non-empty array of strings")
    else:
        for b_idx, bp in enumerate(bps):
            if not is_non_empty_str(bp):
                errors.append(f"{loc}.bestPractices[{b_idx}]: required non-empty string")

    docs = item.get("docs")
    if not isinstance(docs, list) or not docs:
        errors.append(f"{loc}.docs: required non-empty array of doc objects")
    else:
        for d_idx, doc in enumerate(docs):
            d_loc = f"{loc}.docs[{d_idx}]"
            if not isinstance(doc, dict):
                errors.append(f"{d_loc}: must be object")
                continue
            counters["doc_links"] += 1
            if not is_non_empty_str(doc.get("label")):
                errors.append(f"{d_loc}.label: required non-empty string")
            if not validate_url(doc.get("url")):
                errors.append(
                    f"{d_loc}.url: must be valid http/https URL without credentials/whitespace (got {doc.get('url')!r})"
                )


def validate_document(path: Path) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []
    counters = {"steps": 0, "items": 0, "tooltip_sections": 0, "doc_links": 0}

    try:
        raw = path.read_text(encoding="utf-8")
    except OSError as exc:
        return {"ok": False, "errors": [f"cannot read file {path}: {exc}"], "warnings": [], "stats": counters}

    em_count = raw.count("\u2014")
    en_count = raw.count("\u2013")
    if em_count or en_count:
        errors.append(f"typography rule failed: found raw em_dash={em_count}, en_dash={en_count} (must be 0)")

    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        return {
            "ok": False,
            "errors": [f"invalid JSON at line {exc.lineno} col {exc.colno}: {exc.msg}"],
            "warnings": [],
            "stats": counters,
        }

    errors.extend(find_decoded_dashes(data))

    if not isinstance(data, dict):
        return {"ok": False, "errors": ["root must be a JSON object"], "warnings": [], "stats": counters}

    if data.get("schemaVersion") not in SUPPORTED_SCHEMA_VERSIONS:
        errors.append(f"schemaVersion: must be one of {sorted(SUPPORTED_SCHEMA_VERSIONS)}")

    lang = data.get("lang")
    if not is_non_empty_str(lang) or len(lang.strip()) < 2:
        errors.append("lang: required BCP-47 language code of length >= 2 (e.g. 'en', 'id')")

    meta = data.get("meta")
    if not isinstance(meta, dict):
        errors.append("meta: required object")
    else:
        for k in ("brandBadge", "pillarCode", "pillarName", "project"):
            if not is_non_empty_str(meta.get(k)):
                errors.append(f"meta.{k}: required non-empty string")
        if "pageTitle" in meta and meta["pageTitle"] is not None and not is_non_empty_str(meta["pageTitle"]):
            errors.append("meta.pageTitle: must be a non-empty string when provided")

    ui = data.get("ui")
    if not isinstance(ui, dict):
        errors.append("ui: required object containing interface strings in target language")
    else:
        for k in REQUIRED_UI_KEYS:
            if not is_non_empty_str(ui.get(k)):
                errors.append(f"ui.{k}: required non-empty string")
        if "pageTitle" in ui and ui["pageTitle"] is not None and not is_non_empty_str(ui["pageTitle"]):
            errors.append("ui.pageTitle: must be a non-empty string when provided")

    output = data.get("output")
    if not isinstance(output, dict) or not is_non_empty_str(output.get("nextStepInstruction")):
        errors.append("output.nextStepInstruction: required non-empty string")

    steps = data.get("steps")
    if not isinstance(steps, list) or not (1 <= len(steps) <= 7):
        errors.append("steps: required array of 1..7 step objects")
        return {"ok": False, "errors": errors, "warnings": warnings, "stats": counters}

    seen_step_ids: set[str] = set()
    step_parent_meta: dict[str, tuple[list[str], str]] = {}

    for s_idx, step in enumerate(steps):
        s_loc = f"steps[{s_idx}]"
        if not isinstance(step, dict):
            errors.append(f"{s_loc}: must be a JSON object")
            continue
        counters["steps"] += 1

        step_id = step.get("id")
        if not is_non_empty_str(step_id) or not SLUG_RE.match(step_id):
            errors.append(f"{s_loc}.id: must match ^[a-z0-9][a-z0-9_-]*$")
        elif step_id in seen_step_ids:
            errors.append(f"{s_loc}.id: duplicate step id {step_id!r}")
        else:
            seen_step_ids.add(step_id)

        for k in ("tabLabel", "title", "subtitle"):
            if not is_non_empty_str(step.get(k)):
                errors.append(f"{s_loc}.{k}: required non-empty string")

        mode = step.get("selectionMode")
        if mode not in VALID_SELECTION_MODES:
            errors.append(f"{s_loc}.selectionMode: must be 'single' or 'multiple'")

        min_sel = step.get("minSelect")
        max_sel = step.get("maxSelect")
        valid_min = isinstance(min_sel, int) and not isinstance(min_sel, bool) and min_sel >= 0
        if not valid_min:
            errors.append(f"{s_loc}.minSelect: integer >= 0 required")
            min_sel = 0

        if mode == "single":
            if isinstance(max_sel, bool) or max_sel != 1:
                errors.append(f"{s_loc}.maxSelect: must be 1 when selectionMode is 'single'")
            if valid_min and min_sel > 1:
                errors.append(f"{s_loc}.minSelect: cannot exceed 1 when selectionMode is 'single'")
        elif max_sel is not None:
            if not isinstance(max_sel, int) or isinstance(max_sel, bool) or max_sel < 1:
                errors.append(f"{s_loc}.maxSelect: null or integer >= 1 required")
            elif valid_min and min_sel > max_sel:
                errors.append(f"{s_loc}: minSelect ({min_sel}) cannot exceed maxSelect ({max_sel})")

        if "autoAdvanceOnSingleSelect" in step and not isinstance(step["autoAdvanceOnSingleSelect"], bool):
            errors.append(f"{s_loc}.autoAdvanceOnSingleSelect: must be boolean if provided")

        if "layoutCols" in step and step["layoutCols"] is not None:
            lc = step["layoutCols"]
            if isinstance(lc, bool) or lc not in VALID_LAYOUT_COLS:
                errors.append(f"{s_loc}.layoutCols: must be one of ['auto', '2', '3', 2, 3]")

        has_items = "items" in step and step["items"] is not None
        has_dep = "dependsOn" in step and step["dependsOn"] is not None
        has_groups = "itemGroups" in step and step["itemGroups"] is not None

        if has_items and (has_dep or has_groups):
            errors.append(f"{s_loc}: use either 'items' OR ('dependsOn' + 'itemGroups'), not both")
            continue
        if not has_items and not (has_dep and has_groups):
            errors.append(f"{s_loc}: must provide 'items' OR both 'dependsOn' and 'itemGroups'")
            continue

        collected_ids_for_children: list[str] = []

        if has_items:
            items = step["items"]
            if not isinstance(items, list) or not items:
                errors.append(f"{s_loc}.items: must be a non-empty array")
                continue
            seen_item_ids: set[str] = set()
            default_count = 0
            for i_idx, item in enumerate(items):
                validate_item(item, f"{s_loc}.items[{i_idx}]", errors, seen_item_ids, counters)
                if isinstance(item, dict) and item.get("defaultSelected") is True:
                    default_count += 1
            if valid_min and min_sel > len(items):
                errors.append(f"{s_loc}.minSelect ({min_sel}) exceeds available items count ({len(items)})")
            if mode == "single" and default_count > 1:
                errors.append(f"{s_loc}: selectionMode='single' cannot have {default_count} defaultSelected items")
            elif isinstance(max_sel, int) and not isinstance(max_sel, bool) and default_count > max_sel:
                errors.append(f"{s_loc}: {default_count} defaultSelected items exceeds maxSelect ({max_sel})")
            collected_ids_for_children = sorted(seen_item_ids)
        else:
            parent_step_id = step["dependsOn"]
            if parent_step_id not in step_parent_meta:
                errors.append(f"{s_loc}.dependsOn: references unknown or later step {parent_step_id!r}")
                continue
            parent_ids, parent_mode = step_parent_meta[parent_step_id]
            if parent_mode != "single":
                errors.append(f"{s_loc}.dependsOn: parent step {parent_step_id!r} must use selectionMode='single'")

            groups = step["itemGroups"]
            if not isinstance(groups, dict) or not groups:
                errors.append(f"{s_loc}.itemGroups: must be a non-empty object")
                continue

            expected_parents = set(parent_ids)
            actual_parents = set(groups.keys())
            missing_parents = sorted(expected_parents - actual_parents)
            extra_parents = sorted(actual_parents - expected_parents)
            if missing_parents:
                errors.append(f"{s_loc}.itemGroups: missing groups for parent items {missing_parents}")
            if extra_parents:
                errors.append(f"{s_loc}.itemGroups: unexpected unknown parent keys {extra_parents}")

            all_group_item_ids: set[str] = set()
            for g_key, g_items in groups.items():
                if not isinstance(g_items, list) or not g_items:
                    errors.append(f"{s_loc}.itemGroups[{g_key!r}]: must be a non-empty array")
                    continue
                seen_group_ids: set[str] = set()
                default_count = 0
                for i_idx, item in enumerate(g_items):
                    validate_item(item, f"{s_loc}.itemGroups[{g_key!r}][{i_idx}]", errors, seen_group_ids, counters)
                    if isinstance(item, dict) and item.get("defaultSelected") is True:
                        default_count += 1
                if valid_min and min_sel > len(g_items):
                    errors.append(
                        f"{s_loc}.itemGroups[{g_key!r}]: minSelect ({min_sel}) exceeds available items count ({len(g_items)})"
                    )
                if mode == "single" and default_count > 1:
                    errors.append(
                        f"{s_loc}.itemGroups[{g_key!r}]: selectionMode='single' cannot have {default_count} defaultSelected items"
                    )
                elif isinstance(max_sel, int) and not isinstance(max_sel, bool) and default_count > max_sel:
                    errors.append(
                        f"{s_loc}.itemGroups[{g_key!r}]: {default_count} defaultSelected items exceeds maxSelect ({max_sel})"
                    )
                all_group_item_ids.update(seen_group_ids)
            collected_ids_for_children = sorted(all_group_item_ids)

        if is_non_empty_str(step_id) and mode in VALID_SELECTION_MODES:
            step_parent_meta[step_id] = (collected_ids_for_children, mode)

    return {
        "ok": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "stats": counters,
    }


SLOT_RE = re.compile(
    r'(<script\b[^>]*\bid=["\']decision-data["\'][^>]*>)(.*?)(</script>)',
    re.DOTALL | re.IGNORECASE,
)


def resolve_template_path(json_path: Path, explicit_template: str | None) -> Path:
    """Locate the reusable HTML template file."""
    if explicit_template:
        tpl = Path(explicit_template)
        if not tpl.is_file():
            raise FileNotFoundError(f"Template HTML not found: {tpl}")
        return tpl

    candidates = (
        json_path.resolve().parent / "decision-board-fui.html",
        Path(__file__).resolve().parent / "decision-board-fui.html",
        Path(__file__).resolve().parent.parent / "assets" / "decision-board-fui.html",
    )
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(
        "Could not auto-locate decision-board-fui.html; pass --template <path>"
    )


def inject_html(json_path: Path, template_path: Path, out_path: Path) -> None:
    """Embed validated JSON into the reusable HTML template for direct file:// opening."""
    payload = json.loads(json_path.read_text(encoding="utf-8"))
    template_html = template_path.read_text(encoding="utf-8")
    if not SLOT_RE.search(template_html):
        raise ValueError(
            f'Template "{template_path}" is missing <script id="decision-data" type="application/json"></script>'
        )

    safe_json = (
        json.dumps(payload, ensure_ascii=False, indent=2)
        .replace("<", "\\u003c")
        .replace(">", "\\u003e")
    )
    rendered = SLOT_RE.sub(
        lambda m: f"{m.group(1)}\n{safe_json}\n  {m.group(3)}",
        template_html,
        count=1,
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(rendered, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Validate lz-software-factory-lite Decision Selector JSON and optionally assemble standalone HTML."
    )
    parser.add_argument(
        "json_path",
        nargs="?",
        default="decision-data.json",
        help="Path to decision JSON file (default: decision-data.json)",
    )
    parser.add_argument("--json", action="store_true", help="Print machine-readable JSON result")
    parser.add_argument(
        "--template",
        default=None,
        help="Path to reusable HTML shell (default: auto-detect decision-board-fui.html)",
    )
    parser.add_argument(
        "--out",
        default=None,
        help="Optional output standalone HTML path (e.g., .factory/decisions/index.html) for direct file:// opening",
    )
    args = parser.parse_args()

    json_path = Path(args.json_path)
    result = validate_document(json_path)
    out_created: str | None = None

    if result["ok"] and args.out:
        try:
            template_path = resolve_template_path(json_path, args.template)
            out_path = Path(args.out)
            inject_html(json_path, template_path, out_path)
            out_created = str(out_path)
        except (OSError, ValueError) as exc:
            result["ok"] = False
            result["errors"].append(f"HTML injection failed: {exc}")

    if args.json:
        if out_created:
            result["out"] = out_created
        print(json.dumps(result, indent=2, ensure_ascii=False))
    else:
        status = "VALID" if result["ok"] else "INVALID"
        stats = result["stats"]
        print(
            f"[{status}] {args.json_path} "
            f"(steps={stats['steps']}, items={stats['items']}, "
            f"tooltip_sections={stats['tooltip_sections']}, docs={stats['doc_links']})"
        )
        if out_created:
            print(f"  OUT: {out_created}")
        for warn in result["warnings"]:
            print(f"  WARN: {warn}")
        for err in result["errors"]:
            print(f"  ERROR: {err}")

    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
