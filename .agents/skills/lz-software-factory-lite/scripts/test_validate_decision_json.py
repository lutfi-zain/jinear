#!/usr/bin/env python3
"""Unit tests for validate_decision_json.py and static HTML assembly."""

from __future__ import annotations

import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
SKILL_ROOT = SCRIPTS_DIR.parent
EXAMPLE_JSON = SKILL_ROOT / "assets" / "decision-data.example.json"
VALIDATOR_CLI = SCRIPTS_DIR / "validate_decision_json.py"

sys.path.insert(0, str(SCRIPTS_DIR))
import validate_decision_json as vdj  # noqa: E402


class TestValidateDecisionJson(unittest.TestCase):
    def setUp(self) -> None:
        self.base_payload = json.loads(EXAMPLE_JSON.read_text(encoding="utf-8"))

    def _write_json(self, tmpdir: str, name: str, payload: dict) -> Path:
        target = Path(tmpdir) / name
        target.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
        return target

    def test_example_json_passes(self) -> None:
        res = vdj.validate_document(EXAMPLE_JSON)
        self.assertTrue(res["ok"], f"Expected valid example JSON, got errors: {res['errors']}")
        self.assertGreaterEqual(res["stats"]["steps"], 2)
        self.assertGreaterEqual(res["stats"]["items"], 2)

    def test_rejects_raw_em_and_en_dashes(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            for dash in ("\u2014", "\u2013"):
                bad = copy.deepcopy(self.base_payload)
                bad["steps"][0]["subtitle"] = f"Bad dash {dash} fail"
                p = self._write_json(tmpdir, f"bad-{ord(dash)}.json", bad)
                res = vdj.validate_document(p)
                self.assertFalse(res["ok"])
                self.assertTrue(any("typography rule failed" in e for e in res["errors"]))

    def test_rejects_escaped_unicode_em_and_en_dashes(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            escaped = EXAMPLE_JSON.read_text(encoding="utf-8").replace(
                "Client Billing Portal MVP",
                "Client \\u2014 Portal \\u2013 MVP",
            )
            p = Path(tmpdir) / "escaped-dash.json"
            p.write_text(escaped, encoding="utf-8")
            res = vdj.validate_document(p)
            self.assertFalse(res["ok"])
            self.assertTrue(any("contains forbidden em_dash=" in e for e in res["errors"]))

    def test_rejects_missing_required_ui_key(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            bad = copy.deepcopy(self.base_payload)
            del bad["ui"]["selectionSingleBadge"]
            p = self._write_json(tmpdir, "missing-ui.json", bad)
            res = vdj.validate_document(p)
            self.assertFalse(res["ok"])
            self.assertTrue(any("ui.selectionSingleBadge" in e for e in res["errors"]))

    def test_rejects_duplicate_item_ids(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            bad = copy.deepcopy(self.base_payload)
            bad["steps"][0]["items"][1]["id"] = bad["steps"][0]["items"][0]["id"]
            p = self._write_json(tmpdir, "dup-id.json", bad)
            res = vdj.validate_document(p)
            self.assertFalse(res["ok"])
            self.assertTrue(any("duplicate item id" in e for e in res["errors"]))

    def test_rejects_single_mode_cardinality_violations(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            bad_max = copy.deepcopy(self.base_payload)
            bad_max["steps"][0]["maxSelect"] = None
            res = vdj.validate_document(self._write_json(tmpdir, "single-null-max.json", bad_max))
            self.assertFalse(res["ok"])
            self.assertTrue(any("maxSelect: must be 1" in e for e in res["errors"]))

            bad_min = copy.deepcopy(self.base_payload)
            bad_min["steps"][0]["minSelect"] = 2
            res_min = vdj.validate_document(self._write_json(tmpdir, "single-min2.json", bad_min))
            self.assertFalse(res_min["ok"])
            self.assertTrue(any("minSelect: cannot exceed 1" in e for e in res_min["errors"]))

    def test_rejects_impossible_min_select_and_excess_defaults(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            bad = copy.deepcopy(self.base_payload)
            bad["steps"][1]["minSelect"] = 99
            res = vdj.validate_document(self._write_json(tmpdir, "min99.json", bad))
            self.assertFalse(res["ok"])
            self.assertTrue(any("exceeds available items count" in e for e in res["errors"]))

            bad_def = copy.deepcopy(self.base_payload)
            bad_def["steps"][1]["maxSelect"] = 1
            res_def = vdj.validate_document(self._write_json(tmpdir, "def-exceeds-max.json", bad_def))
            self.assertFalse(res_def["ok"])
            self.assertTrue(any("exceeds maxSelect" in e for e in res_def["errors"]))

    def test_rejects_missing_or_extra_conditional_group_keys_and_multi_parent(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            bad = copy.deepcopy(self.base_payload)
            first_parent_id = bad["steps"][0]["items"][0]["id"]
            del bad["steps"][1]["itemGroups"][first_parent_id]
            res = vdj.validate_document(self._write_json(tmpdir, "missing-group.json", bad))
            self.assertFalse(res["ok"])
            self.assertTrue(any("missing groups for parent items" in e for e in res["errors"]))

            bad_extra = copy.deepcopy(self.base_payload)
            bad_extra["steps"][1]["itemGroups"]["unknown-stack"] = bad_extra["steps"][1]["itemGroups"][first_parent_id]
            res_extra = vdj.validate_document(self._write_json(tmpdir, "extra-group.json", bad_extra))
            self.assertFalse(res_extra["ok"])
            self.assertTrue(any("unexpected unknown parent keys" in e for e in res_extra["errors"]))

            bad_parent = copy.deepcopy(self.base_payload)
            bad_parent["steps"][0]["selectionMode"] = "multiple"
            res_parent = vdj.validate_document(self._write_json(tmpdir, "multi-parent.json", bad_parent))
            self.assertFalse(res_parent["ok"])
            self.assertTrue(any("must use selectionMode='single'" in e for e in res_parent["errors"]))

    def test_rejects_multiple_defaults_in_single_mode(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            bad = copy.deepcopy(self.base_payload)
            for item in bad["steps"][0]["items"]:
                item["defaultSelected"] = True
            p = self._write_json(tmpdir, "multi-default.json", bad)
            res = vdj.validate_document(p)
            self.assertFalse(res["ok"])
            self.assertTrue(any("selectionMode='single'" in e for e in res["errors"]))

    def test_rejects_invalid_doc_urls_and_bad_layout_cols(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            for bad_url in ("javascript:alert(1)", "https://user:pass@example.com/docs", "https://example.com/bad url"):
                bad = copy.deepcopy(self.base_payload)
                bad["steps"][0]["items"][0]["docs"][0]["url"] = bad_url
                res = vdj.validate_document(self._write_json(tmpdir, "bad-url.json", bad))
                self.assertFalse(res["ok"])
                self.assertTrue(any("http/https URL" in e for e in res["errors"]))

            bad_lc = copy.deepcopy(self.base_payload)
            bad_lc["steps"][0]["layoutCols"] = 4
            res_lc = vdj.validate_document(self._write_json(tmpdir, "bad-lc.json", bad_lc))
            self.assertFalse(res_lc["ok"])
            self.assertTrue(any("layoutCols" in e for e in res_lc["errors"]))

    def test_cold_start_cwd_autodetect_escaping_and_json_flag(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            # Copy JSON into an external temp folder simulating a user project directory
            proj_dir = Path(tmpdir)
            ok_payload = copy.deepcopy(self.base_payload)
            ok_payload["steps"][0]["items"][0]["subtitle"] = "Safe handling for </script> & > tags."
            ok_json = self._write_json(tmpdir, "decision-data.json", ok_payload)
            ok_html = proj_dir / ".factory" / "decisions" / "index.html"

            # Run WITHOUT --template from external cwd to prove resolve_template_path works cold-start
            proc = subprocess.run(
                [sys.executable, str(VALIDATOR_CLI), str(ok_json), "--out", str(ok_html), "--json"],
                cwd=str(proj_dir),
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr + proc.stdout)
            cli_out = json.loads(proc.stdout)
            self.assertTrue(cli_out["ok"])
            self.assertEqual(cli_out["out"], str(ok_html))
            self.assertTrue(ok_html.is_file())

            rendered = ok_html.read_text(encoding="utf-8")
            self.assertNotIn("Safe handling for </script>", rendered)
            self.assertIn(r"\u003c/script\u003e", rendered)
            self.assertIn(r"\u003e", rendered)

            # Invalid payload with --out must NOT create HTML output
            bad_json = proj_dir / "bad.json"
            bad_json.write_text('{"schemaVersion": "0.0.0"}', encoding="utf-8")
            bad_html = proj_dir / "should-not-exist.html"
            proc_bad = subprocess.run(
                [sys.executable, str(VALIDATOR_CLI), str(bad_json), "--out", str(bad_html)],
                cwd=str(proj_dir),
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_bad.returncode, 1)
            self.assertFalse(bad_html.exists())


if __name__ == "__main__":
    unittest.main()
