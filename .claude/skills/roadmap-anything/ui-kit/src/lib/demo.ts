/**
 * Demo props built from a real roadmap file (examples/japanese-n4/roadmap.json with computed months) and
 * a fixed progress state. This is also the reference for how a skill maps roadmap JSON to widgets.
 */
import { catchUpItemsFor } from './catchUp';
import { livePage } from './livePage';
import { plannedFinishes } from './plannedFinishes';
import raw from '../../../examples/japanese-n4/roadmap.json';
import {
  DAYS,
  overall,
  phaseStats,
  topicProgress,
  topicStatus,
  trackColor,
  goalReadiness,
  demoActivity,
  type Roadmap,
  type Progress,
  type Day,
  type Lane,
} from './roadmap';

export const rm = raw as unknown as Roadmap;
export const TODAY = '2026-12-12';
export const TODAY_DOW: Day = 'sat';

export const progress: Progress = {
  startedOn: '2026-09-07',
  steps: { hira: 4, kata: 3, setup: 3, g1a: 5, g1b: 2, vocab: 2, sounds: 4 },
  activity: demoActivity(TODAY, 160),
};
// keep the demo's last two weeks on plan, so the streak widgets show a live run
for (let i = 1; i <= 14; i++) {
  const d = new Date(TODAY + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - i);
  const iso = d.toISOString().slice(0, 10);
  const planned = rm.schedule.hoursPerDay?.[DAYS[(d.getUTCDay() + 6) % 7]] ?? 0;
  progress.activity![iso] = planned ? Math.max(progress.activity![iso] ?? 0, planned) : 0;
}

export const stats = overall(rm, progress);
export const color = (trackId: string) => trackColor(rm, trackId);
export const phaseOf = (id: string) => rm.phases.find((p) => p.id === id)!;

export const headerStats = [
  { label: 'Core hours', value: `${Math.round(stats.done)} / ${stats.total}` },
  { label: 'Per week', value: `${stats.weekly} h` },
  { label: 'Plan length', value: `${stats.months} months` },
];

export const tabs = rm.tracks
  .filter((t) => t.kind !== 'foundation')
  .map((t) => {
    const ph = rm.phases.filter((p) => p.track === t.id);
    const tot = ph.reduce((s, p) => s + phaseStats(rm, p.id, progress).total, 0);
    const done = ph.reduce((s, p) => s + phaseStats(rm, p.id, progress).done, 0);
    return {
      id: t.id,
      label: t.short ?? t.name,
      color: color(t.id),
      pct: tot ? Math.round((done / tot) * 100) : 0,
    };
  });

export const phaseCards = rm.phases.map((p) => {
  const s = phaseStats(rm, p.id, progress);
  return {
    id: p.id,
    track: p.track,
    label: p.label,
    title: p.title,
    summary: p.summary,
    months: p.months,
    hours: s.total,
    pct: s.pct,
    topics: s.topics.length,
    color: color(p.track),
  };
});

export const pathNodes = (phaseId: string) =>
  rm.topics
    .filter((t) => t.phase === phaseId)
    .map((t) => ({
      id: t.id,
      title: t.title,
      kind: t.kind,
      hours: t.hours,
      status: topicStatus(t, progress, rm),
    }));

/** The whole roadmap as one prerequisite graph. A checkpoint follows the last topics of its phase. */
export const graph = (() => {
  const nodes = rm.topics.map((t) => ({
    ...pathNodes(t.phase).find((n) => n.id === t.id)!,
    color: color(phaseOf(t.phase).track),
  }));
  const edges: [string, string][] = rm.topics.flatMap((t) =>
    (t.prerequisites ?? []).map((p) => [p, t.id] as [string, string]),
  );
  rm.topics
    .filter((t) => t.kind === 'checkpoint')
    .forEach((cp) => {
      const own = rm.topics.filter((q) => q.phase === cp.phase && q.id !== cp.id);
      own
        .filter((q) => !own.some((o) => o.prerequisites?.includes(q.id)))
        .forEach((q) => edges.push([q.id, cp.id]));
    });
  return { nodes, edges: edges.filter(([a, b], i) => edges.findIndex(([x, y]) => x === a && y === b) === i) };
})();

/** The same graph for layout="lanes": one lane per track, one card per phase. */
export const lanes = {
  nodes: graph.nodes.map((n) => ({ ...n, group: rm.topics.find((t) => t.id === n.id)!.phase })),
  edges: graph.edges,
  lanes: rm.tracks.map((t) => ({ id: t.id, name: t.short ?? t.name, color: color(t.id) })),
  groups: rm.phases.map((p) => ({ id: p.id, lane: p.track, label: p.label, title: p.title })),
};

export const drawerTopics = rm.topics.map((t) => ({
  ...t,
  phaseLabel: phaseOf(t.phase).label,
  color: color(phaseOf(t.phase).track),
  stepsDone: progress.steps[t.id] ?? 0,
}));

