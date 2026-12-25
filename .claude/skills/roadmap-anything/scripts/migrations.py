"""Upgrade a roadmap made by an older version of the skill to the current format.

Every step is a pure function on the plan dict that returns one note per change (empty when it
had nothing to do), so a migration can be previewed, is idempotent and never touches the disk.
Steps never change the progress key or any id: the learner's saved progress must keep loading.

To change the format in a way that breaks older files:
  1. raise LATEST and the schemaVersion const in references/roadmap.schema.json (and the kit),
  2. add UPGRADES[old] = function(plan) -> notes that turns an `old` plan into an `old + 1` plan,
  3. add a test in scripts/test_compile_roadmap.py.
Changes that older pages tolerate (a field nobody reads any more) go in TIDY instead.
"""

from __future__ import annotations

import json
import re
from typing import Callable

LATEST = 1

Step = Callable[[dict], "list[str]"]

# schemaVersion n -> step that upgrades a plan from n to n + 1.
UPGRADES: dict[int, Step] = {}

# Fields the schema still accepts so that older pages build, but that no page shows.
DEPRECATED_TOP = ("primaryGoal", "labels", "about")
DEPRECATED_SCHEDULE = ("paceRates", "note")


def default_key(title: str) -> str:
    """The progress key the page uses when `key` is missing (storageKey in ui-kit/src/lib/roadmap.ts)."""
    return re.sub(r"\W+", "", title, flags=re.ASCII)


def effective_key(plan: dict) -> str:
    return plan.get("key") or default_key(str(plan.get("title", "")))


def version_problem(plan: dict) -> str | None:
    """A message when the plan's schemaVersion cannot be checked by this version of the skill."""
    version = plan.get("schemaVersion")
    if version == LATEST:
        return None
    if isinstance(version, int) and version > LATEST:
        return f"schemaVersion {version} was made by a newer roadmap skill (this one reads {LATEST}); update the skill"
    if isinstance(version, int) and version in UPGRADES:
        return f"schemaVersion {version} is older than {LATEST}; run `migrate <folder>` first"
    return None  # missing or invalid: the schema check reports it


def upgrade_version(plan: dict) -> list[str]:
    notes = []
    if "schemaVersion" not in plan:
        plan["schemaVersion"] = 1
        notes.append("set schemaVersion 1")
    version = plan["schemaVersion"]
    if isinstance(version, int) and version > LATEST:
        raise ValueError(version_problem(plan))
    while isinstance(version, int) and version < LATEST and version in UPGRADES:
        notes += UPGRADES[version](plan)
        version += 1
        plan["schemaVersion"] = version
        notes.append(f"upgraded to schemaVersion {version}")
    return notes


def pin_key(plan: dict) -> list[str]:
    """Without a key, renaming the roadmap would orphan saved progress."""
    if "key" in plan or not isinstance(plan.get("title"), str):
        return []
    key = default_key(plan["title"])[:40]
    if not key:
        return []
    plan["key"] = key
    return [f"pinned key '{key}' (the one the page already uses), so a new title keeps progress"]


def drop_deprecated(plan: dict) -> list[str]:
    dropped = [f for f in DEPRECATED_TOP if plan.pop(f, None) is not None]
    schedule = plan.get("schedule")
    if isinstance(schedule, dict):
        dropped += [f"schedule.{f}" for f in DEPRECATED_SCHEDULE if schedule.pop(f, None) is not None]
    notes = plan.get("notes")
    if isinstance(notes, dict) and notes.pop("schedule", None) is not None:
        dropped.append("notes.schedule")
        if not notes:
            del plan["notes"]
    used = 0
    for topic in plan.get("topics", []):
        if isinstance(topic, dict) and topic.pop("usedBy", None) is not None:
            used += 1
    if used:
        dropped.append(f"usedBy on {used} topic{'s' * (used != 1)}")
    return [f"removed fields no page shows: {', '.join(dropped)}"] if dropped else []


def drop_calculated(plan: dict) -> list[str]:
    """Months and an automatic week are recomputed on every delivery; in the source they go stale."""
    notes = []
    phases = [p for p in plan.get("phases", []) if isinstance(p, dict) and "months" in p]
    for phase in phases:
        del phase["months"]
    if phases:
        notes.append(f"removed calculated months from {len(phases)} phase{'s' * (len(phases) != 1)}")
    schedule = plan.get("schedule")
    if isinstance(schedule, dict) and "hoursPerDay" in schedule and schedule.pop("week", None) is not None:
        notes.append("removed the generated schedule.week (hoursPerDay plans it)")
    return notes


# Order matters: the version first, so tidy steps always see the current format.
TIDY: list[Step] = [pin_key, drop_deprecated, drop_calculated]


def migrate(plan: dict) -> list[str]:
    """Bring `plan` to the current format in place. Returns notes; empty when already current."""
    notes = upgrade_version(plan)
    for step in TIDY:
        notes += step(plan)
    return notes


def pending(plan: dict) -> list[str]:
    """Notes migrate() would produce, without changing `plan`."""
    return migrate(json.loads(json.dumps(plan)))  # a plain-JSON copy, much cheaper than deepcopy
