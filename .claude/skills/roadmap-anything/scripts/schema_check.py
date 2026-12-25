"""A small JSON Schema (2020-12) validator for the skill's schemas (references/*.schema.json).
Standard library only.

It supports the keywords that schema uses and refuses any other keyword, so the schema cannot
silently grow a rule that is not checked: $ref (local, with sibling keywords), type, enum, const,
required, properties, additionalProperties (false or a schema), items, prefixItems, minItems,
maxItems, uniqueItems, minLength, maxLength, pattern, minimum, maximum, exclusiveMinimum, anyOf,
allOf, not, if/then/else, dependentRequired, minProperties.
Annotations ($schema, $id, $defs, title, description) are ignored.

    errors = check(data, load_schema())           # roadmap; list of "path: message", empty when valid
    errors = check(data, load_schema("brief"))    # brief

    python3 schema_check.py FILE.json [--schema roadmap|brief]   exit 0 when valid
"""

from __future__ import annotations

import difflib
import functools
import json
import re
from pathlib import Path

REFERENCES = Path(__file__).resolve().parent.parent / "references"

ANNOTATIONS = {"$schema", "$id", "$defs", "title", "description"}
KEYWORDS = {
    "$ref",
    "type",
    "enum",
    "const",
    "required",
    "properties",
    "additionalProperties",
    "items",
    "prefixItems",
    "minItems",
    "maxItems",
    "uniqueItems",
    "minLength",
    "maxLength",
    "pattern",
    "minimum",
    "maximum",
    "exclusiveMinimum",
    "anyOf",
    "allOf",
    "not",
    "if",
    "then",
    "else",
    "dependentRequired",
    "minProperties",
} | ANNOTATIONS


@functools.cache
def load_schema(name: str = "roadmap") -> dict:
    """Parsed once per process; callers must not change the result."""
    return json.loads((REFERENCES / f"{name}.schema.json").read_text(encoding="utf-8"))


def _type_ok(v, t: str) -> bool:
    if t == "object":
        return isinstance(v, dict)
    if t == "array":
        return isinstance(v, list)
    if t == "string":
        return isinstance(v, str)
    if t == "boolean":
        return isinstance(v, bool)
    if t == "integer":
        return isinstance(v, int) and not isinstance(v, bool) or (isinstance(v, float) and v.is_integer())
    if t == "number":
        return isinstance(v, (int, float)) and not isinstance(v, bool)
    if t == "null":
        return v is None
    raise ValueError(f"schema uses unsupported type {t!r}")


def _show(v) -> str:
    s = json.dumps(v, ensure_ascii=False)
    return s if len(s) <= 60 else s[:57] + "..."


