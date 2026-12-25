/**
 * The roadmap as the page ships it (#lv-data, built by livePage.ts) and what follows from it
 * alone: lookups, the planned week, breaks and the start date.
 */
import { DAYS, groupByPhase } from '../roadmap';
import { daysBetween, mondayOf } from '../dates';
import { load } from '../store';
import type { ClientData } from '../livePage';

export type CTopic = ClientData['topics'][number];

export const roadmap: ClientData = JSON.parse(document.getElementById('lv-data')!.textContent!);
export const KEY = roadmap.key;

export const byId = new Map(roadmap.topics.map((t) => [t.id, t]));
const phases = new Map(roadmap.phases.map((p) => [p.id, p]));
export const phaseOf = (id: string) => phases.get(id)!;
export const trackOf = (t: CTopic) => phaseOf(t.phase).track;
const groups = groupByPhase(roadmap.topics);
export const phaseTopics = (id: string) => groups.get(id) ?? [];
export const ordered = roadmap.phases.flatMap((p) => phaseTopics(p.id));
export const core = roadmap.topics.filter((t) => t.core);
export const coreByPhase = groupByPhase(core);
/** Planned hours a week. */
export const weekly = DAYS.reduce((s, d) => s + (roadmap.hoursPerDay[d] ?? 0), 0);
export const studyDays = roadmap.studyDays;

/** The day the learner started: set in the top bar, else the plan's own. */
export const startDate = () => localStorage.getItem(`${KEY}:start`) || roadmap.startDate;
/** Hours studied per ISO date, as the wrap-up logs them. */
export const activity = () => load<Record<string, number>>(`${KEY}:activity`, {});

/** The planned break that contains this day, if any. */
export const breakOn = (iso: string) => roadmap.breaks.find((b) => b.from <= iso && iso <= b.to);
/** Days of planned breaks from this day on: the end dates move by that much. */
export const breakDaysFrom = (iso: string) =>
  roadmap.breaks.reduce((n, b) => {
    const a = b.from > iso ? b.from : iso;
    return b.to < a ? n : n + daysBetween(a, b.to) + 1;
  }, 0);

/**
 * The share of the planned hours for the week holding this day: 0.7 in a week the weekly review
 * set to "Lighter next week", else 1. Applied on the page itself (WeeklyReview, `applies: page`).
 */
export const LIGHTER = 0.7;
export const lighterWeek = () => {
  const p = load<{ choice?: string; at?: string } | null>(`${KEY}:week-plan`, null);
  return p?.choice === 'lighter' && p.at ? mondayOf(p.at.slice(0, 10)) : undefined;
};
export const weekScale = (iso: string, week = lighterWeek() ?? '') =>
  week && week === mondayOf(iso) ? LIGHTER : 1;
/** Hours rounded to a quarter. */
export const quarter = (h: number) => Math.max(0.25, Math.round(h * 4) / 4);
