/** The sessions planned on a day, each with the topic it should work on now. */
import { dayOf } from '../dates';
import { byId, ordered, quarter, roadmap, trackOf, weekScale, type CTopic } from './data';
import { prog, status } from './progress';

export interface Sess {
  lane: string;
  label: string;
  hours: number;
  topic?: CTopic;
  color: string;
}
const tracks = new Map(roadmap.tracks.map((t) => [t.id, t]));
const track = (t: CTopic) => tracks.get(trackOf(t))!;

/** Hours are the plan's, shorter in a week set to "lighter" (data.ts weekScale).
 * Lanes map to tracks: main and second to the first open main tracks, practice and fundamentals
 * to their own when open, else main; the write lane has no topic. */
export function sessionsFor(day: string): Sess[] {
  const sessions = roadmap.week[dayOf(day)];
  if (!sessions?.length) return [];
  const remaining = ordered.filter((t) => t.core && t.kind !== 'checkpoint' && prog(t) < 1);
  const main = remaining.filter((t) => ['foundation', 'main'].includes(track(t).kind));
  const second = main.filter((t) => trackOf(t) !== trackOf(main[0]));
  const pick = (pool: CTopic[], prefer?: string) => {
    const ready = pool.filter((t) => status(t) !== 'locked');
    const match = (t: CTopic) => t.kind === prefer || (prefer === 'learn' && t.kind === 'study');
    let topic = ready.find((t) => status(t) === 'doing') ?? ready.find(match) ?? ready[0] ?? pool[0];
    // As in the month planner, work through unmet prerequisites across tracks.
    const seen = new Set<string>();
    while (topic && status(topic) === 'locked' && !seen.has(topic.id)) {
      seen.add(topic.id);
      const pre = topic.prerequisites.map((id) => byId.get(id)).find((t) => t && t.core && prog(t) < 1);
      if (!pre) break;
      topic = pre;
    }
    return topic;
  };
  const k = weekScale(day);
  return sessions.map((s0) => {
    const s = k === 1 ? s0 : { ...s0, hours: quarter(s0.hours * k) };
    if (s.lane === 'write') return { lane: s.lane, label: s.label, hours: s.hours, color: 'var(--rm-ink-3)' };
    const independent = s.lane === 'practice' || s.lane === 'fundamentals';
    const own = independent ? remaining.filter((t) => track(t).kind === s.lane) : [];
    const primary = s.lane === 'second' && second.length ? second : main;
    const phase = primary.filter((t) => t.phase === primary[0]?.phase);
    const topic = pick(own.length ? own : phase.length ? phase : remaining, s.prefer);
    return {
      lane: s.lane,
      label: topic && independent && track(topic).kind !== s.lane ? track(topic).name : s.label,
      hours: s.hours,
      topic,
      color: topic ? track(topic).color : 'var(--rm-ink-3)',
    };
  });
}
