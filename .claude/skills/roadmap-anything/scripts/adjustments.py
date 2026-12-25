"""Scoped changes and remaining-work forecasts. Never merge private progress into delivery data."""

from __future__ import annotations

import json
import math
from copy import deepcopy
from datetime import date, timedelta

import build_roadmap as planner
from migrations import effective_key


def iso(value):
    try:
        if date.fromisoformat(value).isoformat() == value:
            return value
    except (ValueError, TypeError):
        pass
    raise ValueError("expected a calendar date in YYYY-MM-DD format")


def dependencies(plan, tid):
    topics = plan["topics"]
    topic = next((t for t in topics if t["id"] == tid), None)
    if not topic:
        raise ValueError(f"unknown topic '{tid}'")
    return {
        "prerequisites": topic.get("prerequisites", []),
        "dependents": [t["id"] for t in topics if tid in t.get("prerequisites", [])],
    }


def adjust(plan, args):
    """Return a candidate. Caller must validate and simulate it before saving."""
    if all(v is None for v in (args.hours, args.deadline, args.theme, args.pause, args.optional)):
        raise ValueError("choose --hours, --deadline, --theme, --break or --optional")
    new = deepcopy(plan)
    schedule = new["schedule"]
    if args.hours is not None:
        hours = args.hours
        days = schedule.get("hoursPerDay")
        if not days or "week" in schedule:
            raise ValueError("edit custom sessions directly or migrate a generated week first")
        total = sum(days.values())
        if not math.isfinite(hours) or not 0 < hours <= 100 or not total:
            raise ValueError("expected positive weekly hours up to 100 and existing study days")
        scaled = {day: round(h * hours / total, 6) for day, h in days.items()}
        largest = max(days, key=days.get)
        scaled[largest] = round(scaled[largest] + hours - sum(scaled.values()), 6)
        schedule["hoursPerDay"] = scaled
        new.setdefault("learner", {})["hoursPerWeek"] = hours
        write = schedule.get("writeUp", {})
        if write.get("hours") and not any(
            s["lane"] == "write" for sessions in planner.planned_week(new).values() for s in sessions
        ):
            raise ValueError("the write-up no longer fits its day. Adjust the daily hours or write-up first")
    if args.deadline is not None:
        new.setdefault("learner", {})["deadline"] = iso(args.deadline)
    if args.theme is not None:
        new.setdefault("theme", {})["preset"] = args.theme
    if args.pause:
        start, end = map(iso, args.pause)
        if not schedule.get("startDate"):
            raise ValueError("set schedule.startDate before adding a break")
        breaks = schedule.setdefault("breaks", [])
        if any(b["from"] <= end and start <= b["to"] for b in breaks):
            raise ValueError("break overlaps an existing break")
        breaks.append({"from": start, "to": end})
    if args.optional is not None:
        tid = args.optional
        deps = dependencies(new, tid)["dependents"]
        if deps:
            raise ValueError(f"resolve dependencies on {tid} first: {', '.join(deps)}")
        topic = next(t for t in new["topics"] if t["id"] == tid)
        if topic["kind"] == "checkpoint":
            raise ValueError("cannot make a checkpoint optional")
        topic["tier"] = "optional"
    return new


def forecast(plan, backup, as_of):
    """Read v1 browser backup values exactly as the step checklist and weekly review store them."""
    if backup.get("format") != "roadmap-progress" or backup.get("version") != 1:
        raise ValueError("expected a version 1 roadmap-progress backup from Your data")
    key = effective_key(plan)
    if backup.get("key") != key:
        raise ValueError("backup belongs to a different roadmap key")
    data = backup.get("data")
    if not isinstance(data, dict):
        raise ValueError("invalid backup data")

    def stored(name, default):
        try:
            return json.loads(data.get(f"{key}:{name}", default))
        except (ValueError, TypeError) as exc:
            raise ValueError(f"invalid backup entry for {name}") from exc

    today = date.fromisoformat(iso(as_of)) if as_of else date.today()
    remaining = deepcopy(plan)
    schedule = remaining["schedule"]
    start = data.get(f"{key}:start") or schedule.get("startDate")
    schedule["startDate"] = max(today.isoformat(), iso(start) if start else today.isoformat())
    phases = {p["id"]: p for p in plan["phases"]}
    total = left = 0
    completed = partial = 0
    ids = {t["id"] for t in plan["topics"]}
    prefix = f"{key}:steps:"
    unknown = sum(k.startswith(prefix) and k[len(prefix) :] not in ids for k in data)
    for t in remaining["topics"]:
        if t["kind"] == "checkpoint" or not planner.is_core(t, phases[t["phase"]]):
            continue
        ticks = stored(f"steps:{t['id']}", "[]")
        count = len(t["steps"])
        if not isinstance(ticks, list) or len(ticks) > count or any(type(x) is not bool for x in ticks):
            raise ValueError(f"backup steps incompatible with topic '{t['id']}'")
        done = sum(ticks)
        completed += done == count
        partial += 0 < done < count
        total += t["hours"]
        t["hours"] *= (count - done) / count
        left += t["hours"]
    activity = stored("activity", "{}")
    if not isinstance(activity, dict):
        raise ValueError("invalid backup activity")
    monday = today - timedelta(days=today.weekday())
    logs = [activity.get((monday - timedelta(days=i)).isoformat(), 0) for i in range(1, 29)]
    if any(type(h) not in (float, int) or not 0 <= h <= 24 for h in logs):
        raise ValueError("invalid logged hours")
    week = planner.planned_week(remaining)
    weekly = sum(s["hours"] for day in week.values() for s in day)
    study = sum(s["hours"] for day in week.values() for s in day if s["lane"] != "write")
    if study <= 0:
        raise ValueError("schedule has no study hours")
    _, _, days = planner.plan_months(remaining, week, study, replan=True)
    finish, issues = planner.forecast(remaining, None, days, weekly)
    result = {
        "from": schedule["startDate"],
        "completedTopics": completed,
        "partialTopics": partial,
        "completedHours": round(total - left, 3),
        "remainingHours": round(left, 3),
        "weeklyHours": weekly,
        "loggedHoursPerWeekLast4FullWeeks": round(sum(logs) / 4, 2) if any(logs) else None,
        "finish": finish.isoformat() if finish else ("complete" if not left else None),
    }
    if left and any(logs):
        # Match the page's four full weeks. Keep planned lanes and breaks, scale session lengths.
        factor = sum(logs) / 4 / weekly
        paced = {day: [{**s, "hours": s["hours"] * factor} for s in sessions] for day, sessions in week.items()}
        _, _, pace_days = planner.plan_months(remaining, paced, study * factor, replan=True)
        pace_finish, _ = planner.forecast(remaining, None, pace_days, weekly)
        result["finishAtLoggedPace"] = pace_finish.isoformat() if pace_finish else None
    if unknown:
        issues.append(f"ignored {unknown} backup topics absent from this plan")
    if issues:
        result["warnings"] = issues
    return result