const laneColor: Record<string, string> = {
  main: color(rm.tracks.find((t) => t.kind === 'main')!.id),
  second: color(rm.tracks.filter((t) => t.kind === 'main')[1]?.id ?? ''),
  practice: 'var(--rm-track-practice)',
  fundamentals: 'var(--rm-track-fundamentals)',
  write: 'var(--rm-ink-3)',
};
const laneName = (l: string) =>
  rm.schedule.laneNames?.[l as Lane] ??
  ({ main: 'Grammar', second: 'Listening', write: 'Write-up' } as Record<string, string>)[l] ??
  l;

export const week = Object.fromEntries(
  DAYS.map((d) => [
    d,
    (rm.schedule.week?.[d] ?? []).map((s) => ({
      lane: s.lane,
      hours: s.hours,
      label: laneName(s.lane),
      color: laneColor[s.lane],
    })),
  ]),
) as Record<Day, { lane: string; hours: number; label: string; color?: string }[]>;

/** First open core topic in a track, for the Today panel. */
function nextIn(trackKinds: string[], nth = 0) {
  const tracks = rm.tracks.filter((t) => trackKinds.includes(t.kind)).map((t) => t.id);
  const tr = tracks[Math.min(nth, tracks.length - 1)];
  const open = rm.topics.filter(
    (t) => phaseOf(t.phase).track === tr && t.kind !== 'checkpoint' && topicProgress(t, progress) < 1,
  );
  return open[0];
}
export const todaySessions = (rm.schedule.week?.[TODAY_DOW] ?? [])
  .filter((s) => s.lane !== 'write')
  .map((s) => {
    const t = s.lane === 'practice' ? nextIn(['practice']) : nextIn(['main'], s.lane === 'second' ? 1 : 0);
    const done = progress.steps[t.id] ?? 0;
    return {
      lane: laneName(s.lane),
      hours: s.hours,
      topic: t.title,
      topicId: t.id,
      step: t.steps?.[done],
      stepNo: done + 1,
      steps: t.steps?.length,
      color: laneColor[s.lane],
    };
  });

const monthsStart = new Date(progress.startedOn + 'T00:00:00Z');
export const timeline = {
  months: stats.months,
  today: 1 + (Date.parse(TODAY) - monthsStart.getTime()) / (30.44 * 864e5),
  monthLabel: (m: number) => {
    const d = new Date(monthsStart);
    d.setUTCMonth(d.getUTCMonth() + m - 1);
    return d.toLocaleString('en', { month: 'short', timeZone: 'UTC' });
  },
  rows: rm.tracks.map((t) => ({
    id: t.id,
    name: t.short ?? t.name,
    color: color(t.id),
    bars: rm.phases
      .filter((p) => p.track === t.id && p.months)
      .map((p) => ({
        id: p.id,
        label: p.label,
        title: p.title,
        from: p.months![0],
        to: p.months![1],
        pct: phaseStats(rm, p.id, progress).pct,
      })),
  })),
  milestones: (rm.milestones ?? []).map((m) => ({
    label: m.label,
    at: Math.max(...m.afterPhases.map((id) => phaseOf(id).months?.[1] ?? 0)),
  })),
};

export const goals = (rm.goals ?? []).map((g) => ({
  ...g,
  requirements: goalReadiness(rm, g, progress).map((r) => ({ label: r.label, pct: r.pct, topics: r.topics })),
}));

/** Streak from activity: consecutive days with hours > 0, ending today (today may be still empty). */
export const streak = (() => {
  const a = progress.activity!;
  const day = (i: number) => {
    const d = new Date(TODAY + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - i);
    return d.toISOString().slice(0, 10);
  };
  // a rest day (no planned hours) neither breaks nor extends a streak
  const planned = (i: number) =>
    (rm.schedule.hoursPerDay?.[DAYS[(new Date(day(i) + 'T00:00:00Z').getUTCDay() + 6) % 7]] ?? 0) > 0;
  let cur = 0;
  for (let i = 1; i < 160; i++) {
    if (a[day(i)] > 0) cur++;
    else if (planned(i)) break;
  }
  let best = 0,
    run = 0;
  for (let i = 160; i >= 1; i--) {
    if (a[day(i)] > 0) run++;
    else if (planned(i)) run = 0;
    best = Math.max(best, run);
  }
  const todayIdx = DAYS.indexOf(TODAY_DOW);
  const weekS = DAYS.map((d, i) => {
    if (i > todayIdx) return 'future' as const;
    if (i === todayIdx) return 'today' as const;
    const h = a[day(todayIdx - i)];
    if (h > 0) return 'done' as const;
    return (rm.schedule.hoursPerDay?.[d] ?? 0) > 0 ? ('missed' as const) : ('rest' as const);
  });
  return { current: cur, best: Math.max(best, cur), week: weekS };
})();

export const g1 = phaseOf('G1');

/* ---------- The study loop (references/learning-science.md) ---------- */

