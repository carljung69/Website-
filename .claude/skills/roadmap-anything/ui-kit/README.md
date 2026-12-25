# Roadmap UI kit

Run `npm install` and `npm run dev` here. Visit `/` for widgets, `/roadmap/` for the example, `/lab/layouts/` for layout tests and `/registry.json` for props, roles, events and storage.

- `npm run check` checks types, schemas and Python/JS validation parity.
- `npm run build` writes dist/. `npm run build:page -- <roadmap.json> <out.html>` builds offline HTML.
- [Generate an Astro project](../references/workflow.md#astro) with `--kit local` for an unpublished kit. The integration reads `roadmaps/<folder>/roadmap.json`. Override with `roadmapKit({ dir })`. One plan serves at `/`, several at `/<folder>/` with an index. Invalid plans warn in dev and block builds.
- See [package exports](package.json). For 0.x releases bump minor for breaking changes, otherwise patch. `npm publish` runs checks and copies schemas. Exclude node_modules, dist, schema, shots and tarballs from skill ZIPs.

## Page and widgets

[LiveRoadmap](src/components/LiveRoadmap.astro) renders the [registry](src/registry.ts) pageRecipe. See [layout rules](LAYOUT.md), [learning principles](../references/learning-science.md) and [demo props](src/lib/demo.ts). Sheets mount templates on first open.

- Use [theme values](../references/schema.md#theme) on any container. Map preset to data-rm-theme and other fields to `data-rm-<key>`. Widgets accept theme, class and style.
- Use [tokens](src/styles/tokens.css), BEM, private `--_x` variables and `@layer rm.*`. Respect reduced motion. Map Phosphor icons in [icons.ts](src/lib/icons.ts). Base.astro builds the sprite.
- [livePage.ts](src/lib/livePage.ts) supplies initial props. [live/](src/lib/live/) updates widgets. Use store.ts for storage and dates.ts for local dates.
- Catch up lists overdue core topics after a start date is set. Replay through yesterday, excluding breaks and write-ups. Step ticks determine completion. Show three by default, unlocked first.

## Progress

Keep the plan read-only. Save progress immediately on device under the roadmap key. Offer undo. Apply temporary changes locally. For plan edits, provide a request the learner can copy.

“Your data” requests persistent storage and exports or restores JSON. [Backups](src/lib/live/backup.ts) and [artifact sync](src/lib/live/sync.ts) merge each key by latest write or deletion using [local timestamps](src/lib/live/local.ts). Mode, stamps, updated and backed-up stay on device.
