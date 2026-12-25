/**
 * Reviews on the live page (references/learning-science.md, principles 1–2). A finished topic's
 * recall cards enter the review schedule (`<key>:review`, the ReviewQueue's own) the day after
 * this device first sees the topic done; the queue takes them from there on growing gaps.
 */
import { addDays, today } from '../dates';
import { load, save } from '../store';
import { KEY, roadmap } from './data';
import { prog } from './progress';

type Sched = Record<string, { step: number; due: string }>;
/** The ids of every topic's cards, as livePage.ts gives them to the ReviewQueue. */
const cardIds = (t: (typeof roadmap.topics)[number]) =>
  Array.from({ length: t.recall }, (_, i) => `${t.id}:${i}`);
/** Puts the cards of newly finished topics in the schedule, due tomorrow. Saves only on a change. */
export function seedReviews() {
  const sched = load<Sched>(`${KEY}:review`, {});
  const due = addDays(today(), 1);
  let changed = false;
  for (const t of roadmap.topics) {
    if (!t.recall || prog(t) < 1) continue;
    for (const id of cardIds(t))
      if (!sched[id]) {
        sched[id] = { step: 0, due };
        changed = true;
      }
  }
  if (changed) save(`${KEY}:review`, sched);
}
