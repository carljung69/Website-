# Widget layout

[RoadmapLayout](src/components/layout/RoadmapLayout.astro) renders header, ordered sections and overlays. Pass only used widgets. Let the [packer](src/lib/layout.ts) and [CSS](src/styles/layout.css) handle placement. Named slots use `.rm-row[data-pattern] > .rm-row__grid > .rm-cell`.

## Grid

- 12 columns, max 1200px, side padding 16–32px. Use `--rm-gutter` throughout. Separate sections by 72px. Start with h2 and an optional short lead.
- Set preferred `layout.sizes` in [registry](src/registry.ts) or override per item. Full spans 12, main 8, half 6, side 4.
- Preserve order. Pair main with up to three stacked side widgets on either side. Group halves in pairs and sides in thirds. Fill spare space or give leftovers a full row.
- Collections get a row with the fewest empty slots up to maxCols. Stretch cells and the final rail widget to align bottoms.
- Below 900px, thirds wrap 2+1, rails move below main and collections use two columns. Below 640px use one column in source order.

## Add a widget

1. Set `layout.surface` to card (.rm-card root), panel (cell supplies card), own or overlay. Avoid nested cards and outer margins.
2. Use `--rm-card-pad` and `--rm-space-4` gaps. Put optional eyebrow above h3 at `--rm-text-lg`, metadata right. Use .rm-num for numbers and base.css controls.
3. Pin the final action bottom left with `data-rm-foot` and ≥44px height.
4. Register in [allWidgets](src/components/widgets/index.ts) and [demo](src/lib/demoPage.ts). Test `/lab/layouts/`, including 370px side cards.
