/**
 * Types for the roadmap JSON (references/schema.md, schemaVersion 1) and small helpers that
 * turn it into widget props. Widgets never read the raw JSON themselves: a page (or the skill)
 * maps data to props with these helpers, so any widget also works with hand-written props.
 */
import type { ThemeScope } from './scope';

export type Day = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export const DAYS: Day[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_LABEL: Record<Day, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};
export const DAY_NAME: Record<Day, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

export type TrackKind = 'foundation' | 'main' | 'fundamentals' | 'practice';
export type TopicKind = 'learn' | 'build' | 'study' | 'checkpoint';
export type Tier = 'core' | 'advanced' | 'optional';
export type Status = 'done' | 'doing' | 'todo' | 'locked';

// The roadmap JSON. These types mirror ../../../references/roadmap.schema.json field for field;
// scripts/check-schema.mjs (npm run check) fails when the two disagree.
export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  short?: string;
  description?: string;
}
export interface Phase {
  id: string;
  track: string;
  label: string;
  title: string;
  summary: string;
  months?: [number, number];
  advanced?: boolean;
  goals?: string[];
  definitionOfDone: string[];
}
export interface Resource {
  title: string;
  url?: string;
  note?: string;
}
export interface Topic {
  id: string;
  phase: string;
  kind: TopicKind;
  title: string;
  hours?: number;
  tier?: Tier;
  what?: string;
  why?: string;
  prerequisites?: string[];
  steps?: string[];
  outOfScope?: string;
  doneWhen: string;
  resources?: Resource[];
  goals?: string[];
  usedBy?: string[];
  /** 2-4 questions with short answers; they come back in the review queue once the topic is done. */
  recall?: Recall[];
}
export interface Recall {
  q: string;
  a: string;
}
export interface GoalRequirement {
  label: string;
  topics: string[];
}
export type GoalTag = 'Bridge' | 'Primary' | 'Secondary' | 'Stretch' | 'Goal' | 'Option' | 'Longterm';
export interface Goal {
  id: string;
  title: string;
  subtitle?: string;
  tag?: GoalTag;
  why: string;
  meta?: string;
  url?: string;
  requirements?: GoalRequirement[];
}
export type Lane = 'main' | 'second' | 'fundamentals' | 'practice' | 'write';
export interface Session {
  lane: Lane;
  hours: number;
  label: string;
  prefer?: 'learn' | 'build' | 'any';
  text?: string;
}
export interface Break {
  from: string;
  to: string;
  label?: string;
}
export interface WriteUp {
  hours?: number;
  day?: Day;
  title: string;
  note?: string;
}
export interface Schedule {
  hoursPerDay?: Partial<Record<Day, number>>;
  week?: Partial<Record<Day, Session[]>>;
  writeUp?: WriteUp;
  laneNames?: Partial<Record<Lane, string>>;
  note?: string;
  paceRates?: number[];
  /** When and where each study day happens: an if-then plan ("After dinner, 19:30, at the desk"). */
  when?: Partial<Record<Day, string>>;
  /** The day the plan starts (YYYY-MM-DD); the page uses it until the person sets their own. */
  startDate?: string;
  /** Known gaps with no study; days inside them get no sessions. */
  breaks?: Break[];
}
/** Answers from the intake. Not shown, except background in the header. */
export interface Learner {
  background?: string;
  outcome?: string;
  hoursPerWeek?: number;
  deadline?: string;
  horizon?: string;
  learningStyle?: string;
  constraints?: string;
  notes?: string;
}
export interface Labels {
  goals?: string;
  goal?: string;
  goalsAll?: string;
  kinds?: Partial<Record<TopicKind, string>>;
  milestonesRow?: string;
  primaryPath?: string;
  dodBar?: string;
}
export interface Milestone {
  label: string;
  afterPhases: string[];
}
export interface About {
  summary?: string;
  glossaryTitle?: string;
  glossary?: [string, string][];
  howTo?: string[];
}
export interface Notes {
  goals?: string;
  schedule?: string;
  footer?: string;
}
export interface Roadmap {
  $schema?: string;
  schemaVersion: 1;
  title: string;
  key?: string;
  /** One or two characters for the page bar. Default: the first letter of the title. */
  logo?: string;
  /** Language of the content, a BCP 47 tag. Default 'en'. */
  language?: string;
  /** Page look: a kit theme config (README, Theme). Default: precision, dark. */
  theme?: ThemeScope;
  learner?: Learner;
  schedule: Schedule;
  labels?: Labels;
  tracks: Track[];
  phases: Phase[];
  topics: Topic[];
  goals?: Goal[];
  primaryGoal?: string;
  milestones?: Milestone[];
  about?: About;
  notes?: Notes;
}

/** Where a roadmap's progress is saved: `key`, or the title without spaces and punctuation. Never changes once in use. */
export const storageKey = (rm: Pick<Roadmap, 'key' | 'title'>) => rm.key ?? rm.title.replace(/\W+/g, '');

/** Progress state, as the page stores it: ticked steps per topic. */
export interface Progress {
  steps: Record<string, number>;
  startedOn?: string;
  activity?: Record<string, number>;
}

