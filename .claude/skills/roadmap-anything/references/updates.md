# Existing plans

Reuse the source folder and target. For Astro without the original, use `roadmaps/<name>`. For legacy drafts, briefs or upgrade notices preview `migrate <folder> --dry-run`, migrate once and mention `.backup/`.

## Change only what’s needed

- Temporary lighter week → the page’s weekly review.
- `adjust <folder>` validates, backs up and saves; preview with `--dry-run`. Combine `--hours 6` (scales automatic hours), `--deadline YYYY-MM-DD`, `--break FROM TO` (inclusive, needs a start date), `--theme playful` and `--optional ID` (resolve core dependents first).
- Find IDs with `inspect <folder>` or `--search "words"`. Check `--dependencies ID`, goals and checkpoints before scope edits.
- For manual edits get the range from `inspect <folder> --lines` with `--topic ID`, `--phase ID` or `--fields schedule learner` and read only that (1-based, inclusive, null if absent). Minified files need exact-text edits instead. Keep weekly hours, sessions, times and write-ups consistent.

Keep the key, topic IDs and step and recall order: reword in place or append. Confirm before removing started work. Pass `check <folder> --accept-progress-change` only on explicit acceptance and `--rekey` only for intentional resets.

[Deliver](../SKILL.md#deliver) once to the same slug or project unless asked otherwise; `--full` shows every warning and link. Browser progress moves through “Your data”.

## Forecast only

Run `replan <folder> --progress <backup.json>` or add `--progress` to adjust. Pass a recent “Your data” export by path only; never paste or publish it. `--as-of YYYY-MM-DD` overrides today. Ticks estimate completion and logs estimate pace. Without a backup give full-plan estimates. Forecasts need no rebuild.
