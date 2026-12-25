#!/usr/bin/env python3
"""Check a roadmap (and the brief it was made from), then plan its months.

    python3 build_roadmap.py roadmap.json [--brief brief.json] [--emit-json out.json] [--replan] [--quiet]

Checks, in order:
  1. the roadmap matches references/roadmap.schema.json exactly (schema_check.py);
  2. the rules a schema cannot express: ids that refer to each other, prerequisite cycles,
     track-kind limits, one checkpoint per phase (the same rules as ui-kit/integration/check.mjs);
  3. with --brief: the brief matches its schema, and the roadmap agrees with it.

Then it plans the core path day by day from the weekly rhythm, skipping breaks, and gives every
phase its months. Months already set are kept unless --replan is passed. Daily availability always
takes priority over a previously generated week. --emit-json writes the roadmap back with `months` on every phase
and `schedule.week`; it may be the input file itself.

Exit 1 on any error (nothing is written); warnings never stop it. Standard library only.
The skill's CLI (scripts/roadmap.mjs) runs this; you rarely need to call it yourself.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import schema_check  # noqa: E402

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
MONTH_DAYS = 30.44
KIND_LIMITS = (("foundation", 1), ("fundamentals", 1), ("practice", 1), ("main", 4))
KIND_ORDER = {"foundation": 0, "main": 1, "fundamentals": 2, "practice": 3}
STUDY_RUN_MAX = 3  # learn/study topics in a row before a warning


def is_core(t: dict, phase: dict) -> bool:
    return t.get("tier", "advanced" if phase.get("advanced") else "core") == "core"


def topics_by_phase(d):
    grouped = {}
    for topic in d["topics"]:
        grouped.setdefault(topic["phase"], []).append(topic)
    return grouped


# ---------------------------------------------------------------- checks
def reference_errors(d: dict, *, partial: bool = False) -> list[str]:
    """Rules a schema cannot express. Keep in step with referenceErrors() in ui-kit/integration/check.mjs."""
    errs: list[str] = []

    def ids(items, what):
        seen = set()
        for x in items or []:
            if x["id"] in seen:
                errs.append(f"duplicate {what} id '{x['id']}'")
            seen.add(x["id"])
        return seen

    tracks, phases, topics, goals = (
        ids(d["tracks"], "track"),
        ids(d["phases"], "phase"),
        ids(d["topics"], "topic"),
        ids(d.get("goals"), "goal"),
    )
    kinds = [t["kind"] for t in d["tracks"]]
    for k, mx in KIND_LIMITS:
        if kinds.count(k) > mx:
            errs.append(f"at most {mx} track(s) of kind '{k}' (found {kinds.count(k)})")
    if "main" not in kinds:
        errs.append("at least one track of kind 'main' is needed")
    for p in d["phases"]:
        if p["track"] not in tracks:
            errs.append(f"phase '{p['id']}': unknown track '{p['track']}'")
        if p.get("months") and p["months"][0] > p["months"][1]:
            errs.append(f"phase '{p['id']}': months must be [start, end] with 1 <= start <= end")
        for g in p.get("goals", []):
            if g not in goals:
                errs.append(f"phase '{p['id']}': unknown goal '{g}'")
    for t in d["topics"]:
        if t["phase"] not in phases:
            errs.append(f"topic '{t['id']}': unknown phase '{t['phase']}'")
        for k in ("prerequisites", "usedBy"):
            for x in t.get(k, []):
                if not partial and x not in topics:
                    errs.append(f"topic '{t['id']}': {k} names unknown topic '{x}'")
                if x == t["id"]:
                    errs.append(f"topic '{t['id']}': lists itself in {k}")
        for g in t.get("goals", []):
            if g not in goals:
                errs.append(f"topic '{t['id']}': unknown goal '{g}'")
    groups = topics_by_phase(d)
    for p in d["phases"]:
        own = groups.get(p["id"], [])
        if not partial and not any(t["kind"] != "checkpoint" for t in own):
            errs.append(f"phase '{p['id']}': has no topics")
        if sum(t["kind"] == "checkpoint" for t in own) > 1:
            errs.append(f"phase '{p['id']}': at most one checkpoint")

    pre = {t["id"]: t.get("prerequisites", []) for t in d["topics"]}
    state: dict[str, int] = {}

    def visit(n, path) -> bool:  # True when a cycle was found (only the first is reported)
        if state.get(n) == 2:
            return False
        if state.get(n) == 1:
            errs.append("prerequisite cycle: " + " -> ".join(path[path.index(n) :] + [n]))
            return True
        state[n] = 1
        if any(x in pre and visit(x, path + [n]) for x in pre.get(n, [])):
            return True
        state[n] = 2
        return False

    any(visit(n, []) for n in pre)
    for g in d.get("goals", []):
        for r in g.get("requirements", []):
            for x in r["topics"]:
                if not partial and x not in topics:
                    errs.append(f"goal '{g['id']}': requirement '{r['label']}' names unknown topic '{x}'")
    if d.get("primaryGoal") and d["primaryGoal"] not in goals:
        errs.append(f"primaryGoal '{d['primaryGoal']}' is not a goal id")
    for m in d.get("milestones", []):
        for x in m["afterPhases"]:
            if x not in phases:
                errs.append(f"milestone '{m['label']}': unknown phase '{x}'")
    for b in d["schedule"].get("breaks", []):
        if b["to"] < b["from"]:
            errs.append(
                f"schedule.breaks: '{b.get('label', b['from'])}' ends ({b['to']}) before it starts ({b['from']})"
            )
    return errs


def content_warnings(d: dict) -> list[str]:
    """Things that pass the checks but make a weaker plan."""
    out: list[str] = []
    phase = {p["id"]: p for p in d["phases"]}
    for t in d["topics"]:
        if t["kind"] == "checkpoint":
            continue
        if t["hours"] > 40:
            out.append(f"topic '{t['id']}': {t['hours']} h is long; split topics over ~30 h")
        if not t.get("resources"):
            out.append(f"topic '{t['id']}': no resources")
    groups = topics_by_phase(d)
    for p in d["phases"]:
        # study and practice should alternate in list order (the path map and the planner follow it)
        run: list[str] = []
        for t in groups[p["id"]] + [{"kind": "build", "tier": "core"}]:
            if t["kind"] == "checkpoint" or not is_core(t, phase[p["id"]]):
                continue
            if t["kind"] in ("learn", "study"):
                run.append(t["id"])
                continue
            if len(run) >= STUDY_RUN_MAX:
                out.append(
                    f"phase '{p['id']}': {len(run)} study topics in a row ({', '.join(run)}); "
                    "put a build topic between them so study and practice alternate"
                )
            run = []
    sch = d["schedule"]
    for b in sch.get("breaks", []):
        if sch.get("startDate") and b["from"] <= b["to"] < sch["startDate"]:
            out.append(
                f"schedule.breaks: '{b.get('label', b['from'])}' is over before the plan starts ({sch['startDate']})"
            )
    return out


def brief_errors(b: dict, d: dict) -> list[str]:
    """The brief matches its schema, and the roadmap agrees with what it asked for."""
    errs = [f"brief schema: {e}" for e in schema_check.check(b, schema_check.load_schema("brief"))]
    if errs:
        return errs
    t, sch = b["time"], d["schedule"]
    days = {k: float(v) for k, v in t["days"].items() if v > 0}
    if abs(sum(days.values()) - t["hoursPerWeek"]) > 0.01:
        errs.append(
            f"brief: time.days add up to {sum(days.values()):g} h, but time.hoursPerWeek is {t['hoursPerWeek']:g}"
        )
    planned = day_hours(sch)
    if {k: round(v, 2) for k, v in planned.items()} != {k: round(v, 2) for k, v in days.items()}:
        errs.append(f"roadmap schedule ({_days(planned)}) differs from brief time.days ({_days(days)})")
    for key in ("when", "startDate", "breaks"):
        if (t.get(key) or None) != (sch.get(key) or None):
            errs.append(f"roadmap schedule.{key} differs from brief time.{key}")
    if b.get("language", "en") != d.get("language", "en"):
        errs.append(
            f"roadmap language '{d.get('language', 'en')}' differs from brief language '{b.get('language', 'en')}'"
        )
    if "theme" in b["output"] and b["output"]["theme"] != d.get("theme"):
        errs.append("roadmap theme differs from brief output.theme")
    kinds = {tr["kind"] for tr in d["tracks"]}
    for k, on in (b.get("shape", {}).get("tracks") or {}).items():
        if on != (k in kinds):
            errs.append(
                f"brief shape.tracks.{k} is {str(on).lower()}, but the roadmap {'has no' if on else 'has a'} {k} track"
            )
    return errs


def brief_warnings(b: dict, d: dict) -> list[str]:
    out = []
    gtype = b["goal"]["type"]
    if gtype == "career" and not d.get("goals"):
        out.append("brief goal.type is career, but the roadmap has no goals (role cards)")
    if gtype == "exam" and not d.get("milestones"):
        out.append("brief goal.type is exam, but the roadmap has no milestone for the exam")
    return out


def forecast(d, brief, days, weekly):
    learner = d.get("learner", {})
    start = d["schedule"].get("startDate")
    warnings = []
    budget = learner.get("hoursPerWeek")
    if budget and not math.isclose(weekly, budget, abs_tol=0.005):
        warnings.append(f"scheduled {weekly:g} h/week differs from learner.hoursPerWeek ({budget:g})")
    if days is None:
        return None, [*warnings, "core work still remains after 5000 days. Check lanes and available hours."]
    finish = date.fromisoformat(start) + timedelta(days=days - 1) if start and days else None
    deadlines = dict.fromkeys([learner.get("deadline"), (brief or {}).get("deadline")])
    for value in deadlines:
        if not value or value.strip().lower() in ("none", "no deadline"):
            continue
        try:
            deadline = date.fromisoformat(value)
            if deadline.isoformat() != value:
                raise ValueError
        except ValueError:
            warnings.append(f"cannot check deadline '{value}'. Use YYYY-MM-DD for automatic comparison.")
            continue
        if not start:
            warnings.append(f"set schedule.startDate to check the deadline {deadline}")
        elif finish and finish > deadline:
            late = (finish - deadline).days
            unit = "day" if late == 1 else "days"
            warnings.append(
                f"core finishes {finish}, {late} {unit} after the deadline {deadline}. "
                "Cut scope, add hours or move the date."
            )
    return finish, warnings


def planned_week(d):
    schedule = d["schedule"]
    return auto_week(d) if "hoursPerDay" in schedule else schedule["week"]


def day_hours(sch: dict) -> dict[str, float]:
    if "hoursPerDay" in sch:
        return {k: float(v) for k, v in sch["hoursPerDay"].items() if v > 0}
    return {k: sum(s["hours"] for s in v) for k, v in (sch.get("week") or {}).items() if v}


def _days(h: dict) -> str:
    return ", ".join(f"{k} {v:g}" for k, v in sorted(h.items(), key=lambda kv: DAYS.index(kv[0]))) or "none"


# ---------------------------------------------------------------- weekly rhythm
def auto_week(d: dict) -> dict:
    """Turn hours per day into lane sessions: whole days per lane, long main days as build blocks."""
    sch = d["schedule"]
    per_day = {k: float(v) for k, v in sch["hoursPerDay"].items() if v > 0}
    kinds = [t["kind"] for t in d["tracks"]]
    wu = sch.get("writeUp")
    week: dict[str, list] = {k: [] for k in DAYS}
    # the write-up takes its hours from its day (default: the last study day of the week)
    if wu and wu.get("hours", 0) > 0 and per_day:
        wday = wu.get("day") or [k for k in DAYS if k in per_day][-1]
        if per_day.get(wday, 0) >= wu["hours"]:
            week[wday].append({"lane": "write", "hours": wu["hours"], "label": "Write-up"})
            per_day[wday] -= wu["hours"]
    share = {
        "main": 0.45,
        "second": 0.2 if kinds.count("main") > 1 else 0.0,
        "fundamentals": 0.2 if "fundamentals" in kinds else 0.0,
        "practice": 0.15 if "practice" in kinds else 0.0,
    }
    total, parts = sum(per_day.values()), sum(share.values())
    budget = {k: total * v / parts for k, v in share.items() if v > 0}
    for day in sorted((k for k in per_day if per_day[k] > 0), key=lambda k: (-per_day[k], DAYS.index(k))):
        lane = max(budget, key=lambda k: (budget[k], k == "main"))
        h = per_day[day]
        budget[lane] -= h
        prefer, label = {
            "main": ("build", "Long build block") if h >= 3 else ("learn", "Reading and exercises"),
            "second": ("build", "Build session"),
            "fundamentals": ("any", "Fundamentals"),
            "practice": ("any", "Practice"),
        }[lane]
        week[day].insert(0, {"lane": lane, "hours": h, "label": label, "prefer": prefer})
    return {k: v for k, v in week.items() if v}


# ---------------------------------------------------------------- planner
def simulate(d: dict, week: dict, months: dict, gated: bool):
    """Return first and last day by phase, elapsed days and whether the core work finished.

    Lanes: `main` works on the earliest open foundation/main phase, `second` on an open phase of
    another track (gated: only once its planned start month has come), `fundamentals` and
    `practice` on their own tracks. A topic waits for its prerequisites; a session prefers topics
    of its `prefer` kind.
    """
    tracks = {t["id"]: t["kind"] for t in d["tracks"]}
    phases = {p["id"]: p for p in d["phases"] if not p.get("advanced")}
    by_id = {t["id"]: t for t in d["topics"]}
    # Ordered dictionaries preserve phase/topic priority and let completed work drop out in O(1).
    order = sorted(phases, key=months.get) if gated else phases
    topics = {pid: {} for pid in order}
    remaining = {}
    for tid, t in by_id.items():
        pid = t["phase"]
        if pid in phases and t["kind"] != "checkpoint" and is_core(t, phases[pid]) and t["hours"] > 1e-6:
            topics[pid][tid] = t
            remaining[tid] = t["hours"]

    main = {}
    independent = {"fundamentals": {}, "practice": {}}
    for pid, pool in topics.items():
        track = phases[pid]["track"]
        lane = tracks[track]
        if lane in independent:
            independent[lane].update(pool)
        elif pool:
            main[pid] = track

    def prerequisite(t):
        return next((by_id[x] for x in t.get("prerequisites", []) if x in remaining), None)

    def pick(lane, kind, month):
        pool = independent.get(lane)
        if not pool:
            if not main:
                return None
            pid = next(iter(main))
            if lane == "second":
                other = next((p for p in main if main[p] != main[pid] and (not gated or months[p][0] <= month)), None)
                if other:
                    pid = other
                elif kind == "any":
                    kind = "build"
            pool = topics[pid]

        ready = None
        for t in pool.values():
            if prerequisite(t):
                continue
            if kind in ("any", t["kind"]) or (kind == "learn" and t["kind"] == "study"):
                return t
            ready = ready or t
        if ready:
            return ready
        # Every topic is blocked. Follow the first chain across tracks (cycles already rejected).
        t = next(iter(pool.values()))
        while parent := prerequisite(t):
            t = parent
        return t

    sch = d["schedule"]
    start = date.fromisoformat(sch["startDate"]) if sch.get("startDate") else date(2027, 1, 4)  # a Monday
    off = [(date.fromisoformat(b["from"]), date.fromisoformat(b["to"])) for b in sch.get("breaks", [])]
    first, last = {}, {}
    day = 0
    while day < 5000 and remaining:
        dt = start + timedelta(days=day)
        month = 1 + math.floor(day / MONTH_DAYS)
        if any(a <= dt <= b for a, b in off):
            day += 1
            continue
        for s in week.get(DAYS[dt.weekday()], []):
            lane = s["lane"]
            if lane == "write":
                continue
            h = s["hours"]
            while h > 1e-6:
                t = pick(lane, s.get("prefer", "any"), month)
                if not t:
                    break
                tid, pid = t["id"], t["phase"]
                first.setdefault(pid, day)
                x = min(h, remaining[tid])
                h -= x
                remaining[tid] -= x
                if remaining[tid] <= 1e-6:
                    del remaining[tid], topics[pid][tid]
                    own_lane = tracks[phases[pid]["track"]]
                    if own_lane in independent:
                        del independent[own_lane][tid]
                    if not topics[pid]:
                        main.pop(pid, None)
                        last[pid] = day
        day += 1
    return first, last, day, not remaining


def plan_months(
    d: dict, week: dict, topic_hours: float, *, replan: bool = False
) -> tuple[dict[str, list[int]], list[str], int | None]:
    """Months [start, end] for every phase; given months are kept. Returns months, warnings and elapsed days."""
    given = {p["id"]: None if replan else p.get("months") for p in d["phases"]}

    def to_month(day):
        return 1 + math.floor(day / MONTH_DAYS)

    core = [p for p in d["phases"] if not p.get("advanced")]
    # pass 1 without gating gives every phase a start month; pass 2 gates the second lane on it
    months = {p["id"]: [1, 1] for p in d["phases"]}
    first, last, end, _ = simulate(d, week, months, gated=False)
    for p in core:
        if p["id"] in first:
            months[p["id"]] = [to_month(first[p["id"]]), to_month(last.get(p["id"], end))]
    months.update({k: list(v) for k, v in given.items() if v})
    first, last, end, complete = simulate(d, week, months, gated=True)
    for p in d["phases"]:
        if given[p["id"]]:
            months[p["id"]] = list(given[p["id"]])
        elif not p.get("advanced") and p["id"] in first:
            months[p["id"]] = [to_month(first[p["id"]]), to_month(last.get(p["id"], end))]
    # advanced phases follow the core path, one after another per track
    end_month = core_end(d, months)
    cursor: dict[str, int] = {}
    for p in d["phases"]:
        if p.get("advanced") and not given[p["id"]]:
            hours = sum(t.get("hours", 0) for t in d["topics"] if t["phase"] == p["id"])
            length = max(1, math.ceil(hours / max(1.0, topic_hours * 0.6) / 4.345))
            s = cursor.get(p["track"], end_month + 1)
            months[p["id"]] = [s, s + length - 1]
            cursor[p["track"]] = s + length
    warns = [
        f"phase '{p['id']}': no core hours, so it has no place in the schedule"
        for p in core
        if p["id"] not in first and not given[p["id"]]
    ]
    return months, warns, end if complete else None


def core_end(d: dict, months: dict) -> int:
    return max((months[p["id"]][1] for p in d["phases"] if not p.get("advanced")), default=1)


def schedule_warnings(d: dict, week: dict) -> list[str]:
    have = {t["kind"] for t in d["tracks"]}
    used = {s["lane"] for ss in week.values() for s in ss}
    out = [
        f"week has {k} sessions but no {k} track; they go to the main track"
        for k in ("fundamentals", "practice")
        if k in used and k not in have
    ]
    out += [
        f"there is a {k} track but no {k} session in the week; its topics will never be scheduled"
        for k in ("fundamentals", "practice")
        if k in have and k not in used
    ]
    return out


# ---------------------------------------------------------------- output
def summary(d: dict, result: dict, *, compact=False) -> str:
    months, weekly = result["months"], result["weekly"]
    phase = {p["id"]: p for p in d["phases"]}
    track_of = {p["id"]: p["track"] for p in d["phases"]}
    core = [t for t in d["topics"] if t["kind"] != "checkpoint" and is_core(t, phase[t["phase"]])]
    n, m, hours = len(d["phases"]), sum(t["kind"] != "checkpoint" for t in d["topics"]), sum(t["hours"] for t in core)
    lines = [
        f"{d['title']}: {n} phase{'s' if n != 1 else ''}, {m} topic{'s' if m != 1 else ''}, "
        f"{hours:g} core hour{'s' if hours != 1 else ''} at {weekly:g} h/week"
    ]
    days = result["days"]
    if days is None:
        lines[0] += ", finish unknown"
    elif days < 28:
        lines[0] += f", {days} calendar day{'s' if days != 1 else ''} from start"
    else:
        count = core_end(d, months)
        lines[0] += f", about {count} month{'s' if count != 1 else ''}"
    if result["finish"]:
        lines[0] += f", projected finish {result['finish']}"
    if compact:
        return lines[0]
    for tr in sorted(d["tracks"], key=lambda t: KIND_ORDER[t["kind"]]):
        lines.append(f"  {tr['name']:<28} {sum(t['hours'] for t in core if track_of[t['phase']] == tr['id']):>6g} h")
    lines.append("  phases:")
    for p in d["phases"]:
        m = months[p["id"]]
        lines.append(
            f"    {p['id']:<6} M{m[0]}-{m[1]:<3} {p['label']}: {p['title']}{' (advanced)' if p.get('advanced') else ''}"
        )
    return "\n".join(lines)


def run(d: dict, b: dict | None, *, replan: bool = False) -> tuple[list[str], list[str], dict | None]:
    """Check and plan. Returns (errors, warnings, planned roadmap or None)."""
    errs = [f"schema: {e}" for e in schema_check.check(d)]
    if not errs:
        errs = reference_errors(d)
    if b is not None:
        errs += (
            brief_errors(b, d)
            if not errs
            else [f"brief schema: {e}" for e in schema_check.check(b, schema_check.load_schema("brief"))]
        )
    if errs:
        return errs, [], None
    warns = content_warnings(d)
    week = planned_week(d)
    weekly = sum(s["hours"] for ss in week.values() for s in ss)
    topic_hours = weekly - sum(s["hours"] for ss in week.values() for s in ss if s["lane"] == "write")
    if topic_hours <= 0:
        return ["schedule has no study hours"], warns, None
    warns += schedule_warnings(d, week)
    months, w, days = plan_months(d, week, topic_hours, replan=replan)
    warns += w
    finish, issues = forecast(d, b, days, weekly)
    warns += issues
    if b is not None:
        warns += brief_warnings(b, d)
    out = {
        **d,
        "phases": [{**p, "months": months[p["id"]]} for p in d["phases"]],
        "schedule": {**d["schedule"], "week": week},
    }
    return (
        [],
        warns,
        {
            "roadmap": out,
            "months": months,
            "weekly": weekly,
            "finish": finish,
            "days": days,
            "forecastWarnings": issues,
        },
    )


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("roadmap", help="roadmap JSON file")
    ap.add_argument("--brief", help="the brief.json this roadmap was made from")
    ap.add_argument("--emit-json", help="write the roadmap with computed months and week here")
    ap.add_argument("--replan", action="store_true", help="ignore months already set and plan every phase again")
    ap.add_argument("--quiet", action="store_true", help="errors only")
    ap.add_argument("--no-summary", action="store_true")
    a = ap.parse_args(argv)

    def load(path):
        return json.loads(Path(path).read_text(encoding="utf-8"))

    try:
        d = load(a.roadmap)
        b = load(a.brief) if a.brief else None
    except (OSError, json.JSONDecodeError) as e:
        print(f"error: cannot read {e.filename if isinstance(e, OSError) else 'file'}: {e}", file=sys.stderr)
        return 1
    errs, warns, res = run(d, b, replan=a.replan)
    if not a.quiet:
        for w in warns:
            print(f"warning: {w}", file=sys.stderr)
    for e in errs:
        print(f"error: {e}", file=sys.stderr)
    if errs:
        print(f"{len(errs)} error(s); nothing written.", file=sys.stderr)
        return 1
    if not a.quiet and not a.no_summary:
        print(summary(d, res))
    if a.emit_json:
        Path(a.emit_json).write_text(json.dumps(res["roadmap"], ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