const isoAdd = (day: string, n: number) => {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const fmtMonth = (day: string) =>
  new Date(day + 'T00:00:00Z').toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * Review cards: the `recall` questions of finished topics. A real page keeps the schedule in
 * localStorage; here each topic gets a fixed step and due date so the demo has cards due today.
 */
export const reviewItems = (() => {
  const demoState: Record<string, [step: number, dueIn: number]> = {
    hira: [3, -2],
    kata: [2, 0],
    setup: [4, 30],
    g1a: [0, 0],
    sounds: [1, -1],
  };
  return rm.topics
    .filter((t) => t.recall?.length && topicProgress(t, progress) >= 1)
    .flatMap((t) =>
      t.recall!.map((r, i) => {
        const [step, dueIn] = demoState[t.id] ?? [0, 0];
        return {
          id: `${t.id}:${i}`,
          q: r.q,
          a: r.a,
          topic: t.title,
          topicId: t.id,
          color: color(phaseOf(t.phase).track),
          step,
          due: isoAdd(TODAY, dueIn + (i % 2)),
        };
      }),
    );
})();
export const reviewsDue = reviewItems.filter((r) => r.due <= TODAY).length;

/** Today panel extras: the when-and-where plan and where the last session stopped. */
export const todayPlan = rm.schedule.when?.[TODAY_DOW];
export const resumeNote =
  'Genki I lesson 7: the て form table on page 166. Do the drill before reading the dialogue.';

/** The first session of today, for the wrap-up. */
export const wrap = (() => {
  const s = todaySessions[0];
  const t = rm.topics.find((x) => x.id === s.topicId)!;
  return {
    topic: s.topic,
    topicId: s.topicId,
    hours: s.hours,
    color: s.color,
    nextStep: t.steps?.[(progress.steps[t.id] ?? 0) + 1] ?? '',
  };
})();

/** Weeks on plan: a week counts when all but one planned study day had some study. Rest days never count against it. */
export const weeksStreak = (() => {
  const a = progress.activity!;
  const todayIdx = DAYS.indexOf(TODAY_DOW);
  const monday = isoAdd(TODAY, -todayIdx);
  const studyDays = DAYS.filter((d) => (rm.schedule.hoursPerDay?.[d] ?? 0) > 0);
  const onPlan = (weekStart: string) => {
    const kept = DAYS.filter((d, i) => studyDays.includes(d) && (a[isoAdd(weekStart, i)] ?? 0) > 0).length;
    return kept >= studyDays.length - 1;
  };
  let current = 0;
  for (let w = 1; w < 20; w++) {
    if (onPlan(isoAdd(monday, -7 * w))) current++;
    else break;
  }
  let best = 0,
    run = 0;
  for (let w = 20; w >= 1; w--) {
    run = onPlan(isoAdd(monday, -7 * w)) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const keptThisWeek = DAYS.slice(0, todayIdx).filter(
    (d, i) => studyDays.includes(d) && (a[isoAdd(monday, i)] ?? 0) > 0,
  ).length;
  return {
    current,
    best: Math.max(best, current),
    thisWeek: { kept: keptThisWeek, needed: studyDays.length - 1 },
  };
})();

/** Weekly review for the week that just ended, with a forecast at the pace of the last four weeks. */
export const weeklyReview = (() => {
  const a = progress.activity!;
  const monday = isoAdd(TODAY, -DAYS.indexOf(TODAY_DOW));
  const lastMon = isoAdd(monday, -7);
  const planned = stats.weekly;
  const studyDays = DAYS.filter((d) => (rm.schedule.hoursPerDay?.[d] ?? 0) > 0);
  const done = DAYS.reduce((s, _, i) => s + (a[isoAdd(lastMon, i)] ?? 0), 0);
  const kept = DAYS.filter((d, i) => studyDays.includes(d) && (a[isoAdd(lastMon, i)] ?? 0) > 0).length;
  let four = 0;
  for (let i = 1; i <= 28; i++) four += a[isoAdd(monday, -i)] ?? 0;
  const pace = Math.round((four / 4) * 10) / 10;
  const remaining = stats.total - stats.done;
  // Both dates from the remaining core hours: at the planned weekly hours, and at the real pace.
  const plannedEnd = isoAdd(TODAY, Math.round((remaining / planned) * 7));
  const atPaceEnd = isoAdd(TODAY, Math.round((remaining / Math.max(0.5, pace)) * 7));
  return {
    weekLabel: `week of ${new Date(lastMon + 'T00:00:00Z').toLocaleString('en', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`,
    planned,
    done: Math.round(done * 4) / 4,
    sessions: { planned: studyDays.length, kept },
    reviews: 14,
    finished: [{ id: 'sounds', title: rm.topics.find((t) => t.id === 'sounds')!.title }],
    forecast: { planned: fmtMonth(plannedEnd), atPace: fmtMonth(atPaceEnd), pace, weeks: 4 },
    when: rm.schedule.when,
    days: studyDays,
  };
})();

/** A checkpoint built from recall questions (with answer keys), for the styleguide. */
export const s0Recall = rm.topics
  .filter((t) => t.phase === 'S0' || t.id === 'sounds')
  .flatMap((t) => t.recall ?? []);

const { client } = livePage(rm);
export const catchUpItems = catchUpItemsFor(
  client,
  plannedFinishes(client, progress.startedOn!, TODAY),
  (t) =>
    topicStatus(
      rm.topics.find((topic) => topic.id === t.id)!,
      progress,
      rm,
    ),
  (t) => progress.steps[t.id] ?? 0,
);