class _Checker:
    def __init__(self, root: dict):
        self.root = root
        self.vetted: set[int] = set()  # schema nodes whose keywords were already checked

    def resolve(self, ref: str) -> dict:
        if not ref.startswith("#/"):
            raise ValueError(f"only local $ref is supported, got {ref!r}")
        node = self.root
        for part in ref[2:].split("/"):
            node = node[part.replace("~1", "/").replace("~0", "~")]
        return node

    def check(self, v, s, path: str) -> list[str]:
        if s is True or s == {}:
            return []
        if s is False:
            return [f"{path}: not allowed here"]
        if id(s) not in self.vetted:
            unknown = set(s) - KEYWORDS
            if unknown:
                raise ValueError(f"schema keyword(s) not supported by schema_check.py: {sorted(unknown)}")
            self.vetted.add(id(s))
        errs: list[str] = []
        if "$ref" in s:
            errs += self.check(v, self.resolve(s["$ref"]), path)
        if "type" in s:
            types = s["type"] if isinstance(s["type"], list) else [s["type"]]
            if not any(_type_ok(v, t) for t in types):
                return errs + [f"{path}: must be {' or '.join(types)}, got {_show(v)}"]
        if "const" in s and v != s["const"]:
            errs.append(f"{path}: must be {_show(s['const'])}, got {_show(v)}")
        if "enum" in s and v not in s["enum"]:
            errs.append(f"{path}: must be one of {', '.join(map(str, s['enum']))}; got {_show(v)}")
        if isinstance(v, str):
            if "minLength" in s and len(v) < s["minLength"]:
                errs.append(
                    f"{path}: must not be empty"
                    if s["minLength"] == 1
                    else f"{path}: at least {s['minLength']} characters"
                )
            if "maxLength" in s and len(v) > s["maxLength"]:
                errs.append(f"{path}: at most {s['maxLength']} characters (has {len(v)})")
            if "pattern" in s and not re.search(s["pattern"], v):
                errs.append(f"{path}: {_show(v)} does not match {s['pattern']}")
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            if "minimum" in s and v < s["minimum"]:
                errs.append(f"{path}: must be at least {s['minimum']}, got {v}")
            if "maximum" in s and v > s["maximum"]:
                errs.append(f"{path}: must be at most {s['maximum']}, got {v}")
            if "exclusiveMinimum" in s and v <= s["exclusiveMinimum"]:
                errs.append(f"{path}: must be more than {s['exclusiveMinimum']}, got {v}")
        if isinstance(v, list):
            if "minItems" in s and len(v) < s["minItems"]:
                errs.append(f"{path}: needs at least {s['minItems']} item(s), has {len(v)}")
            if "maxItems" in s and len(v) > s["maxItems"]:
                errs.append(f"{path}: at most {s['maxItems']} item(s), has {len(v)}")
            if s.get("uniqueItems"):
                seen = []
                for x in v:
                    if x in seen:
                        errs.append(f"{path}: {_show(x)} is listed twice")
                    seen.append(x)
            pre = s.get("prefixItems", [])
            for i, x in enumerate(v):
                sub = pre[i] if i < len(pre) else s.get("items")
                if sub is not None:
                    errs += self.check(x, sub, f"{path}[{i}]{_label(x)}")
        if isinstance(v, dict):
            for k in s.get("required", []):
                if k not in v:
                    errs.append(f"{path}: missing required field '{k}'")
            if "minProperties" in s and len(v) < s["minProperties"]:
                errs.append(f"{path}: needs at least {s['minProperties']} field(s)")
            for k, needs in s.get("dependentRequired", {}).items():
                if k in v:
                    for n in needs:
                        if n not in v:
                            errs.append(f"{path}: '{k}' needs '{n}' as well")
            props = s.get("properties", {})
            for k, x in v.items():
                if k in props:
                    errs += self.check(x, props[k], f"{path}.{k}")
                elif "additionalProperties" in s:
                    ap = s["additionalProperties"]
                    if ap is False:
                        near = difflib.get_close_matches(k, list(props), n=1)
                        hint = f" (did you mean '{near[0]}'?)" if near else f" (allowed: {', '.join(props)})"
                        errs.append(f"{path}: unknown field '{k}'{hint}")
                    else:
                        errs += self.check(x, ap, f"{path}.{k}")
        for sub in s.get("allOf", []):
            errs += self.check(v, sub, path)
        if "anyOf" in s:
            branches = [self.check(v, sub, path) for sub in s["anyOf"]]
            if all(branches):
                errs.append(f"{path}: must match one of: " + "; or ".join(b[0].split(": ", 1)[-1] for b in branches))
        if "not" in s and not self.check(v, s["not"], path):
            errs.append(f"{path}: is not allowed in this form")
        if "if" in s:
            branch = s.get("then") if not self.check(v, s["if"], path) else s.get("else")
            if branch is not None:
                errs += self.check(v, branch, path)
        return errs


def _label(x) -> str:
    """Name list items by their id, so errors point at 'topics[12](raft)' and not just an index."""
    return f"({x['id']})" if isinstance(x, dict) and isinstance(x.get("id"), str) else ""


def check(data, schema: dict | None = None) -> list[str]:
    schema = schema or load_schema()
    errs = _Checker(schema).check(data, schema, "$")
    return list(dict.fromkeys(errs))  # same message from two branches only once


if __name__ == "__main__":
    import argparse
    import sys

    ap = argparse.ArgumentParser(description="Check a JSON file against one of the skill's schemas.")
    ap.add_argument("file")
    ap.add_argument("--schema", default="roadmap", choices=["roadmap", "brief"])
    ap.add_argument("--quiet", action="store_true")
    a = ap.parse_args()
    try:
        data = json.loads(Path(a.file).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        sys.exit(f"error: cannot read {a.file}: {e}")
    errs = check(data, load_schema(a.schema))
    for e in errs:
        print(f"error: {a.schema}: {e}", file=sys.stderr)
    if not a.quiet:
        print(f"{a.file}: {'valid' if not errs else f'{len(errs)} error(s)'} ({a.schema} schema)")
    sys.exit(1 if errs else 0)
