#!/usr/bin/env python3
"""Tests for skill packaging rules: version metadata, research log and dash hygiene."""

from __future__ import annotations

import importlib.util
import re
import sys
import tempfile
import unittest
from pathlib import Path

SKILL_ROOT = Path(__file__).resolve().parent.parent
SKILL_MD = SKILL_ROOT / "SKILL.md"
README_MD = SKILL_ROOT / "README.md"
REFERENCES_DIR = SKILL_ROOT / "references"
REPO_VALIDATOR = SKILL_ROOT.parent.parent / "scripts" / "validate_repo.py"
REQUIRED_PILLAR_REFERENCES = [
    "01-prd-and-information-architecture.md",
    "02-design-system-and-ui-craft.md",
    "03-architecture-data-and-uml.md",
    "04-backend-resilience-and-seams.md",
    "05-frontend-craft-and-state.md",
    "06-security-isolation-and-appsec.md",
    "07-observability-testing-and-cicd.md",
    "08-deploy-ops-and-living-docs.md",
]


def parse_frontmatter(text: str) -> dict:
    match = re.match(r"^---\n(.*?)\n---\n", text, re.DOTALL)
    if not match:
        raise AssertionError("SKILL.md is missing YAML frontmatter")
    fields = {}
    for line in match.group(1).splitlines():
        key_match = re.match(r"^\s*([a-z_]+):\s*(.+)$", line)
        if key_match and key_match.group(2).strip() not in {">", "|", ">-", "|-"}:
            fields.setdefault(key_match.group(1), key_match.group(2).strip().strip("\"'"))
    return fields


class TestSkillPackaging(unittest.TestCase):
    def setUp(self) -> None:
        self.text = SKILL_MD.read_text(encoding="utf-8")

    def test_frontmatter_name_matches_directory(self) -> None:
        fields = parse_frontmatter(self.text)
        self.assertEqual(fields.get("name"), SKILL_ROOT.name)
        self.assertEqual(fields.get("license"), "MIT")

    def test_version_is_current_minor(self) -> None:
        fields = parse_frontmatter(self.text)
        self.assertEqual(fields.get("version"), "1.1.0")

    def test_changelog_mentions_current_version(self) -> None:
        self.assertIn("- `1.1.0`:", self.text)

    def test_per_pillar_research_gate_is_documented(self) -> None:
        self.assertIn("Per-Pillar Research & Specialist Gate", self.text)
        research = (REFERENCES_DIR / "research-and-comparisons.md").read_text(encoding="utf-8")
        self.assertIn("Mandatory Research Matrix Per Pillar", research)
        for pillar in range(1, 9):
            self.assertIn(f"**0{pillar}**", research)

    def test_research_log_evidence_path_is_stated(self) -> None:
        self.assertIn(".factory/research/", self.text)

    def test_prototype_and_openspec_handoff_step_exists(self) -> None:
        self.assertIn("Step 4.5", self.text)
        self.assertIn("lz-ui-factory", self.text)
        self.assertIn("openspec-propose", self.text)
        self.assertIn("Non-Goals", self.text)

    def test_ui_factory_integration_across_pillars(self) -> None:
        research = (REFERENCES_DIR / "research-and-comparisons.md").read_text(encoding="utf-8")
        for pillar_prefix in ("| **01**", "| **02**", "| **05**"):
            line = next((row for row in research.splitlines() if row.startswith(pillar_prefix)), "")
            self.assertIn("lz-ui-factory", line)
        for ref_name in ("02-design-system-and-ui-craft.md", "05-frontend-craft-and-state.md"):
            doc = (REFERENCES_DIR / ref_name).read_text(encoding="utf-8")
            self.assertIn("lz-ui-factory", doc)

    def test_pillar_07_is_otel_native(self) -> None:
        doc = (REFERENCES_DIR / "07-observability-testing-and-cicd.md").read_text(encoding="utf-8")
        for token in ("traceparent", "exception.stacktrace", "data-track", "source map", "objek-aksi"):
            self.assertIn(token, doc)

    def test_pillar_08_has_cloudflare_track(self) -> None:
        doc = (REFERENCES_DIR / "08-deploy-ops-and-living-docs.md").read_text(encoding="utf-8")
        for token in ("wrangler.jsonc", "wrangler secret put", "wrangler rollback", "SIGTERM"):
            self.assertIn(token, doc)

    def test_pillar_03_and_06_have_d1_parity(self) -> None:
        for name in ("03-architecture-data-and-uml.md", "06-security-isolation-and-appsec.md"):
            doc = (REFERENCES_DIR / name).read_text(encoding="utf-8")
            self.assertIn("tenant_id", doc)
            self.assertIn("FORCE ROW LEVEL SECURITY", doc)

    def test_all_pillar_references_exist(self) -> None:
        for name in REQUIRED_PILLAR_REFERENCES:
            self.assertTrue((REFERENCES_DIR / name).is_file(), name)


def load_validate_repo():
    """Import scripts/validate_repo.py without leaving bytecode artifacts."""
    prev_bytecode = sys.dont_write_bytecode
    sys.dont_write_bytecode = True
    try:
        spec = importlib.util.spec_from_file_location("validate_repo", REPO_VALIDATOR)
        if spec is None or spec.loader is None:
            raise AssertionError(f"Unable to load {REPO_VALIDATOR}")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod
    finally:
        sys.dont_write_bytecode = prev_bytecode


class TestDashHygiene(unittest.TestCase):
    EM_DASH = "\u2014"
    EN_DASH = "\u2013"

    def test_skill_and_references_are_dash_free(self) -> None:
        targets = [
            SKILL_MD,
            README_MD,
            *sorted(REFERENCES_DIR.glob("*.md")),
            *sorted((SKILL_ROOT / "assets").glob("*.md")),
        ]
        for path in targets:
            text = path.read_text(encoding="utf-8")
            with self.subTest(path=str(path.relative_to(SKILL_ROOT))):
                self.assertNotIn(self.EM_DASH, text)
                self.assertNotIn(self.EN_DASH, text)

    def test_ascii_hyphen_check_catches_planted_dash(self) -> None:
        self.assertTrue(REPO_VALIDATOR.is_file(), f"Missing validator at {REPO_VALIDATOR}")
        vr = load_validate_repo()
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            sample_md = root / "sample.md"
            sample_md.write_text(f"safe{self.EM_DASH}unsafe\n", encoding="utf-8")
            md_errors = vr.scan_text_hygiene(sample_md, root)
            self.assertTrue(any("em-dash character" in err for err in md_errors), md_errors)

            sample_css = root / "sample.css"
            sample_css.write_text(f"/* bad{self.EN_DASH}dash */\n", encoding="utf-8")
            hygiene_errors = []
            vr.check_hygiene(root, hygiene_errors)
            self.assertTrue(any("sample.css" in err and "en-dash character" in err for err in hygiene_errors), hygiene_errors)

            clean_js = root / "clean.js"
            clean_js.write_text("const ok = 'ascii - hyphen';\n", encoding="utf-8")
            self.assertEqual(vr.scan_text_hygiene(clean_js, root), [])

    def test_files_are_utf8_and_newline_terminated(self) -> None:
        for path in [SKILL_MD, README_MD, *sorted(REFERENCES_DIR.glob("*.md"))]:
            raw = path.read_bytes()
            self.assertTrue(raw.endswith(b"\n"), f"{path.name} must end with a newline")
            self.assertNotIn(b"\r\n", raw, f"{path.name} must use LF line endings")


if __name__ == "__main__":
    sys.exit(unittest.main())
