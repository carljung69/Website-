"""Check and plan a roadmap, migrate older folders, inspect content or manage link confirmations."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
import time
from bisect import bisect_right
from pathlib import Path
from tempfile import TemporaryDirectory, mkdtemp

import adjustments
import baseline
import build_roadmap as planner
import migrations
import schema_check


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate JSON key '{key}'")
        result[key] = value
    return result


def read(path):
    try:
        data = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique_object)
    except ValueError as e:
        raise ValueError(f"{path}: {e}") from e
    return obj(data, str(path))


def write(path, data):
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    write_text(path, text)


def write_text(path, text):
    if path.exists() and path.read_bytes() == text.encode("utf-8"):
        return
    with TemporaryDirectory(dir=path.parent) as directory:
        tmp = Path(directory) / path.name
        tmp.write_text(text, encoding="utf-8")
        tmp.replace(path)


def obj(value, label):
    if not isinstance(value, dict):
        raise ValueError(f"{label}: expected an object")
    return value


def items(value, label):
    if not isinstance(value, list):
        raise ValueError(f"{label}: expected an array")
    return value


# The subject of a message: a list position with its id ("$.topics[12](raft)") or a quoted id ("topic 'raft'").
SUBJECT = re.compile(r"\[\d+\](?:\(([^)]*)\))?|'([^']*)'")
MESSAGE_LIMIT = 30


def condense(messages, full=False):
    """One line per repeated message, listing its subjects, so one systematic mistake in a large
    plan costs one line instead of hundreds. Without `full`, ids per line and lines are capped."""
    groups = {}
    for message in messages:
        match = SUBJECT.search(message)
        if not match:
            groups.setdefault(message, [])
            continue
        listed = match.group(0).startswith("[")
        template = message[: match.start()] + ("[*]" if listed else "'*'") + message[match.end() :]
        name = (match.group(1) or match.group(0)) if listed else match.group(2)
        groups.setdefault(template, []).append((message, name))
    lines = []
    for template, members in groups.items():
        if len(members) < 3:
            lines += [message for message, _ in members] or [template]
            continue
        names = [name for _, name in members]
        shown = names if full else names[:8]
        more = f" +{len(names) - len(shown)} more" if len(names) > len(shown) else ""
        lines.append(f"{template} — {len(names)} places: {', '.join(shown)}{more}")
    if not full and len(lines) > MESSAGE_LIMIT:
        hidden = len(lines) - MESSAGE_LIMIT
        lines = [*lines[:MESSAGE_LIMIT], f"+{hidden} more; fix these and run again"]
    return lines


def require_valid(errors):
    if errors:
        raise ValueError("\nerror: ".join(condense(errors)))


def inherit(plan, brief):
    timing = brief["time"]
    schedule = obj(plan.setdefault("schedule", {}), "schedule")
    if "week" in schedule and "hoursPerDay" in schedule:
        raise ValueError("draft schedule: use week for a custom rhythm or hoursPerDay for automatic planning")
    if "week" not in schedule:
        schedule.setdefault("hoursPerDay", timing["days"])
    for field in ("when", "startDate", "breaks"):
        if field in timing:
            schedule.setdefault(field, timing[field])
    if brief.get("language", "en") != "en":
        plan.setdefault("language", brief["language"])
    if "theme" in brief["output"]:
        plan.setdefault("theme", brief["output"]["theme"])
    learner = obj(plan.setdefault("learner", {}), "learner")
    learner.setdefault("background", brief["start"]["background"])
    learner.setdefault("outcome", brief["goal"]["outcome"])
    learner.setdefault("hoursPerWeek", timing["hoursPerWeek"])
    if brief.get("deadline", "none") != "none":
        learner.setdefault("deadline", brief["deadline"])


def sibling(folder, ref):
    if not isinstance(ref, str) or not re.fullmatch(r"[\w-]+/[\w-]+", ref):
        raise ValueError("expected sibling-folder/id")
    slug, key = ref.split("/")
    source = folder.parent / slug
    if source.resolve().parent != folder.parent or source.resolve() == folder:
        raise ValueError(f"invalid sibling source '{slug}'")
    return source, key


def source_topic(folder, ref, sources):
    source, key = sibling(folder, ref)
    if source not in sources:
        data = read(source / "roadmap.json")
        require_valid(schema_check.check(data))
        require_valid(planner.reference_errors(data))
        sources[source] = {t["id"]: t for t in data["topics"]}
    if key not in sources[source]:
        raise ValueError(f"unknown source topic '{ref}'")
    return sources[source][key]


def resource(value, folder, registries):
    if isinstance(value, dict) and "ref" not in value:
        return value
    overrides = value.copy() if isinstance(value, dict) else {"ref": value}
    key = overrides.pop("ref")
    source = folder
    if isinstance(key, str) and "/" in key:
        source, key = sibling(folder, key)
    if source not in registries:
        path = source / "resources.json"
        registries[source] = read(path) if path.exists() else {}
    registry = registries[source]
    if not isinstance(key, str) or key not in registry:
        raise ValueError(f"unknown resource '{key}'")
    return {**obj(registry[key], key), **overrides}


def expand(folder, brief):
    plan = read(folder / "draft.json")
    plan.setdefault("schemaVersion", 1)
    inherit(plan, brief)
    if "topics" in plan:
        raise ValueError("draft.json: nest topics inside phases")
    registries = {}
    sources = {}
    plan["topics"] = []
    for phase in items(plan.get("phases"), "phases"):
        obj(phase, "phase")
        pid = phase.get("id")
        for raw in items(phase.pop("topics", []), f"phase {pid} topics"):
            if isinstance(raw, str):
                raw = {"from": raw}
            obj(raw, f"phase {pid} topic")
            for short, full in (("needs", "prerequisites"), ("done", "doneWhen")):
                if short in raw:
                    if full in raw:
                        raise ValueError(f"phase {pid}: use only one of {short} and {full}")
                    raw[full] = raw.pop(short)
            if "phase" in raw:
                raise ValueError(f"phase {pid}: topics inherit phase automatically")
            base = source_topic(folder, raw.pop("from"), sources) if "from" in raw else {}
            topic = {**base, **raw, "phase": pid}
            for field in raw:
                if raw[field] is None and field in base:
                    del topic[field]
            if "resources" in topic:
                values = items(topic["resources"], f"topic {topic.get('id')} resources")
                topic["resources"] = [resource(v, folder, registries) for v in values]
            plan["topics"].append(topic)
    return plan


def inspect(plan, args):
    if args.fields:
        return {k: plan.get(k) for k in args.fields}
    if args.dependencies:
        return adjustments.dependencies(plan, args.dependencies)
    if args.search:
        needle = args.search.casefold()
        return [
            [item["id"], item["title"], item.get("phase", item.get("track"))]
            for group in ("phases", "topics")
            for item in plan[group]
            if needle in item["title"].casefold() or needle in item["id"].casefold()
        ]
    if args.summary:
        errors, _, result = planner.run(plan, None, replan=True)
        require_valid(errors)
        return {
            "summary": planner.summary(plan, result, compact=True),
            "deadline": plan.get("learner", {}).get("deadline"),
            "warnings": result["forecastWarnings"],
        }
    if args.topic:
        for topic in plan["topics"]:
            if topic["id"] == args.topic:
                return topic
        raise ValueError(f"unknown topic '{args.topic}'")
    if args.week:
        return planner.planned_week(plan)
    if args.resources:
        return list(links(plan).values())
    if args.phase:
        for phase in plan["phases"]:
            if phase["id"] == args.phase:
                return {**phase, "topics": [t for t in plan["topics"] if t["phase"] == args.phase]}
        raise ValueError(f"unknown phase '{args.phase}'")
    return [
        [p["id"], p["track"], p["title"], [t["id"] for t in plan["topics"] if t["phase"] == p["id"]]]
        for p in plan["phases"]
    ]


def links(plan):
    """One confirmation per URL and exact set of titles, regardless of topic notes."""
    groups = {}
    for entry in [*plan.get("goals", []), *(r for t in plan["topics"] for r in t.get("resources", []))]:
        if "url" in entry:
            groups.setdefault(entry["url"], set()).add(entry["title"])
    result = {}
    for url, titles in groups.items():
        pair = [url, sorted(titles)]
        key = hashlib.sha256(json.dumps(pair).encode()).hexdigest()[:16]
        result[key] = pair
    return result


def link_cache(folder):
    path = folder.parent / ".roadmap-verified.json"
    cache = read(path) if path.exists() else {}
    now = int(time.time())
    cache = {k: v for k, v in cache.items() if type(v) is int and 0 <= now - v < 30 * 86400}
    return path, cache


def verify(plan, folder, args):
    path, cache = link_cache(folder)
    current = links(plan)
    if args.confirm:
        unknown = set(args.confirm) - current.keys()
        if unknown:
            raise ValueError(f"unknown confirmation: {', '.join(sorted(unknown))}")
        cache.update(dict.fromkeys(args.confirm, int(time.time())))
        write(path, cache)
        return
    for key, pair in current.items():
        if args.refresh or key not in cache:
            print(json.dumps([key, *pair], ensure_ascii=False, separators=(",", ":")))


def compile_plan(plan, brief, folder, args):
    output = folder / "roadmap.json"
    if args.keep_months and (folder / "draft.json").exists() and output.exists():
        previous = read(output)
        require_valid(schema_check.check(previous))
        months = {p["id"]: p["months"] for p in previous["phases"] if "months" in p}
        for phase in plan["phases"]:
            if isinstance(phase.get("id"), str) and phase["id"] in months:
                phase.setdefault("months", months[phase["id"]])
    if args.batch:
        require_valid(schema_check.check(plan))
        require_valid(planner.reference_errors(plan, partial=True))
        if brief is not None:
            require_valid(planner.brief_errors(brief, plan))
        return
    errors, warnings, result = planner.run(plan, brief, replan=not args.keep_months)
    require_valid(errors)
    if args.command == "check" and args.out and result["days"] is None:
        require_valid(
            [
                "cannot deliver an incomplete schedule",
                *planner.schedule_warnings(plan, result["roadmap"]["schedule"]["week"]),
                *result["forecastWarnings"],
            ]
        )
    args.result = result
    if args.command != "import" and not args.rekey:
        problem = baseline.key_error(baseline.load(folder), {"key": migrations.effective_key(plan)})
        require_valid([problem] if problem else [])
    if args.command == "check" and args.out and not args.accept_progress_change:
        previous = baseline.load(folder)
        if previous and previous["key"] == migrations.effective_key(plan):
            require_valid(baseline.progress_warnings(previous, baseline.snapshot(plan)))
    if args.command == "import":
        target = args.destination.resolve()
        if target.exists():
            raise ValueError("import requires a new destination folder")
        if "hoursPerDay" in plan["schedule"]:
            plan["schedule"].pop("week", None)
        if not args.keep_months:
            for phase in plan["phases"]:
                phase.pop("months", None)
        if brief is not None:
            # Older compiled plans can leave the deadline and learner context in the brief.
            inherit(plan, brief)
        plan.pop("$schema", None)
        require_valid(schema_check.check(plan))
        target.mkdir(parents=True)
        write(target / "roadmap.json", plan)
    elif args.command == "compile":
        write(output, result["roadmap"])
    elif args.out:
        target = args.out.resolve()
        if target == output.resolve() or target in [
            (folder / name).resolve() for name in ("brief.json", "draft.json", "resources.json")
        ]:
            raise ValueError("choose a separate output file to preserve the source")
        target.parent.mkdir(parents=True, exist_ok=True)
        write(target, result["roadmap"])
    report(plan, folder, warnings, args, draft=brief is not None and (folder / "draft.json").exists())


def pending_links(plan, folder):
    resources = links(plan)
    if not resources:
        return []
    try:
        _, cache = link_cache(folder)
    except (ValueError, OSError) as error:
        print(f"warning: cannot read link cache: {error}", file=sys.stderr)
        cache = {}
    return [(key, *pair) for key, pair in resources.items() if key not in cache]


def report(plan, folder, warnings, args, draft=False):
    """Print what the agent needs after an edit: new warnings and links only, unless --full."""
    if args.quiet:
        baseline.seed(folder, plan)
        return
    links_now = pending_links(plan, folder)
    old = baseline.load(folder)
    previous = old if old and old["reported"] and not args.full else None
    headline = planner.summary(plan, args.result, compact=True)
    months = {p: list(m) for p, m in args.result["months"].items()}
    state = baseline.snapshot(plan, warnings, [key for key, *_ in links_now], months, headline)
    guards = baseline.progress_warnings(old, state)
    if getattr(args, "accept_progress_change", False) or (args.rekey and old and old["key"] != state["key"]):
        guards = []
    if guards:
        # Keep comparing against the pre-edit positions even after another check or failed build.
        state["protected"] = old.get("protected", old["topics"])
    seen = set(previous["warnings"]).difference(args.result["forecastWarnings"]) if previous else set()
    for warning in condense([*guards, *(w for w in warnings if w not in seen)], full=args.full):
        print(f"warning: {warning}", file=sys.stderr)
    if args.no_summary:
        return
    print(headline if previous or args.compact else planner.summary(plan, args.result))
    if previous:
        print(baseline.changes(previous, state))
        unchanged = sum(1 for w in warnings if w in seen)
        if unchanged:
            print(f"{unchanged} earlier warning{'s' * (unchanged != 1)} unchanged (--full lists them)")
    known = set(previous["links"]) if previous else set()
    new = [row for row in links_now if row[0] not in known]
    if links_now:
        older = len(links_now) - len(new)
        suffix = f"; {older} earlier still pending, `verify <folder>` lists all" if older else ""
        print(f"Links pending review ({len(new)} new{suffix})" if previous else f"Links pending review ({len(new)})")
        for key, url, titles in new:
            print(f"  {key}  {', '.join(titles)} — {url}")
    if args.command == "import":
        return
    upgrades = migrations.pending(plan) if not draft else ["convert the legacy draft"]
    if upgrades or (folder / "brief.json").exists():
        print("note: this folder uses an older format; `migrate <folder> --dry-run` shows the upgrade")
    baseline.save(folder, state)


def migrate_folder(folder, args):
    """Upgrade a folder in place to a standalone, current roadmap.json. The old files go to .backup/."""
    source, draft, brief_file = folder / "roadmap.json", folder / "draft.json", folder / "brief.json"
    brief = None
    if brief_file.exists():
        brief = read(brief_file)
        require_valid(schema_check.check(brief, schema_check.load_schema("brief")))
    if draft.exists():
        if brief is None:
            raise ValueError(f"{draft} needs its brief.json to be converted")
        plan = expand(folder, brief)
        notes = ["converted the legacy draft.json and brief.json into a standalone roadmap.json"]
    elif source.exists():
        plan = read(source)
        notes = []
    else:
        raise ValueError(f"{folder}: no roadmap.json or draft.json to migrate")
    notes += migrations.migrate(plan)
    if brief is not None and not draft.exists():
        before = json.dumps(plan, sort_keys=True)
        inherit(plan, brief)
        changed = json.dumps(plan, sort_keys=True) != before
        notes.append(
            "folded brief.json into learner and schedule; updates now edit roadmap.json alone"
            if changed
            else "retired brief.json (the roadmap already holds its details); updates now edit roadmap.json alone"
        )
    if not notes:
        print(f"{folder.name}: up to date (schemaVersion {migrations.LATEST})")
        return
    errors, _, _ = planner.run(plan, None)
    require_valid([f"after migration: {e}" for e in errors])
    for note in notes:
        print(f"- {note}")
    if args.dry_run:
        print("dry run: nothing written")
        return
    backup = folder / ".backup" / time.strftime("%Y%m%d-%H%M%S")
    backup.mkdir(parents=True, exist_ok=False)
    if source.exists():
        shutil.copy2(source, backup / source.name)
    write(source, plan)
    for retired in (draft, brief_file):
        if retired.exists():
            retired.replace(backup / retired.name)
    baseline.seed(folder, plan)
    print(f"{source}: migrated; the previous files are in {backup.relative_to(folder)}/")


def line_spans(text, fields=None, offsets=None):
    """Index source ranges. Optional value offsets let adjust preserve untouched formatting."""
    decoder = json.JSONDecoder()
    newlines = [i for i, c in enumerate(text) if c == "\n"]

    def line(offset):
        return bisect_right(newlines, offset - 1) + 1

    def skip(i):
        while i < len(text) and text[i] in " \t\r\n":
            i += 1
        return i

    spans = {"phases": {}, "topics": {}}
    i = skip(0)
    if text[i : i + 1] != "{":
        raise ValueError("roadmap.json: expected an object")
    i = skip(i + 1)
    while i < len(text) and text[i] != "}":
        first = i
        name, i = decoder.raw_decode(text, i)
        i = skip(skip(i) + 1)  # the colon
        start = i
        if name in spans and text[i] == "[":
            i = skip(i + 1)
            while text[i] != "]":
                value, end = decoder.raw_decode(text, i)
                if isinstance(value, dict) and isinstance(value.get("id"), str):
                    spans[name][value["id"]] = [line(i), line(end - 1)]
                    if offsets is not None:
                        offsets[name, value["id"]] = (i, end)
                i = skip(end)
                if text[i] == ",":
                    i = skip(i + 1)
            i += 1
        else:
            _, i = decoder.raw_decode(text, i)
        if fields is not None:
            fields[name] = [line(first), line(i - 1)]
        if offsets is not None:
            offsets[name] = (start, i)
        i = skip(i)
        if text[i] == ",":
            i = skip(i + 1)
    return spans


def lines(folder, args, plan):
    fields = {}
    spans = line_spans((folder / "roadmap.json").read_text(encoding="utf-8"), fields)
    if args.fields:
        return {k: fields.get(k) for k in args.fields}
    if args.topic:
        if args.topic not in spans["topics"]:
            raise ValueError(f"unknown topic '{args.topic}'")
        return spans["topics"][args.topic]
    if args.phase:
        if args.phase not in spans["phases"]:
            raise ValueError(f"unknown phase '{args.phase}'")
        ids = [t["id"] for t in plan["topics"] if t.get("phase") == args.phase]
        return {"phase": spans["phases"][args.phase], "topics": {i: spans["topics"][i] for i in ids}}
    return spans


def edited_text(text, old, new):
    """Apply only the changed top-level values or topic. Verify the resulting JSON before saving."""
    offsets = {}
    line_spans(text, offsets=offsets)
    edits = []

    def compact(value):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)

    for key, value in new.items():
        if old.get(key) == value:
            continue
        if key == "topics":
            for before, after in zip(old[key], value):
                if before != after:
                    edits.append((*offsets[key, before["id"]], compact(after)))
        elif key in old:
            edits.append((*offsets[key], compact(value)))
        else:
            end = len(text.rstrip()[:-1].rstrip())
            edits.append((end, end, ",\n  " + compact(key) + ":" + compact(value)))
    for start, end, replacement in sorted(edits, reverse=True):
        text = text[:start] + replacement + text[end:]
    if json.loads(text, object_pairs_hook=unique_object) != new:
        raise ValueError("could not preserve source structure")
    return text


def change_plan(folder, plan, args):
    source = folder / "roadmap.json"
    if args.as_of and not args.progress:
        raise ValueError("--as-of requires --progress")
    require_valid(planner.reference_errors(plan))
    backup = read(args.progress) if args.progress else None

    def impact(data, result):
        if backup is not None:
            return adjustments.forecast(data, backup, args.as_of)
        return planner.summary(data, result, compact=True)

    if args.command == "replan":  # read-only, so saved-progress guards do not apply
        print(json.dumps(impact(plan, None), ensure_ascii=False))
        return
    state = baseline.load(folder)
    snapshot = baseline.snapshot(plan)
    problem = baseline.key_error(state, snapshot)
    require_valid([problem] if problem else [])
    require_valid(baseline.progress_warnings(state, snapshot))
    new = adjustments.adjust(plan, args)
    errors, warnings, result = planner.run(new, None, replan=True)
    require_valid(errors)
    if result["days"] is None:
        require_valid(["cannot save an incomplete schedule", *warnings])
    # Presentation changes have identical timing. Avoid re-simulating the original plan.
    before = result
    if backup is None and (new["schedule"] != plan["schedule"] or new["topics"] != plan["topics"]):
        _, _, before = planner.run(plan, None, replan=True)
    report = {
        "changed": [k for k in new if new[k] != plan.get(k)],
        "before": impact(plan, before) if before or backup is not None else "invalid schedule",
        "after": impact(new, result),
    }
    if args.theme:
        report["theme"] = [plan.get("theme", {}).get("preset", "precision"), args.theme]
    if args.deadline:
        report["deadline"] = [plan.get("learner", {}).get("deadline"), args.deadline]
    if report["before"] == report["after"]:
        report["unchangedForecast"] = report.pop("after")
        del report["before"]
    for warning in condense(warnings):
        print(f"warning: full plan: {warning}", file=sys.stderr)
    if not args.dry_run and plan != new:
        text = source.read_bytes().decode("utf-8")
        if json.loads(text, object_pairs_hook=unique_object) != plan:
            raise ValueError("source changed during adjustment, retry")
        updated = edited_text(text, plan, new)
        parent = folder / ".backup"
        parent.mkdir(exist_ok=True)
        dest = Path(mkdtemp(prefix=time.strftime("%Y%m%d-%H%M%S-"), dir=parent)) / source.name
        shutil.copy2(source, dest)
        baseline.seed(folder, plan)
        write_text(source, updated)
        report["backup"] = str(dest.relative_to(folder))
    report["saved"] = not args.dry_run and plan != new
    print(json.dumps(report, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--quiet", action="store_true")
    common.add_argument("--no-summary", action="store_true")
    common.add_argument("--compact", action="store_true")
    common.add_argument("--keep-months", action="store_true")
    common.add_argument("--full", action="store_true", help="report every warning and pending link")
    common.add_argument("--rekey", action="store_true", help="accept a changed progress key")
    common.add_argument("folder", type=Path)
    compiler = commands.add_parser("compile", parents=[common])
    compiler.add_argument("--batch", action="store_true")
    check = commands.add_parser("check", parents=[common])
    check.add_argument("--accept-progress-change", action="store_true")
    mode = check.add_mutually_exclusive_group()
    mode.add_argument("--batch", action="store_true")
    mode.add_argument("--out", type=Path)
    importer = commands.add_parser("import", parents=[common])
    importer.add_argument("destination", type=Path)
    importer.set_defaults(batch=False)
    view = commands.add_parser("inspect")
    select = view.add_mutually_exclusive_group()
    select.add_argument("--fields", nargs="+", choices=list(schema_check.load_schema()["properties"]))
    select.add_argument("--summary", action="store_true")
    select.add_argument("--dependencies")
    select.add_argument("--search")
    select.add_argument("--phase")
    select.add_argument("--topic")
    select.add_argument("--resources", action="store_true")
    select.add_argument("--week", action="store_true")
    select.add_argument("--registry", action="store_true")
    view.add_argument("--lines", action="store_true", help="where phases and topics sit in roadmap.json")
    verification = commands.add_parser("verify")
    mode = verification.add_mutually_exclusive_group()
    mode.add_argument("--confirm", nargs="+")
    mode.add_argument("--refresh", action="store_true")
    migration = commands.add_parser("migrate")
    migration.add_argument("--dry-run", action="store_true")
    adjust = commands.add_parser("adjust")
    adjust.add_argument("--hours", type=float)
    adjust.add_argument("--deadline")
    adjust.add_argument("--break", dest="pause", nargs=2)
    adjust.add_argument("--theme")
    adjust.add_argument("--optional")
    adjust.add_argument("--dry-run", action="store_true")
    replan = commands.add_parser("replan")
    for command in (adjust, replan):
        command.add_argument("--progress", type=Path, required=command is replan)
        command.add_argument("--as-of")
    for command in (view, verification, migration, adjust, replan):
        command.add_argument("folder", type=Path)
    args = parser.parse_args()
    folder = args.folder.resolve()
    if folder.is_file():
        folder = folder.parent
    if args.command == "check" and args.accept_progress_change and (args.quiet or args.batch or args.no_summary):
        raise ValueError("accept progress changes with a full check")
    if args.command == "inspect" and args.registry and not args.lines:
        registry = read(folder / "resources.json")
        print(json.dumps({k: obj(v, k).get("title") for k, v in registry.items()}, ensure_ascii=False))
        return
    if args.command == "migrate":
        migrate_folder(folder, args)
        return
    draft = (folder / "draft.json").exists()
    if (
        args.command == "inspect"
        and args.lines
        and (draft or args.week or args.resources or args.registry or args.summary or args.search or args.dependencies)
    ):
        raise ValueError("--lines locates fields, phases and topics in a standalone roadmap.json")
    if args.command in ("adjust", "replan") and (draft or (folder / "brief.json").exists()):
        raise ValueError("migrate the legacy folder before adjusting it")
    brief_file = folder / "brief.json"
    roadmap_file = folder / "roadmap.json"
    if args.command == "check" and not args.out and not draft and not roadmap_file.exists() and brief_file.exists():
        require_valid(schema_check.check(read(brief_file), schema_check.load_schema("brief")))
        if not args.quiet and not args.no_summary:
            print(f"{brief_file}: valid (brief schema)")
        return
    brief = None
    if draft or args.command == "compile":
        brief = read(brief_file)
        require_valid(schema_check.check(brief, schema_check.load_schema("brief")))
        plan = expand(folder, brief)
    else:
        plan = read(roadmap_file)
        problem = migrations.version_problem(plan)
        if problem:
            raise ValueError(problem)
        if args.command in ("check", "import") and brief_file.exists():
            brief = read(brief_file)
    if args.command in ("check", "compile", "import"):
        compile_plan(plan, brief, folder, args)
        return
    require_valid(schema_check.check(plan))
    if args.command in ("adjust", "replan"):
        change_plan(folder, plan, args)
    elif args.command == "inspect":
        if args.lines:
            baseline.seed(folder, plan)
        print(
            json.dumps(
                lines(folder, args, plan) if args.lines else inspect(plan, args),
                ensure_ascii=False,
                separators=(",", ":"),
            )
        )
    else:
        verify(plan, folder, args)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        sys.exit(f"error: {error}")
