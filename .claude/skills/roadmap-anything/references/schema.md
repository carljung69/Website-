# roadmap.json v1

See the [example](basic.json) or [full schema](roadmap.schema.json). Text is nonempty and plain. IDs are unique per kind: 1–40 ASCII letters, digits, underscores or hyphens (no hyphens in `key`). Unknown fields and prerequisite cycles fail validation.

Required: `schemaVersion` 1, `title` (≤80 characters), `schedule` and nonempty `tracks`, `phases` and `topics`. Set a stable `key` (default derived from the title). Optional: `logo` (1–2 characters), `language` (BCP 47, default en), `theme` and the fields below.

`learner` accepts background, outcome, hoursPerWeek, deadline, horizon, learningStyle, constraints and notes.

## Schedule

`hoursPerDay` maps days (mon–sun) to hours for automatic planning, one study lane per day. For custom splits give `week` instead, mapping days to session arrays.

- Sessions need lane, hours and label; optional prefer is learn, build or any.
- Lane main covers foundation and main tracks, second favors another main track, fundamentals and practice need their own sessions, and write reserves time outside topic work.
- Optional `writeUp` needs a title and accepts hours, day (default last study day) and note. `laneNames` maps lanes to labels; `when` maps days to time and place.
- `startDate` anchors months until “Started on” overrides it, and is required for `breaks`: inclusive from/to dates with an optional label.
- Check sessions with `inspect <folder> --week`.

## Curriculum

- Tracks need id, name and kind: 1–4 main and at most one each of foundation, fundamentals and practice. Optional short and description.
- Phases need id, `track`, label, title, summary and definitionOfDone (1–8 questions). Optional advanced flag and goals (IDs, default all). The planner computes months.
- Topics need id, `phase`, kind, title and doneWhen. Learn, study and build add positive hours, what, why and steps (1–10). One checkpoint per phase, with zero or no hours.
- Only tier core counts toward the schedule; use optional for known material and advanced for extra depth. Default is core unless the phase is advanced.
- Optional topic fields: prerequisites (topic IDs), goals (IDs), outOfScope, resources (≤6 with title, optional HTTPS url and note) and recall (≤6 q/a pairs). Steps split hours evenly. Progress is saved by step and card position.

## Goals and notes

- `goals` need id, title and why. Optional subtitle, meta, url, tag (Bridge, Primary, Secondary, Stretch, Goal, Option or Longterm) and requirements (objects with label and topic IDs in `topics`).
- `milestones` need label and afterPhases (IDs), and follow the last of those phases to finish.
- `notes` accepts goals (intro) and footer.

## Theme

- preset — precision, board, community, playful
- mode — light, dark
- accent — blue, teal, green, amber, coral, ink
- radius — sharp, soft, round
- density — compact, comfortable, spacious
- font — inter, nunito, system, mono
- depth — flat, press
