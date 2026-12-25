/**
 * Demo props for every widget, as layout items. The layout lab builds random selections from
 * these, so any combination can be tried.
 */
import * as D from './demo';
import type { Item } from './layout';

/** One demo item per widget id (collections carry `items`). */
export const demo: Record<string, Item> = {
  'catch-up': { widget: 'catch-up', props: { items: D.catchUpItems } },
  'today-panel': {
    widget: 'today-panel',
    props: {
      dateLabel: 'Saturday, 12 December',
      sessions: D.todaySessions,
      plan: D.todayPlan,
      reviews: { count: D.reviewsDue, href: '#today' },
      resume: D.resumeNote,
    },
  },
  'path-map': {
    widget: 'path-map',
    props: {
      label: D.g1.label,
      title: D.g1.title,
      nodes: D.pathNodes('G1'),
      color: D.color('core'),
      amplitude: 52,
    },
  },
  'step-checklist': {
    widget: 'step-checklist',
    props: {
      topicId: 'lab-g1b',
      steps: D.rm.topics.find((t) => t.id === 'g1b')!.steps!,
      done: 2,
      doneWhen: D.rm.topics.find((t) => t.id === 'g1b')!.doneWhen,
    },
  },
  timeline: {
    widget: 'timeline',
    props: {
      rows: D.timeline.rows,
      months: D.timeline.months,
      today: D.timeline.today,
      milestones: D.timeline.milestones,
      monthLabel: D.timeline.monthLabel,
    },
  },
  'week-rhythm': {
    widget: 'week-rhythm',
    props: { week: D.week, today: D.TODAY_DOW, note: D.rm.schedule.note, when: D.rm.schedule.when },
  },
  'streak-card': {
    widget: 'streak-card',
    props: {
      current: D.weeksStreak.current,
      best: D.weeksStreak.best,
      week: D.streak.week,
      thisWeek: D.weeksStreak.thisWeek,
    },
  },
  'goal-card': {
    widget: 'goal-card',
    items: D.goals.map((g) => ({
      title: g.title,
      subtitle: g.subtitle,
      tag: g.tag,
      why: g.why,
      requirements: g.requirements,
    })),
  },
  'checkpoint-quiz': {
    widget: 'checkpoint-quiz',
    props: {
      phaseId: 'lab-G1',
      title: `${D.g1.label}: ${D.g1.title}`,
      questions: D.g1.definitionOfDone!,
      storageKey: D.rm.key,
    },
  },
  'review-queue': {
    widget: 'review-queue',
    props: { items: D.reviewItems, today: D.TODAY, storageKey: D.rm.key },
  },
  'session-wrap': { widget: 'session-wrap', props: { ...D.wrap, date: D.TODAY, storageKey: D.rm.key } },
  'weekly-review': { widget: 'weekly-review', props: { ...D.weeklyReview, storageKey: D.rm.key } },
};

export const drawer: Item = {
  widget: 'topic-drawer',
  props: { topics: D.drawerTopics, storageKey: D.rm.key },
};
