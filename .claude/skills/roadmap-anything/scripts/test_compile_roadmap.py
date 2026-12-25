"""End-to-end checks for the public CLI using disposable sibling roadmaps."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / "scripts" / "roadmap.mjs"
sys.path.insert(0, str(ROOT / "scripts"))

import migrations  # noqa: E402


def save(path, value):
    path.write_text(json.dumps(value), encoding="utf-8")


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


class AuthoringTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.parent = Path(temp.name)
        self.env = {**os.environ, "ROADMAP_STATE_DIR": str(self.parent / ".state")}
        self.folder = self.parent / "plan"
        self.folder.mkdir()
        self.output = self.folder / "roadmap.json"
        self.draft = self.folder / "draft.json"
        self.brief = {
            "schemaVersion": 1,
            "goal": {"type": "skill", "outcome": "Read kana"},
            "start": {"background": "Beginner"},
            "time": {"hoursPerWeek": 3, "days": {"mon": 3}, "when": {"mon": "At home"}},
            "output": {"type": "page", "theme": {"preset": "precision", "mode": "dark"}},
            "language": "en",
        }
        self.topic = {
            "id": "kana",
            "kind": "build",
            "title": "Kana cards",
            "hours": 4,
            "what": "Build a deck.",
            "why": "Practise daily.",
            "steps": ["Write 46 cards."],
            "done": "Read all cards aloud.",
            "resources": ["guide"],
        }
        self.plan = {
            "title": "Kana",
            "key": "kana",
            "tracks": [{"id": "core", "kind": "main", "name": "Core"}],
            "phases": [
                {
                    "id": "a",
                    "track": "core",
                    "label": "Core 1",
                    "title": "Kana",
                    "summary": "Read kana.",
                    "definitionOfDone": ["Can you read every card?"],
                    "topics": [self.topic],
                }
            ],
        }
        self.registry = {"guide": {"title": "Guide", "url": "https://example.org/guide"}}
        save(self.folder / "brief.json", self.brief)
        save(self.folder / "resources.json", self.registry)
        save(self.draft, self.plan)

    def cli(self, cmd, *args, folder=None, error=None):
        result = subprocess.run(
            ["node", CLI, cmd, folder or self.folder, *args], capture_output=True, text=True, env=self.env
        )
        self.assertEqual(result.returncode, 1 if error else 0, result.stderr)
        if error:
            self.assertIn(error, result.stderr)
            self.assertNotIn("Traceback", result.stderr)
        elif "--quiet" in args or "--batch" in args:
            self.assertEqual(result.stdout + result.stderr, "")
        self.warnings = result.stderr
        return result.stdout

    def test_compile_and_inspect(self):
        self.cli("compile", "--quiet")
        plan = load(self.output)
        self.assertEqual(plan["learner"]["outcome"], "Read kana")
        self.assertEqual(plan["theme"], self.brief["output"]["theme"])
        self.assertEqual(plan["schedule"]["when"], self.brief["time"]["when"])
        self.assertEqual(json.loads(self.cli("inspect", "--week")), plan["schedule"]["week"])
        self.assertIn("months", plan["phases"][0])
        self.assertEqual(plan["topics"][0]["resources"], [self.registry["guide"]])
        self.assertEqual(plan["topics"][0]["doneWhen"], self.topic["done"])
        self.assertEqual(json.loads(self.cli("inspect")), [["a", "core", "Kana", ["kana"]]])
        self.assertEqual(json.loads(self.cli("inspect", "--topic", "kana")), plan["topics"][0])
        self.assertEqual(json.loads(self.cli("inspect", "--phase", "a"))["topics"], plan["topics"])
        self.assertEqual(json.loads(self.cli("inspect", "--registry")), {"guide": "Guide"})
        self.cli("inspect", "--topic", "unknown", error="unknown topic")
        self.cli("check", "--quiet")
        self.assertEqual(load(self.output), plan)

    def test_documented_example(self):
        blocks = (ROOT / "references" / "draft.md").read_text(encoding="utf-8").split("```json")[1:]
        brief, draft = (json.loads(block.split("```")[0]) for block in blocks)
        save(self.folder / "brief.json", brief)
        save(self.draft, draft)
        self.cli("compile", "--quiet")
        self.assertEqual(load(self.output)["topics"][1]["prerequisites"], ["cards"])

    def test_custom_week_and_brief(self):
        week = {"mon": [{"lane": "main", "hours": 3, "label": "My lab"}]}
        self.plan["schedule"] = {"week": week}
        self.brief.update(language="ja", deadline="2027-05-01")
        self.brief["time"].update(startDate="2027-01-04", breaks=[{"from": "2027-01-11", "to": "2027-01-17"}])
        save(self.draft, self.plan)
        save(self.folder / "brief.json", self.brief)
        self.cli("compile", "--quiet")
        result = load(self.output)
        self.assertEqual(result["language"], "ja")
        self.assertEqual(result["schedule"]["week"], week)
        self.assertNotIn("hoursPerDay", result["schedule"])
        self.assertEqual(result["schedule"]["breaks"], self.brief["time"]["breaks"])
        self.assertEqual(result["learner"]["deadline"], self.brief["deadline"])
        result["phases"][0]["months"] = [2, 3]
        save(self.output, result)
        self.cli("compile", "--keep-months", "--quiet")
        self.assertEqual(load(self.output)["phases"][0]["months"], [2, 3])
        week["mon"][0]["hours"] = 2
        save(self.draft, self.plan)
        self.cli("compile", "--batch", error="differs from brief")

    def test_reuse(self):
        other = self.parent / "other"
        shutil.copytree(ROOT / "examples" / "japanese-n4", other)
        save(other / "resources.json", self.registry)
        self.topic["resources"] = [{"ref": "other/guide", "note": "Page 1"}]
        topics = self.plan["phases"][0]["topics"]
        topics.extend(
            ["other/hira", {"from": "other/hira", "id": "again", "hours": 2, "needs": ["hira"], "recall": None}]
        )
        save(self.draft, self.plan)
        self.cli("compile", "--quiet")
        first, hira, again = load(self.output)["topics"]
        self.assertEqual(first["resources"][0]["note"], "Page 1")
        self.assertEqual(hira, {**load(other / "roadmap.json")["topics"][0], "phase": "a"})
        self.assertNotIn("recall", again)
        self.assertEqual(again["prerequisites"], ["hira"])
        self.assertEqual(again["hours"], 2)
        for ref, message in [("other/missing", "unknown source"), ("../secret", "sibling-folder")]:
            topics[-1] = ref
            save(self.draft, self.plan)
            self.cli("compile", error=message)

    def test_partial_and_failed_writes(self):
        self.cli("compile", "--batch")
        self.assertFalse(self.output.exists())
        self.cli("compile")
        before = self.output.read_bytes()
        self.topic["needs"] = ["later"]
        self.plan["phases"].append({**self.plan["phases"][0], "id": "b", "topics": []})
        save(self.draft, self.plan)
        self.cli("compile", "--batch")
        self.cli("check", "--quiet", error="unknown topic")
        self.cli("page", error="has no topics")
        self.topic["needs"] = ["kana"]
        save(self.draft, self.plan)
        self.cli("compile", "--batch", error="lists itself")
        self.topic["resources"] = ["missing"]
        save(self.draft, self.plan)
        self.cli("compile", error="unknown resource")
        self.draft.write_text('{"title":"a","title":"b"}', encoding="utf-8")
        self.cli("compile", error="duplicate JSON key")
        self.assertEqual(self.output.read_bytes(), before)

    def test_verification(self):
        self.topic["resources"].append({"ref": "guide", "note": "Part 2"})
        save(self.draft, self.plan)
        pending = self.cli("verify")
        key, url, titles = json.loads(pending)
        self.assertEqual(titles, ["Guide"])
        self.assertEqual(json.loads(self.cli("inspect", "--resources")), [[url, titles]])
        self.cli("verify", "--confirm", key, "wrong", error="unknown confirmation")
        self.assertEqual(self.cli("verify"), pending)
        self.assertEqual(self.cli("verify", "--confirm", key), "")
        other = self.parent / "other"
        shutil.copytree(self.folder, other)
        self.assertEqual(self.cli("verify", folder=other), "")
        self.assertEqual(self.cli("verify", "--refresh"), pending)
        self.registry["guide"]["title"] = "Changed"
        save(self.folder / "resources.json", self.registry)
        self.assertNotEqual(json.loads(self.cli("verify"))[0], key)
        save(self.parent / ".roadmap-verified.json", {key: 0})
        self.assertEqual(self.cli("verify", folder=other), pending)

    def test_project_recompiles_without_shipping_authoring_files(self):
        project = self.parent / "site"
        self.cli("project", self.folder, "--hosting", "none", folder=project)
        spec = load(project / "package.json")["dependencies"]["roadmap-ui-kit"]
        self.assertTrue(spec.startswith("file:vendor/"))
        self.assertTrue((project / spec[5:]).is_file())
        dest = project / "roadmaps" / "plan"
        self.assertEqual({p.name for p in dest.iterdir()}, {"brief.json", "roadmap.json"})
        self.assertFalse(self.output.exists())
        self.assertEqual(load(dest / "roadmap.json")["topics"][0]["hours"], 4)
        self.topic["hours"] = 6
        save(self.draft, self.plan)
        self.cli("project", self.folder, "--hosting", "none", folder=project)
        self.assertEqual(load(dest / "roadmap.json")["topics"][0]["hours"], 6)

    def test_standalone_replans_once_and_preserves_project_files(self):
        folder = self.parent / "standalone"
        folder.mkdir()
        source = folder / "roadmap.json"
        data = load(ROOT / "examples/japanese-n4/roadmap.json")
        expected = [phase.pop("months") for phase in data["phases"]]
        data["schedule"].pop("week")
        save(source, data)
        self.cli("check", "--batch", folder=folder)
        self.assertEqual(load(source), data)
        self.cli("check", "--quiet", folder=source)
        self.assertEqual(load(source), data)
        planned = folder / "planned.json"
        self.cli("check", "--out", planned, folder=source)
        self.assertEqual([phase["months"] for phase in load(planned)["phases"]], expected)
        self.assertIn("week", load(planned)["schedule"])
        self.cli("check", "--out", source, folder=source, error="separate output")
        self.assertEqual(load(source), data)
        modified = source.stat().st_mtime_ns
        site = self.parent / "site"
        self.cli("project", folder, folder=site)
        self.assertEqual(modified, source.stat().st_mtime_ns)
        self.assertEqual(load(source), data)
        dest = site / "roadmaps" / folder.name
        note = dest / "notes.txt"
        note.write_text("keep", encoding="utf-8")
        self.cli("project", dest, folder=site)
        self.assertEqual(note.read_text(encoding="utf-8"), "keep")
        self.assertEqual(load(dest / source.name)["topics"], data["topics"])

    def test_import_and_forecast(self):
        dest = self.parent / "new"
        self.cli("import", dest)
        self.assertFalse(self.output.exists())
        self.cli("import", dest, error="new destination")
        source = dest / "roadmap.json"
        data = load(source)
        self.assertEqual([source], list(dest.iterdir()))
        self.assertNotIn("months", data["phases"][0])
        self.assertNotIn("week", data["schedule"])
        self.assertEqual(data["key"], "kana")
        data["schedule"].update(startDate="2027-01-04", breaks=[{"from": "2027-01-11", "to": "2027-01-17"}])
        data["learner"]["deadline"] = "2027-01-17"
        save(source, data)
        report = self.cli("check", folder=dest)
        self.assertIn("projected finish 2027-01-18", report)
        self.assertIn("1 day after the deadline 2027-01-17", self.warnings)
        data["learner"]["deadline"] = "2027-01-18"
        save(source, data)
        self.cli("check", folder=dest)
        self.assertNotIn("after the deadline", self.warnings)
        data["schedule"].pop("startDate")
        data["schedule"].pop("breaks")
        save(source, data)
        self.cli("check", folder=dest)
        self.assertIn("set schedule.startDate", self.warnings)
        data["learner"]["deadline"] = "next year"
        save(source, data)
        self.cli("check", folder=dest)
        self.assertIn("cannot check deadline", self.warnings)

    def test_import_compiled_plan_preserves_brief_and_custom_week(self):
        week = {"mon": [{"lane": "main", "hours": 3, "label": "My lab"}]}
        self.plan["schedule"] = {"week": week}
        save(self.draft, self.plan)
        self.cli("compile", "--quiet")
        self.draft.unlink()
        data = load(self.output)
        data.pop("learner")
        save(self.output, data)
        self.brief["deadline"] = "2027-05-01"
        save(self.folder / "brief.json", self.brief)
        dest = self.parent / "standalone"
        self.cli("import", dest)
        result = load(dest / "roadmap.json")
        self.assertEqual(result["schedule"]["week"], week)
        self.assertNotIn("hoursPerDay", result["schedule"])
        self.assertEqual(result["learner"]["deadline"], self.brief["deadline"])
        self.assertEqual(load(self.output), data)

    def test_refresh_week_and_report_links(self):
        self.cli("compile", "--quiet")
        self.draft.unlink()
        (self.folder / "brief.json").unlink()
        data = load(self.output)
        data["schedule"]["hoursPerDay"]["mon"] = 2
        save(self.output, data)
        self.assertEqual(json.loads(self.cli("inspect", "--week"))["mon"][0]["hours"], 2)
        key, url, _ = json.loads(self.cli("verify"))
        report = self.cli("project", self.folder, folder=self.parent / "site")
        self.assertIn("learner.hoursPerWeek", self.warnings)
        self.assertIn(url, report)
        self.assertIn(key, report)
        self.cli("verify", "--confirm", key)
        self.assertNotIn(url, self.cli("check"))
        self.assertEqual(load(self.output), data)

    def test_quiet_legacy_and_brief(self):
        self.topic.pop("resources")
        save(self.draft, self.plan)
        self.cli("compile", "--quiet")
        self.draft.unlink()
        self.cli("check", "--quiet")
        self.assertIn("core hours", self.cli("check"))
        self.output.unlink()
        self.cli("check", "--quiet")
        save(self.folder / "brief.json", {})
        self.cli("check", "--quiet", error="missing required field")

    def standalone(self, **changes):
        """The documented example as a standalone folder, with `changes` applied to its roadmap."""
        folder = self.parent / "example"
        shutil.copytree(ROOT / "examples" / "japanese-n4", folder)
        (folder / "brief.json").unlink()
        data = load(folder / "roadmap.json")
        data.update(changes)
        data["schedule"].pop("week")
        for phase in data["phases"]:
            phase.pop("months")
        save(folder / "roadmap.json", data)
        return folder, data

    def test_migrate_draft_in_place(self):
        self.assertIn("older format", self.cli("check"))
        before = {p.name for p in self.folder.iterdir()}
        report = self.cli("migrate", "--dry-run")
        self.assertIn("legacy draft.json", report)
        self.assertIn("dry run", report)
        self.assertEqual({p.name for p in self.folder.iterdir()}, before)
        self.cli("migrate")
        data = load(self.output)
        self.assertEqual(data["topics"][0]["doneWhen"], self.topic["done"])
        self.assertEqual(data["topics"][0]["resources"], [self.registry["guide"]])
        self.assertEqual(data["learner"]["outcome"], "Read kana")
        self.assertNotIn("months", data["phases"][0])
        (backup,) = (self.folder / ".backup").iterdir()
        self.assertEqual({p.name for p in backup.iterdir()}, {"draft.json", "brief.json"})
        self.assertFalse(self.draft.exists())
        self.assertIn("up to date", self.cli("migrate"))
        self.assertNotIn("older format", self.cli("check"))

    def test_migrate_tidies_standalone_and_keeps_progress_key(self):
        folder, data = self.standalone(primaryGoal="N4", about={"text": "x"})
        data.pop("key")
        data["learner"].pop("deadline")
        data["topics"][0]["usedBy"] = ["kata"]
        data["phases"][0]["months"] = [1, 2]
        save(folder / "roadmap.json", data)
        save(folder / "brief.json", {**self.brief, "deadline": "2027-12-01"})
        report = self.cli("migrate", folder=folder)
        self.assertIn("primaryGoal, labels, about, schedule.note", report)
        self.assertIn("usedBy on 1 topic", report)
        result = load(folder / "roadmap.json")
        self.assertEqual(result["key"], "JapanesetoJLPTN4")
        self.assertEqual(result["key"], migrations.default_key(data["title"]))
        self.assertEqual(result["learner"]["deadline"], "2027-12-01")
        self.assertNotIn("primaryGoal", result)
        self.assertNotIn("usedBy", result["topics"][0])
        self.assertNotIn("months", result["phases"][0])
        self.assertFalse((folder / "brief.json").exists())
        self.assertEqual([t["id"] for t in result["topics"]], [t["id"] for t in data["topics"]])
        self.assertIn("up to date", self.cli("migrate", folder=folder))
        # The seeded guard catches a key change even before the first full report.
        result["key"] = "renamed"
        save(folder / "roadmap.json", result)
        self.cli("check", folder=folder, error="progress key changed")
        self.cli("check", "--rekey", folder=folder)

    def test_migrate_refuses_invalid_result_and_newer_versions(self):
        folder, data = self.standalone()
        data["topics"][0]["hours"] = -1
        save(folder / "roadmap.json", data)
        self.cli("migrate", folder=folder, error="hours")
        self.assertEqual(load(folder / "roadmap.json"), data)
        data["topics"][0]["hours"] = 1
        data["schemaVersion"] = migrations.LATEST + 1
        save(folder / "roadmap.json", data)
        for cmd in ("check", "migrate", "inspect"):
            self.cli(cmd, folder=folder, error="newer roadmap skill")

    def test_version_upgrades_run_in_order(self):
        def to_two(plan):
            plan["title"] += " 2"
            return ["two"]

        def to_three(plan):
            plan["title"] += " 3"
            return ["three"]

        saved = migrations.LATEST, dict(migrations.UPGRADES)
        self.addCleanup(
            lambda: (
                setattr(migrations, "LATEST", saved[0]),
                migrations.UPGRADES.clear(),
                migrations.UPGRADES.update(saved[1]),
            )
        )
        migrations.LATEST = 3
        migrations.UPGRADES.update({1: to_two, 2: to_three})
        plan = {"schemaVersion": 1, "title": "T", "key": "t"}
        self.assertIn("run `migrate", migrations.version_problem(plan))
        notes = migrations.migrate(plan)
        self.assertEqual(plan["title"], "T 2 3")
        self.assertEqual(plan["schemaVersion"], 3)
        self.assertEqual(notes, ["two", "upgraded to schemaVersion 2", "three", "upgraded to schemaVersion 3"])
        self.assertEqual(migrations.migrate(plan), [])

    def test_incremental_report(self):
        folder, data = self.standalone()
        first = self.cli("check", folder=folder)
        self.assertIn("phases:", first)
        self.assertIn("Links pending review", first)
        second = self.cli("check", folder=folder)
        self.assertIn("no topic or phase changes", second)
        self.assertNotIn("https://", second)
        self.assertLess(len(second), len(first) / 3)
        kata = data["topics"][1]
        kata["steps"].reverse()
        kata["resources"] = [{"title": "New site", "url": "https://example.org/new"}]
        data["topics"] = [t for t in data["topics"] if t["id"] != "setup"]
        save(folder / "roadmap.json", data)
        report = self.cli("check", folder=folder)
        self.assertIn("-1 topic (setup); 1 topic edited", report)
        self.assertIn("https://example.org/new", report)
        self.assertIn("earlier still pending", report)
        self.assertIn("lose their saved progress: setup", self.warnings)
        self.assertIn("reordered in kata", self.warnings)
        self.cli("check", folder=folder)
        self.assertIn("setup", self.warnings)
        self.assertIn("reordered in kata", self.warnings)
        self.cli("page", folder=folder, error="reordered in kata")
        self.assertFalse((folder / "roadmap.html").exists())
        self.cli("check", "--accept-progress-change", folder=folder)
        self.cli("check", folder=folder)
        self.assertNotIn("setup", self.warnings)
        self.assertIn("https://", self.cli("check", "--full", folder=folder))
        data["title"] = "A new title"
        save(folder / "roadmap.json", data)
        self.cli("page", folder=folder)
        data["key"] = "other"
        save(folder / "roadmap.json", data)
        self.cli("page", folder=folder, error="progress key changed")
        self.cli("check", "--out", folder / "planned.json", folder=folder, error="progress key changed")
        self.assertFalse((folder / "planned.json").exists())

    def test_repeated_messages_are_condensed(self):
        from compile_roadmap import condense

        errors = [f"schema: $.topics[{i}](t{i}): missing required field 'why'" for i in range(40)]
        errors.append("prerequisite cycle: a -> b -> a")
        lines = condense(errors)
        ids = ", ".join(f"t{i}" for i in range(8))
        self.assertEqual(lines[0], f"schema: $.topics[*]: missing required field 'why' — 40 places: {ids} +32 more")
        self.assertEqual(lines[1:], errors[-1:])
        self.assertEqual(condense(errors[:2]), errors[:2])
        self.assertIn("t39", condense(errors, full=True)[0])
        distinct = [f"topic 'x{i}': {i} h is long" for i in range(40)]
        self.assertEqual(len(condense(distinct)), 31)
        self.assertEqual(len(condense(distinct, full=True)), 40)
        broken = json.loads(json.dumps(self.plan))
        for i in range(5):
            broken["phases"][0]["topics"].append({**self.topic, "id": f"k{i}", "done_when": "x"})
        save(self.draft, broken)
        self.cli("compile", error="unknown field 'done_when' (did you mean 'doneWhen'?) — 5 places: k0, k1")

    def basic(self):
        data = load(ROOT / "references/basic.json")
        folder = self.parent / "basic"
        folder.mkdir()
        shutil.copy2(ROOT / "references/basic.json", folder / "roadmap.json")
        return folder, data

    def test_targeted_inspection(self):
        folder, data = self.basic()
        text = (folder / "roadmap.json").read_text().splitlines()

        def inspect(*args):
            return json.loads(self.cli("inspect", *args, folder=folder))

        fields = inspect("--fields", "learner", "schedule", "theme", "--lines")
        self.assertIsNone(fields["theme"])
        for key in ("learner", "schedule"):
            a, b = fields[key]
            self.assertEqual(json.loads("{" + "\n".join(text[a - 1 : b]).rstrip(",") + "}")[key], data[key])
        self.assertEqual(inspect("--fields", "schedule"), {"schedule": data["schedule"]})
        self.assertEqual(inspect("--search", "expense")[0][0], "sum")
        self.assertIn("1 core hour at", inspect("--summary")["summary"])
        data["topics"][1]["prerequisites"] = ["sum"]
        save(folder / "roadmap.json", data)
        self.assertEqual(inspect("--dependencies", "sum")["dependents"], ["test"])
        self.cli("adjust", "--optional", "sum", folder=folder, error="resolve dependencies")

    def test_adjust_backup_and_preservation(self):
        folder, data = self.basic()
        path = folder / "roadmap.json"
        data.pop("learner")
        data["schedule"]["startDate"] = "2027-01-02"
        save(path, data)
        original = path.read_bytes()
        options = [
            "--hours",
            "2",
            "--break",
            "2027-01-02",
            "2027-01-03",
            "--theme",
            "board",
            "--deadline",
            "2027-01-09",
        ]
        preview = json.loads(self.cli("adjust", *options, "--dry-run", folder=folder))
        self.assertFalse(preview["saved"])
        self.assertEqual(path.read_bytes(), original)
        self.assertFalse((folder / ".backup").exists())
        report = json.loads(self.cli("adjust", *options, folder=folder))
        self.assertTrue(report["saved"])
        self.assertEqual((folder / report["backup"]).read_bytes(), original)
        updated = load(path)
        self.assertIn("2027-01-09", report["after"])
        self.assertEqual(updated["learner"], {"hoursPerWeek": 2, "deadline": "2027-01-09"})
        self.assertEqual(updated["schedule"]["hoursPerDay"], {"sat": 2})
        self.assertEqual(updated["theme"], {"preset": "board"})
        self.assertIn(json.dumps(data["topics"]).encode(), path.read_bytes())
        self.assertFalse(json.loads(self.cli("adjust", "--theme", "board", folder=folder))["saved"])
        self.cli("adjust", "--optional", "sum", folder=folder)
        self.assertEqual(load(path)["topics"][0]["tier"], "optional")
        self.assertEqual(load(path)["topics"][1], data["topics"][1])

    def test_adjust_refuses_invalid_edits(self):
        folder, data = self.basic()
        path = folder / "roadmap.json"
        for options, reason in [
            (["--break", "2027-02-01", "2027-02-03"], "startDate"),
            (["--deadline", "2027-02-29"], "calendar date"),
            (["--hours", "nan"], "positive weekly"),
            (["--theme", "missing"], "preset"),
            (["--optional", "test"], "checkpoint"),
        ]:
            self.cli("adjust", *options, folder=folder, error=reason)
            self.assertEqual(load(path), data)
        data["schedule"] = {"week": {"mon": [{"lane": "main", "hours": 2, "label": "Study"}]}}
        save(path, data)
        self.cli("adjust", "--hours", "6", folder=folder, error="custom sessions")
        self.assertEqual(load(path), data)
        self.assertFalse((folder / ".backup").exists())

    def test_remaining_forecast(self):
        folder, data = self.basic()
        path = folder / "roadmap.json"
        data["topics"][0]["hours"] = 6
        data["schedule"].update(startDate="2027-01-02", breaks=[{"from": "2027-01-09", "to": "2027-01-09"}])
        data["learner"]["deadline"] = "2027-01-23"
        save(path, data)
        backup = self.parent / "progress.json"
        copy = {
            "format": "roadmap-progress",
            "version": 1,
            "key": data["key"],
            "data": {
                "csvTotals:steps:sum": "[true,false,false]",
                "csvTotals:activity": json.dumps({"2026-12-23": 4, "2027-01-02": 8}),
                "csvTotals:log": "private-value",
            },
        }
        save(backup, copy)
        opts = ["--progress", backup, "--as-of", "2027-01-02"]
        r = json.loads(self.cli("replan", *opts, folder=folder))
        self.assertEqual((r["completedHours"], r["remainingHours"], r["partialTopics"]), (2, 4, 1))
        self.assertEqual(r["loggedHoursPerWeekLast4FullWeeks"], 1)
        self.assertEqual(r["finish"], "2027-01-30")
        self.assertIn("7 days after", r["warnings"][0])
        self.assertEqual(load(path), data)
        change = json.loads(self.cli("adjust", "--hours", "2", *opts, folder=folder))
        self.assertEqual(change["before"], r)
        self.assertEqual(change["after"]["finish"], "2027-01-16")
        self.assertEqual(change["after"]["finishAtLoggedPace"], "2027-01-30")
        self.assertEqual(load(path)["topics"], data["topics"])
        self.assertEqual(load(backup), copy)
        self.assertNotIn("private-value", path.read_text() + str(change))
        copy["data"]["csvTotals:steps:sum"] = "[true,true,true]"
        save(backup, copy)
        complete = json.loads(self.cli("replan", *opts, folder=folder))
        self.assertEqual((complete["finish"], complete["completedTopics"]), ("complete", 1))
        saved = path.read_text()
        reordered = load(path)
        reordered["topics"][0]["steps"].reverse()
        save(path, reordered)
        self.cli("replan", *opts, folder=folder)  # read-only forecasts ignore progress guards
        self.cli("adjust", "--hours", "4", folder=folder, error="reordered")
        path.write_text(saved)
        copy["data"]["csvTotals:steps:sum"] = "[1]"
        save(backup, copy)
        self.cli("adjust", "--hours", "4", *opts, folder=folder, error="incompatible")
        self.assertEqual(load(path)["schedule"]["hoursPerDay"], {"sat": 2})
        copy["key"] = "another"
        save(backup, copy)
        self.cli("replan", *opts, folder=folder, error="different roadmap")

    def test_incomplete_delivery_and_recovery(self):
        folder, data = self.standalone()
        path = folder / "roadmap.json"
        data["schedule"] = {"hoursPerDay": {"sat": 7}, "startDate": "2027-01-02"}
        save(path, data)
        self.assertIn("finish unknown", self.cli("check", folder=folder))
        self.cli("page", folder=folder, error="no practice session")
        self.assertFalse((folder / "roadmap.html").exists())
        data["schedule"] = {
            "week": {
                "sat": [
                    {"lane": "main", "hours": 5, "label": "Study"},
                    {"lane": "practice", "hours": 2, "label": "Drills"},
                ]
            },
            "startDate": "2027-01-02",
        }
        save(path, data)
        self.assertIn("2027-10-09", self.cli("check", "--out", folder / "planned.json", folder=folder))

    def test_recall_guard_before_delivery(self):
        folder, data = self.basic()
        self.cli("inspect", "--lines", "--topic", "sum", folder=folder)
        data["topics"][0]["recall"].reverse()
        save(folder / "roadmap.json", data)
        self.cli("page", "--out", folder / "wrong.txt", folder=folder, error="recall questions")
        self.cli("check", folder=folder)
        self.assertIn("recall questions", self.warnings)
        data["topics"][0]["recall"].reverse()
        data["topics"][0]["steps"].append("Try another file.")
        save(folder / "roadmap.json", data)
        self.cli("check", folder=folder)
        self.assertNotIn("reordered", self.warnings)

    def test_inspect_lines(self):
        folder, data = self.standalone()
        (folder / "roadmap.json").write_text(json.dumps(data, indent=2), encoding="utf-8")
        text = (folder / "roadmap.json").read_text(encoding="utf-8").splitlines()
        first, last = json.loads(self.cli("inspect", "--lines", "--topic", "kata", folder=folder))
        self.assertEqual(json.loads("\n".join(text[first - 1 : last]).rstrip(",")), data["topics"][1])
        phase = json.loads(self.cli("inspect", "--lines", "--phase", data["phases"][0]["id"], folder=folder))
        self.assertIn("hira", phase["topics"])
        (folder / "roadmap.json").write_text(json.dumps(data), encoding="utf-8")
        self.assertEqual(json.loads(self.cli("inspect", "--lines", "--topic", "kata", folder=folder)), [1, 1])
        self.cli("inspect", "--lines", "--topic", "nope", folder=folder, error="unknown topic")
        self.cli("inspect", "--lines", error="standalone")


if __name__ == "__main__":
    unittest.main()
