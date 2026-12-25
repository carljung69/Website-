"""Remember the last successful check of each roadmap folder, so the next one reports only what changed.

A large plan prints hundreds of warning and link lines; after a small edit the agent needs the
few that are new, plus guards for the learner's saved progress (key, topic ids, step order).
The state lives in the user's cache, never in the roadmap folder, so it is never shipped.
A missing cache loses history. Seed before edits on a new machine.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

from migrations import effective_key

VERSION = 1


def _hash(value) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:12]


def path(folder: Path) -> Path:
    root = os.environ.get("ROADMAP_STATE_DIR")
    if not root:
        root = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "roadmap-anything"
    return Path(root) / f"{_hash(str(folder.resolve()))}.json"


def load(folder: Path) -> dict | None:
    try:
        state = json.loads(path(folder).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return state if isinstance(state, dict) and state.get("version") == VERSION else None


def snapshot(plan: dict, warnings=(), links=(), months=None, headline: str | None = None) -> dict:
    """`headline` None marks a state that guards progress but was never shown, so it hides nothing."""
    return {
        "version": VERSION,
        "reported": headline is not None,
        "key": effective_key(plan),
        "headline": headline,
        "months": months,
        "phases": [p["id"] for p in plan["phases"]],
        "topics": {
            t["id"]: {
                "hash": _hash(t),
                "steps": [_hash(s)[:8] for s in t.get("steps", [])],
                "recall": [_hash(r["q"])[:8] for r in t.get("recall", [])],
            }
            for t in plan["topics"]
        },
        "warnings": list(warnings),
        "links": list(links),
    }


def seed(folder: Path, plan: dict) -> None:
    """Start guarding progress for a folder that has no state yet, without hiding any report lines."""
    if load(folder) is None:
        save(folder, snapshot(plan))


def save(folder: Path, state: dict) -> None:
    target = path(folder)
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_suffix(".tmp")
        tmp.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
        tmp.replace(target)
    except OSError:
        pass  # a missing baseline only makes the next report a full one


def key_error(old: dict | None, new: dict) -> str | None:
    if old and old["key"] != new["key"]:
        return (
            f"the progress key changed from '{old['key']}' to '{new['key']}', so saved progress would not load. "
            f'Restore "key": "{old["key"]}" (a new title is fine with the key kept), '
            "or pass --rekey when the learner wants a fresh start"
        )
    return None


def progress_warnings(old: dict | None, new: dict) -> list[str]:
    """Edits that silently change what the learner's saved progress means."""
    if not old:
        return []
    out = []
    trusted = old.get("protected", old["topics"])
    removed = [i for i in trusted if i not in new["topics"]]
    if removed:
        out.append(
            f"removed topic ids lose their saved progress: {', '.join(removed)} "
            "(to rename or move a topic, keep its id)"
        )
    for field, label in (("steps", "steps"), ("recall", "recall questions")):
        shifted = []
        for tid, before in trusted.items():
            after = new["topics"].get(tid)
            if not after or field not in before:
                continue
            a, b = before[field], after[field]
            if len(b) < len(a) or any(h != b[i] and h in b for i, h in enumerate(a)):
                shifted.append(tid)
        if shifted:
            out.append(
                f"{label} were removed or reordered in {', '.join(shifted)}: progress is saved by position. "
                "Append new items and reword in place instead"
            )
    return out


def changes(old: dict, new: dict) -> str:
    added = [i for i in new["topics"] if i not in old["topics"]]
    removed = [i for i in old["topics"] if i not in new["topics"]]
    edited = sum(1 for i, t in new["topics"].items() if i in old["topics"] and old["topics"][i]["hash"] != t["hash"])
    new_phases = [p for p in new["phases"] if p not in old["phases"]]
    gone_phases = [p for p in old["phases"] if p not in new["phases"]]
    parts = []

    def ids(values):
        return ", ".join(values[:8]) + (f" +{len(values) - 8} more" if len(values) > 8 else "")

    if added:
        parts.append(f"+{len(added)} topic{'s' * (len(added) != 1)} ({ids(added)})")
    if removed:
        parts.append(f"-{len(removed)} topic{'s' * (len(removed) != 1)} ({ids(removed)})")
    if edited:
        parts.append(f"{edited} topic{'s' * (edited != 1)} edited")
    if new_phases:
        parts.append(f"+phases {ids(new_phases)}")
    if gone_phases:
        parts.append(f"-phases {ids(gone_phases)}")
    moved = [
        f"{p} M{old['months'][p][0]}-{old['months'][p][1]}→M{m[0]}-{m[1]}"
        for p, m in new["months"].items()
        if p in old["months"] and list(old["months"][p]) != list(m)
    ]
    lines = ["Since the last check: " + ("; ".join(parts) if parts else "no topic or phase changes")]
    if old["headline"] != new["headline"]:
        lines.append(f"  was: {old['headline']}")
    if moved:
        lines.append(f"  phase months moved: {ids(moved)}")
    return "\n".join(lines)
