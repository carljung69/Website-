import { addDays, dayOf } from './dates';
import { groupByPhase, type Session } from './roadmap';
import type { ClientData } from './livePage';

type Topic = ClientData['topics'][number];

/**
 * Replay the planner's gated pass (scripts/build_roadmap.py, simulate) through yesterday.
 * The original budget stays fixed as steps are ticked, so finishing one topic late doesn't
 * silently postpone the next one. Replaying locally also handles a changed "Started on".
 */
export function plannedFinishes(
  plan: ClientData,
  start: string,
  today: string,
  sessionHours = (_day: string, hours: number) => hours,
) {
  const finishes = new Map<string, string>();
  if (!start || start >= today) return finishes;
  const kinds = new Map(plan.tracks.map((t) => [t.id, t.kind]));
  const groups = groupByPhase(plan.topics.filter((t) => t.core && t.kind !== 'checkpoint' && t.hours > 0));
  const phases = plan.phases
    .filter((p) => !p.advanced)
    .sort(
      (a, b) => (a.months?.[0] ?? 1) - (b.months?.[0] ?? 1) || (a.months?.[1] ?? 1) - (b.months?.[1] ?? 1),
    );
  const pending = new Map<string, Topic>();
  const hours = new Map<string, number>();
  for (const phase of phases) {
    for (const topic of groups.get(phase.id) ?? []) {
      pending.set(topic.id, topic);
      hours.set(topic.id, topic.hours);
    }
  }
  const prerequisite = (t: Topic) => t.prerequisites.map((id) => pending.get(id)).find(Boolean);
  function pick(lane: Session['lane'], prefer: Session['prefer'] = 'any', month: number) {
    const open = phases.filter((p) => groups.get(p.id)?.some((t) => pending.has(t.id)));
    let pool = open.filter((p) => kinds.get(p.track) === lane);
    if (!pool.length) {
      const main = open.filter((p) => ['foundation', 'main'].includes(kinds.get(p.track)!));
      if (!main.length) return;
      const other =
        lane === 'second' && main.find((p) => p.track !== main[0].track && (p.months?.[0] ?? 1) <= month);
      if (lane === 'second' && !other && prefer === 'any') prefer = 'build';
      pool = [other || main[0]];
    }
    const topics = pool.flatMap((p) => groups.get(p.id)!).filter((t) => pending.has(t.id));
    const ready = topics.filter((t) => !prerequisite(t));
    if (ready.length)
      return ready.find((t) => t.kind === prefer || (prefer === 'learn' && t.kind === 'study')) ?? ready[0];
    // All blocked. Follow the first chain, including prerequisites on other tracks.
    let topic = topics[0];
    for (let i = 0; i < pending.size; i++) {
      const parent = prerequisite(topic);
      if (!parent) return topic;
      topic = parent;
    }
  }

  for (let day = start, i = 0; day < today && pending.size && i < 5000; day = addDays(day, 1), i++) {
    if (plan.breaks.some((b) => b.from <= day && day <= b.to)) continue;
    for (const s of plan.week[dayOf(day)] ?? []) {
      if (s.lane === 'write') continue;
      let budget = sessionHours(day, s.hours);
      while (budget > 1e-6) {
        const topic = pick(s.lane, s.prefer, 1 + Math.floor(i / 30.44));
        if (!topic) break;
        const left = hours.get(topic.id)! - budget;
        if (left > 1e-6) {
          hours.set(topic.id, left);
          break;
        }
        finishes.set(topic.id, day);
        pending.delete(topic.id);
        budget = -left;
      }
    }
  }
  return finishes;
}
