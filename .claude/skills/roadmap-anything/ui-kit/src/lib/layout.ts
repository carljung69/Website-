/**
 * Page layout for any choice of widgets (rules: ui-kit/LAYOUT.md).
 *
 * A page is sections; a section is rows; a row is one of five patterns on a 12-column grid:
 *   full        [12]
 *   main-rail   [8 | 4]   the rail is a stack of 1–3 small widgets, bottoms aligned
 *   rail-main   [4 | 8]
 *   halves      [6 | 6]
 *   thirds      [4 | 4 | 4]
 *   collection  [12] holding N cards of one widget in equal columns (rings, phase cards, goals)
 * Every row fills the full width, so no row ends short of the right edge. The packer keeps the
 * author's order; it only decides which neighbours share a row.
 */
import { widgets, type WidgetLayout } from '../registry';

export type Size = 'full' | 'main' | 'half' | 'side';
export type Pattern = 'full' | 'main-rail' | 'rail-main' | 'halves' | 'thirds' | 'collection';

export interface Item {
  /** Registry id, e.g. "today-panel". */
  widget: string;
  props?: Record<string, unknown>;
  /** Collections: one props object per card. */
  items?: Record<string, unknown>[];
  /** Named slot rendered in place of a widget (for composite content such as track panels). */
  slot?: string;
  /** Override the registry's sizes for this item. */
  sizes?: Size[];
}
export interface Cell {
  item: Item;
  size: Size;
  surface: WidgetLayout['surface'];
}
export interface Row {
  pattern: Pattern;
  cells: Cell[];
  rail?: Cell[];
  cols?: number;
}

const meta = (id: string) => {
  const w = widgets.find((x) => x.id === id);
  if (!w) throw new Error(`layout: unknown widget "${id}"`);
  return w.layout;
};
const sizesOf = (it: Item): Size[] => it.sizes ?? meta(it.widget).sizes;
const can = (it: Item | undefined, s: Size) => !!it && !isCollection(it) && sizesOf(it).includes(s);
const isCollection = (it: Item) => !!it.items || meta(it.widget).collection === true;
const cell = (item: Item, size: Size): Cell => ({
  item,
  size,
  surface: item.slot ? 'own' : meta(item.widget).surface,
});

/** Columns for a collection: the most columns that fit (maxCols) that leave the fewest empty slots. */
export function collectionCols(n: number, maxCols: number): number {
  if (n <= maxCols) return n;
  let best = maxCols,
    bestEmpty = Infinity;
  for (let c = maxCols; c >= Math.max(2, maxCols - 1); c--) {
    const empty = (c - (n % c)) % c;
    if (empty < bestEmpty) {
      best = c;
      bestEmpty = empty;
    }
  }
  return best;
}

export function pack(items: Item[]): Row[] {
  const list = items.filter((it) => it.slot || meta(it.widget).surface !== 'overlay');
  const rows: Row[] = [];
  let i = 0;
  while (i < list.length) {
    const a = list[i],
      b = list[i + 1],
      c = list[i + 2];

    // 1. Collections and full-only widgets take a row alone.
    if (isCollection(a)) {
      const n = a.items?.length ?? 1;
      rows.push({
        pattern: 'collection',
        cells: [cell(a, 'full')],
        cols: collectionCols(n, meta(a.widget).maxCols ?? 3),
      });
      i++;
      continue;
    }
    if (
      (sizesOf(a)[0] === 'full' && !can(b, 'side')) ||
      (sizesOf(a).length === 1 && sizesOf(a)[0] === 'full')
    ) {
      rows.push({ pattern: 'full', cells: [cell(a, 'full')] });
      i++;
      continue;
    }

    // 2. A main widget takes the side widgets after it as its rail (up to 3).
    if (can(a, 'main') && can(b, 'side') && sizesOf(a)[0] !== 'half') {
      const rail: Cell[] = [];
      let j = i + 1;
      while (rail.length < 3 && can(list[j], 'side') && !can(list[j], 'main'))
        rail.push(cell(list[j++], 'side'));
      if (!rail.length) rail.push(cell(list[j++], 'side'));
      rows.push({ pattern: 'main-rail', cells: [cell(a, 'main')], rail });
      i = j;
      continue;
    }

    // 3. Side widgets before a main widget become a left rail.
    if (can(a, 'side') && sizesOf(a)[0] === 'side') {
      const rail: Cell[] = [];
      let j = i;
      while (rail.length < 3 && can(list[j], 'side') && sizesOf(list[j])[0] === 'side')
        rail.push(cell(list[j++], 'side'));
      if (rail.length && can(list[j], 'main')) {
        rows.push({ pattern: 'rail-main', cells: [cell(list[j], 'main')], rail });
        i = j + 1;
        continue;
      }
    }

    // 4. Three small widgets: thirds. Two: halves.
    if ([a, b, c].every((x) => can(x, 'side') && sizesOf(x!)[0] === 'side')) {
      rows.push({ pattern: 'thirds', cells: [cell(a, 'side'), cell(b!, 'side'), cell(c!, 'side')] });
      i += 3;
      continue;
    }
    if (can(a, 'half') && can(b, 'half')) {
      rows.push({ pattern: 'halves', cells: [cell(a, 'half'), cell(b!, 'half')] });
      i += 2;
      continue;
    }
    if (can(a, 'main') && can(b, 'side')) {
      rows.push({ pattern: 'main-rail', cells: [cell(a, 'main')], rail: [cell(b!, 'side')] });
      i += 2;
      continue;
    }
    if (can(a, 'side') && can(b, 'main')) {
      rows.push({ pattern: 'rail-main', cells: [cell(b!, 'main')], rail: [cell(a, 'side')] });
      i += 2;
      continue;
    }

    // 5. An orphan joins the row before it when that row has room, else takes a full row.
    const prev = rows[rows.length - 1];
    if (can(a, 'side') && prev?.rail && prev.rail.length < 3) {
      prev.rail.push(cell(a, 'side'));
      i++;
      continue;
    }
    if (can(a, 'side') && prev?.pattern === 'halves' && prev.cells.every((x) => can(x.item, 'side'))) {
      prev.pattern = 'thirds';
      prev.cells = [...prev.cells.map((x) => ({ ...x, size: 'side' as Size })), cell(a, 'side')];
      i++;
      continue;
    }
    rows.push({ pattern: 'full', cells: [cell(a, 'full')] });
    i++;
  }
  return rows;
}