/** CSS colour token for a track, by its kind and its order among main tracks. */
export function trackColor(rm: Roadmap, trackId: string): string {
  const t = rm.tracks.find((x) => x.id === trackId);
  if (!t) return 'var(--rm-ink-3)';
  if (t.kind === 'foundation') return 'var(--rm-track-foundation)';
  if (t.kind === 'fundamentals') return 'var(--rm-track-fundamentals)';
  if (t.kind === 'practice') return 'var(--rm-track-practice)';
  const i = rm.tracks.filter((x) => x.kind === 'main').findIndex((x) => x.id === trackId);
  return `var(--rm-track-${Math.min(i, 3) + 1})`;
}

export const hoursOf = (t: Topic) => (t.kind === 'checkpoint' ? 0 : (t.hours ?? 0));
export const isCore = (t: Topic, rm: Roadmap) =>
  (t.tier ?? (rm.phases.find((p) => p.id === t.phase)?.advanced ? 'advanced' : 'core')) === 'core';

/** Preserve topic order within each phase, on the server and in the live page. */
export function groupByPhase<T extends { phase: string }>(topics: T[]) {
  const grouped = new Map<string, T[]>();
  for (const topic of topics) {
    const group = grouped.get(topic.phase);
    if (group) group.push(topic);
    else grouped.set(topic.phase, [topic]);
  }
  return grouped;
}

export function topicProgress(t: Topic, p: Progress): number {
  const n = t.steps?.length ?? 0;
  if (!n) return (p.steps[t.id] ?? 0) > 0 ? 1 : 0;
  return Math.min(1, (p.steps[t.id] ?? 0) / n);
}

export function topicStatus(t: Topic, p: Progress, rm: Roadmap): Status {
  const v = topicProgress(t, p);
  if (v >= 1) return 'done';
  if (v > 0) return 'doing';
  // a checkpoint opens when every other topic of its phase is done
  if (
    t.kind === 'checkpoint' &&
    rm.topics.some(
      (q) => q.phase === t.phase && q.id !== t.id && q.kind !== 'checkpoint' && topicProgress(q, p) < 1,
    )
  )
    return 'locked';
  const pre = t.prerequisites ?? [];
  const blocked = pre.some((id) => {
    const q = rm.topics.find((x) => x.id === id);
    return q ? topicProgress(q, p) < 1 : false;
  });
  return blocked ? 'locked' : 'todo';
}

export function phaseStats(rm: Roadmap, phaseId: string, p: Progress) {
  const topics = rm.topics.filter((t) => t.phase === phaseId && isCore(t, rm));
  const total = topics.reduce((s, t) => s + hoursOf(t), 0);
  const done = topics.reduce((s, t) => s + hoursOf(t) * topicProgress(t, p), 0);
  return { topics, total, done, pct: total ? Math.round((done / total) * 100) : 0 };
}

export function overall(rm: Roadmap, p: Progress) {
  const core = rm.topics.filter((t) => isCore(t, rm));
  const total = core.reduce((s, t) => s + hoursOf(t), 0);
  const done = core.reduce((s, t) => s + hoursOf(t) * topicProgress(t, p), 0);
  const weekly = rm.schedule.hoursPerDay
    ? Object.values(rm.schedule.hoursPerDay).reduce((s, h) => s + (h ?? 0), 0)
    : Object.values(rm.schedule.week ?? {}).reduce(
        (s, day) => s + (day ?? []).reduce((a, x) => a + x.hours, 0),
        0,
      );
  const months = Math.max(0, ...rm.phases.map((ph) => ph.months?.[1] ?? 0));
  return {
    total,
    done,
    pct: total ? Math.round((done / total) * 100) : 0,
    weekly,
    months,
    topics: core.length,
    doneTopics: core.filter((t) => topicProgress(t, p) >= 1).length,
  };
}

export function goalReadiness(rm: Roadmap, goal: Goal, p: Progress) {
  return (goal.requirements ?? []).map((r) => {
    const ts = r.topics.map((id) => rm.topics.find((t) => t.id === id)).filter(Boolean) as Topic[];
    const total = ts.reduce((s, t) => s + Math.max(1, hoursOf(t)), 0);
    const done = ts.reduce((s, t) => s + Math.max(1, hoursOf(t)) * topicProgress(t, p), 0);
    return { label: r.label, pct: total ? Math.round((done / total) * 100) : 0, topics: ts.length };
  });
}

/** Review gaps in days: each "Got it" moves an item one step on; "Missed" sends it back to the start. */
export const REVIEW_GAPS = [1, 3, 7, 21, 60];

/** Deterministic demo activity (hours per ISO date) for the streak and weekly review. */
export function demoActivity(endISO: string, days = 140, seed = 7): Record<string, number> {
  const out: Record<string, number> = {};
  let s = seed;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const end = new Date(endISO + 'T00:00:00Z');
  for (let i = 0; i < days; i++) {
    const d = new Date(end);
    d.setUTCDate(end.getUTCDate() - i);
    const dow = d.getUTCDay();
    const base = dow === 6 ? 2.5 : dow === 5 ? 0 : 1;
    const r = rnd();
    out[d.toISOString().slice(0, 10)] = r < 0.18 ? 0 : Math.round(base * (0.5 + r) * 2) / 2;
  }
  return out;
}
