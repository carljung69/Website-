---
name: roadmap-anything
description: Create, adjust, export or deploy self-paced learning roadmaps, study plans and curricula as HTML, JSON, Claude artifacts or Astro sites.
---

Run `node <skill>/scripts/roadmap.mjs`. Edit only `<folder>/roadmap.json`; new plans go in `roadmaps/<slug>/` under the working directory. Write no custom code or drafts, never edit generated files, fix data errors in the source and report tool failures.

- Outline only → give outcomes, sequence and hours in chat.
- Share a link, deploy or republish → follow [publishing](references/workflow.md) for the chosen plan.
- Existing plan → skip intake. Follow [updates](references/updates.md), or go to Deliver for a re-export.
- New plan → checks need Python 3.9+ and Node 20+; builds need Node 22.23.4+ and npm 9.6.5+.

## Create

1. Ask once for missing outcome, level and availability. For “just build it” assume beginner, Tue 1h, Thu 1h, Sat 3h, Sun 1h. See [intake](references/intake.md) for placement, capacity and trade-offs.
2. Copy [basic.json](references/basic.json) for short plans or follow [authoring](references/authoring.md) for larger ones, with [fields](references/schema.md) as needed. Write in the learner’s language with session-sized steps, recall and measurable checks. UI labels stay English.
3. Set a stable key and unique IDs. Put one track, phase or topic per line and omit months. Use `schedule.hoursPerDay` for automatic planning, with enough days for every lane, or `schedule.week` alone for custom sessions. Dates are YYYY-MM-DD.

## Deliver

Before the first export run `verify <folder>`, visit each listed link once, confirm working ones with `verify <folder> --confirm HASH ...` and drop the other URLs but keep their titles. Then run one export:

- HTML (default) → `page <folder>`, attach roadmap.html.
- JSON only → `check <folder> --out <folder>/planned.json`, return only planned.json.
- [Astro or artifact](references/workflow.md).

Resolve schedule and progress errors and agree with the learner on scope, hours or date changes. Rebuild after edits and never share failed output. For new plans give the first task, the first week’s pace and the duration, and mention “Started on” if undated. For updates summarize the changes only.

After delivering a new HTML roadmap, offer once in the learner’s language unless they requested local, private or file-only output. “Want a shareable link? I can help you publish with Netlify Drop, GitHub Pages or Vercel.” Keep the file local unless they opt in. Follow [publishing](references/workflow.md) before any upload.
