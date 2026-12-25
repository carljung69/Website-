/**
 * A live roadmap page: maps any roadmap JSON to kit widget props for the first paint (no progress
 * yet), plus the compact data the client layer (`live.ts`) needs to repaint every widget from the
 * progress saved in the browser. demo.ts maps a fixed demo state; this maps a person's real page.
 */
import {
  DAYS,
  DAY_NAME,
  hoursOf,
  isCore,
  overall,
  phaseStats,
  storageKey,
  trackColor,
  groupByPhase,
  type Progress,
  type Roadmap,
  type Session,
  type Topic,
} from './roadmap';
import { pageRecipe } from '../registry';
import type { Item } from './layout';
import type { Section } from '../components/layout/RoadmapLayout.astro';

const EMPTY: Progress = { steps: {} };

/** Topics without steps get one, so the drawer can still mark them done. */
const withSteps = (t: Topic): Topic =>
  t.steps?.length
    ? t
    : { ...t, steps: [t.doneWhen ? 'Meet the “Done when” check below.' : 'Finish this topic.'] };

export function livePage(raw: Roadmap) {
  const week = raw.schedule.week ?? {};
  const hoursPerDay =
    raw.schedule.hoursPerDay ??
    Object.fromEntries(DAYS.map((d) => [d, (week[d] ?? []).reduce((s, x) => s + x.hours, 0)]));
  const rm: Roadmap = {
    ...raw,
    topics: raw.topics.map(withSteps),
    schedule: { ...raw.schedule, hoursPerDay },
  };
  const key = storageKey(rm);
  const colors = new Map(rm.tracks.map((t) => [t.id, trackColor(rm, t.id)]));
  const color = (trackId: string) => colors.get(trackId) ?? 'var(--rm-ink-3)';
  const phases = new Map(rm.phases.map((p) => [p.id, p]));
  const phaseOf = (id: string) => phases.get(id)!;
  const stats = overall(rm, EMPTY);
  const mains = rm.tracks.filter((t) => t.kind === 'main');

  const laneColor: Record<string, string> = {
    main: color(mains[0]?.id ?? ''),
    second: color(mains[1]?.id ?? ''),
    practice: 'var(--rm-track-practice)',
    fundamentals: 'var(--rm-track-fundamentals)',
    write: 'var(--rm-ink-3)',
  };
  const laneName = (s: Session) => rm.schedule.laneNames?.[s.lane] ?? s.label ?? s.lane;
  const weekBlocks = Object.fromEntries(
    DAYS.map((day) => [
      day,
      (week[day] ?? []).map((s) => ({
        lane: s.lane,
        hours: s.hours,
        label: laneName(s),
        color: laneColor[s.lane],
        prefer: s.prefer,
      })),
    ]),
  );

  const nodes = rm.topics.map((t) => ({
    id: t.id,
    title: t.title,
    kind: t.kind,
    hours: t.hours,
    status: 'todo' as const,
    color: color(phaseOf(t.phase).track),
    group: t.phase,
  }));
  const edges: [string, string][] = rm.topics.flatMap((t) =>
    (t.prerequisites ?? []).map((p) => [p, t.id] as [string, string]),
  );
  // A checkpoint follows the last topics of its phase.
  for (const topics of groupByPhase(rm.topics).values()) {
    const checkpoint = topics.find((t) => t.kind === 'checkpoint');
    if (!checkpoint) continue;
    const own = topics.filter((t) => t !== checkpoint);
    const prerequisites = new Set(own.flatMap((t) => t.prerequisites ?? []));
    for (const t of own) if (!prerequisites.has(t.id)) edges.push([t.id, checkpoint.id]);
  }
  const map = {
    nodes,
    edges,
    lanes: rm.tracks
      .filter((t) => rm.phases.some((p) => p.track === t.id))
      .map((t) => ({ id: t.id, name: t.short ?? t.name, color: color(t.id) })),
    groups: rm.phases.map((p) => ({ id: p.id, lane: p.track, label: p.id, title: p.title })),
  };
  /** The track rail over the lane map: each lane's name, colour and topic count. */
  const rail = map.lanes.map((l) => ({
    name: l.name,
    color: l.color,
    total: nodes.filter((n) => phaseOf(n.group).track === l.id).length,
  }));

  const header: Item = {
    widget: 'roadmap-header',
    props: {
      title: rm.title,
      pct: 0,
      stats: [
        { label: 'Core hours', value: `0 / ${stats.total}` },
        { label: 'Per week', value: `${stats.weekly} h` },
        { label: 'Plan length', value: `${stats.months} months` },
      ],
    },
  };

  const firstTopic = rm.topics.find((t) => t.kind !== 'checkpoint')!;
  const studyDays = DAYS.filter((d) => (hoursPerDay[d] ?? 0) > 0);
  const quizPhases = rm.phases.filter((p) => p.definitionOfDone?.length);
  const writeUp = rm.schedule.writeUp;
  /** The write-up's day: its own, or the day of the week that has the write lane. */
  const writeDay = writeUp?.day ?? DAYS.find((d) => week[d]?.some((s) => s.lane === 'write'));

  const timeline = {
    months: stats.months,
    monthLabel: (m: number) => `M${m}`,
    today: 1,
    rows: rm.tracks.map((t) => ({
      id: t.id,
      name: t.short ?? t.name,
      color: color(t.id),
      bars: rm.phases
        .filter((p) => p.track === t.id && p.months)
        .map((p) => ({
          id: p.id,
          label: p.id,
          title: p.title,
          from: p.months![0],
          to: p.months![1],
          pct: 0,
        })),
    })),
    milestones: (rm.milestones ?? []).map((m) => ({
      label: m.label,
      at: Math.max(...m.afterPhases.map((id) => phaseOf(id).months?.[1] ?? 0)),
    })),
  };
  const goals = (rm.goals ?? []).map((g) => ({
    title: g.title,
    subtitle: g.subtitle,
    tag: g.tag,
    why: g.why,
    meta: g.meta,
    href: g.url,
    requirements: (g.requirements ?? []).map((r) => ({ label: r.label, pct: 0, topics: r.topics.length })),
  }));

  /**
   * Every topic's recall cards, unscheduled: the client layer (live/reviews.ts) schedules a topic's
   * cards when it is done. A topic with no recall gets one card that asks for it from memory.
   */
  const recallOf = (t: Topic) =>
    t.recall?.length
      ? t.recall
      : [
          {
            q: `Without looking: what can you now do or explain from “${t.title}”? Say or write it.`,
            a: t.doneWhen ? `Check it against “Done when”: ${t.doneWhen}` : undefined,
          },
        ];
  const reviewTopics = rm.topics.filter((t) => t.kind !== 'checkpoint');
  const reviewItems = reviewTopics.flatMap((t) =>
    recallOf(t).map((r, i) => ({
      id: `${t.id}:${i}`,
      q: r.q,
      a: r.a,
      topic: t.title,
      topicId: t.id,
      color: color(phaseOf(t.phase).track),
    })),
  );

  const weeklyReview = {
    weekLabel: 'last week',
    planned: stats.weekly,
    done: 0,
    sessions: { planned: studyDays.length, kept: 0 },
    forecast: { planned: '…', atPace: '…', pace: 0, weeks: 4 },
    when: rm.schedule.when,
    days: studyDays,
    storageKey: key,
    roadmapTitle: rm.title,
  };

  /**
   * What fills each section of pageRecipe. Slot items are composite content LiveRoadmap renders
   * itself (the weekly review, the due checkpoint card, the lane map).
   */
  const items: Record<string, Item[]> = {
    sessions: [
      {
        widget: 'today-panel',
        props: { dateLabel: 'Today', sessions: [], restMessage: 'Loading today’s sessions…' },
      },
      {
        widget: 'streak-card',
        props: {
          current: 0,
          best: 0,
          week: DAYS.map(() => 'future'),
          thisWeek: { kept: 0, needed: Math.max(1, studyDays.length - 1) },
        },
      },
      {
        widget: 'session-wrap',
        props: {
          topic: firstTopic.title,
          topicId: firstTopic.id,
          hours: 1,
          storageKey: key,
          color: laneColor.main,
        },
      },
    ],
    'catch-up': [{ widget: 'catch-up' }],
    'due-reviews': [
      {
        widget: 'review-queue',
        props: { items: reviewItems, storageKey: key, title: 'Recall practice' },
        sizes: ['full'],
      },
    ],
    'due-check': [{ widget: 'checkpoint-quiz', slot: 'check-today', sizes: ['full'] }],
    lanes: [{ widget: 'path-map', slot: 'map', sizes: ['full'] }],
    'plan-week': [
      { widget: 'weekly-review', slot: 'review-plan', sizes: ['half'] },
      {
        widget: 'week-rhythm',
        props: {
          week: weekBlocks,
          note: writeUp
            ? `${writeDay ? `${DAY_NAME[writeDay]} write-up` : 'Write-up'}: ${writeUp.title}.`
            : undefined,
          when: rm.schedule.when,
        },
      },
    ],
    'plan-schedule': [{ widget: 'timeline', props: timeline }],
    'goal-cards': [{ widget: 'goal-card', items: goals }],
  };
  /** Section text the roadmap can override. */
  const leads: Record<string, string | undefined> = { 'goal-cards': rm.notes?.goals };

  /** The views of pageRecipe; Goals only when the roadmap has goals. */
  const views = pageRecipe
    .filter((v) => v.id !== 'goals' || goals.length)
    .map((v, i) => ({
      id: v.id,
      label: v.label,
      header: i === 0 ? header : undefined,
      sections: v.sections.map((s): Section => ({
        id: s.id,
        title: s.title,
        lead: leads[s.id] ?? s.lead,
        items: items[s.id] ?? [],
      })),
    }));

  /** Props of the one TopicDrawer that holds every topic. */
  const drawer = {
    storageKey: key,
    topics: rm.topics.map((t) => ({
      ...t,
      phaseLabel: t.phase,
      color: color(phaseOf(t.phase).track),
      stepsDone: 0,
    })),
  };

  /** What the client needs to repaint (kept small: no prose but titles and steps). */
  const client = {
    key,
    title: rm.title,
    months: stats.months,
    tracks: rm.tracks.map((t) => ({ id: t.id, name: t.short ?? t.name, kind: t.kind, color: color(t.id) })),
    phases: rm.phases.map((p) => ({
      id: p.id,
      track: p.track,
      title: p.title,
      months: p.months,
      advanced: !!p.advanced,
    })),
    topics: rm.topics.map((t) => ({
      id: t.id,
      phase: t.phase,
      kind: t.kind,
      title: t.title,
      hours: hoursOf(t),
      core: isCore(t, rm),
      prerequisites: t.prerequisites ?? [],
      steps: t.steps!,
      /** Review cards (ids `<topic>:<i>`); none for a checkpoint. */
      recall: t.kind === 'checkpoint' ? 0 : t.recall?.length || 1,
    })),
    goals: (rm.goals ?? []).map((g) => (g.requirements ?? []).map((r) => r.topics)),
    week: weekBlocks,
    hoursPerDay,
    laneColor,
    when: rm.schedule.when ?? {},
    writeUp: rm.schedule.writeUp?.title,
    quizzes: quizPhases.map((p) => ({ id: p.id, questions: p.definitionOfDone!.length })),
    studyDays,
    startDate: rm.schedule.startDate ?? '',
    breaks: rm.schedule.breaks ?? [],
  };

  return {
    rm,
    key,
    views,
    weeklyReview,
    drawer,
    map,
    rail,
    client,
    quizPhases,
    phaseStats: (id: string) => phaseStats(rm, id, EMPTY),
  };
}

/** The data `live.ts` reads from the page (#lv-data). */
export type ClientData = ReturnType<typeof livePage>['client'];
