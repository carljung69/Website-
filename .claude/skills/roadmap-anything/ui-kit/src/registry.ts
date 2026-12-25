/**
 * The widget catalogue. The styleguide renders from it and /registry.json publishes it, so a skill
 * can pick widgets for a person's roadmap by what they need (`use`) and where data comes from (`data`).
 *
 * The list is in priority order: the study loop first, in the order a session runs it, then
 * orientation. `n` is the rank.
 *
 * `role` says how much a widget matters for learning (references/learning-science.md):
 *   core        part of the study loop (plan, today, review, wrap up, check). Every page has these.
 *   support     orientation or motivation. Add when there is room.
 * `evidence` is the one-line reason, with the principle number from learning-science.md.
 * `local` is what it saves on the person's device and what it leaves to the plan file (README, Local first).
 */
export interface WidgetMeta {
  n: number;
  id: string;
  name: string;
  file: string;
  summary: string;
  use: string[];
  data: string;
  role: 'core' | 'support';
  /**
   * Local first: what it saves on this device, and what it cannot do from the page. The page
   * changes progress (in the browser, synced when published as an artifact); the plan is the
   * roadmap file, which only the skill changes.
   */
  local: string;
  /** How the page layout may place it (src/lib/layout.ts, LAYOUT.md). */
  layout: WidgetLayout;
  evidence: string;
  props: [name: string, type: string, note: string][];
  events?: string[];
}

/**
 * sizes: the column widths it reads well at, preferred first (full 12, main 8, half 6, side 4 of 12).
 * surface: 'card' it is a card; 'panel' it is bare and the layout puts it on a card surface;
 *          'own' it brings its own structure and sits on the page; 'overlay' it is not in the flow.
 * collection: several of it render as equal cards in one row (maxCols at full width).
 */
export interface WidgetLayout {
  sizes: ('full' | 'main' | 'half' | 'side')[];
  surface: 'card' | 'panel' | 'own' | 'overlay';
  collection?: boolean;
  maxCols?: number;
}

export const widgets: WidgetMeta[] = [
  {
    n: 1,
    id: 'today-panel',
    name: 'Today panel',
    file: 'TodayPanel.astro',
    summary: 'Today’s sessions, each with its topic and the next step to do.',
    use: ['overview', 'daily use'],
    data: 'schedule.week[today] + first open topic per lane; schedule.when; review queue count; last wrap-up',
    layout: { sizes: ['main', 'half'], surface: 'card' },
    role: 'core',
    local: 'Read-only. Reads ticked steps, the wrap-up log and a lighter week from this device.',
    evidence:
      'Reviews first, then one concrete step per session, with when and where and where you stopped (2, 4, 6).',
    props: [
      ['dateLabel', 'string', ''],
      ['sessions', '{lane, hours, topic, topicId, step, stepNo, steps, color}[]', ''],
      ['restMessage', 'string', 'Shown on a day with no sessions'],
      ['plan', 'string', 'When and where today (schedule.when[today])'],
      ['reviews', '{count, minutes?, href?}', 'Due reviews; listed first'],
      ['resume', 'string', 'Where the last session stopped'],
      ['away', 'number', 'Days since the last session; 7+ shows a welcome back'],
      ['startHref', 'string', ''],
    ],
    events: ['rm:open-topic'],
  },
  {
    n: 2,
    id: 'review-queue',
    name: 'Review queue',
    file: 'ReviewQueue.astro',
    summary:
      'Finished topics come back as recall questions on growing gaps, mixed across topics. Answer, reveal, rate.',
    use: ['daily use', 'every roadmap with finished topics'],
    data: 'topic.recall of done topics (live page: a "from memory" card when a topic has none); due = the day after the topic is first done on this device; checkpoint misses via rm:review',
    layout: { sizes: ['side', 'half'], surface: 'card' },
    role: 'core',
    local: 'Saves the review schedule on this device (<key>:review, review-extra).',
    evidence:
      'Practice testing and spaced practice are the two highest-utility techniques (1, 2); mixing topics helps (2).',
    props: [
      [
        'items',
        '{id, q, a, topic, topicId, color, step, due}[]',
        'due: ISO date; step: index into the gaps 1, 3, 7, 21, 60 d',
      ],
      ['today', 'ISO date', 'Default: visitor’s date'],
      ['storageKey', 'string', ''],
      ['title', 'string', ''],
      ['limit', 'number', 'Cards per sitting, default 12'],
      ['emptyText', 'string', ''],
    ],
    events: ['rm:reviewed', 'rm:reviews-done', 'rm:open-topic'],
  },
  {
    n: 3,
    id: 'step-checklist',
    name: 'Step checklist',
    file: 'StepChecklist.astro',
    summary: 'A topic’s steps as checkboxes, saved in the browser, with its “done when”.',
    use: ['topic detail', 'standalone tasks'],
    data: 'topic.steps, topic.doneWhen',
    layout: { sizes: ['half', 'side'], surface: 'panel' },
    role: 'core',
    local: 'Saves ticks on this device (<key>:steps:<topic>).',
    evidence:
      'Physically recording progress increases goal attainment (5). Steps should make you produce, not reread (1).',
    props: [
      ['topicId', 'string', ''],
      ['steps', 'string[]', ''],
      ['done', 'number', 'Server-side initial count'],
      ['doneWhen', 'string', ''],
      ['storageKey', 'string', ''],
    ],
    events: ['rm:steps'],
  },
  {
    n: 4,
    id: 'topic-drawer',
    name: 'Topic drawer',
    file: 'TopicDrawer.astro',
    summary: 'A side sheet with what, why, steps, done when, resources and prerequisites.',
    use: ['every roadmap (one per page)'],
    data: 'topics (full objects)',
    layout: { sizes: ['full'], surface: 'overlay' },
    role: 'core',
    local: 'Ticks steps on this device. Resources are links out and need a connection.',
    evidence: 'Holds steps, "done when" and resources; "Not here" keeps people out of rabbit holes.',
    props: [
      ['topics', 'Topic[]', 'All topics the page can open'],
      ['storageKey', 'string', 'Roadmap key'],
      ['side', "'right' | 'left'", ''],
      ['width', 'string', 'CSS length'],
    ],
  },
  {
    n: 5,
    id: 'session-wrap',
    name: 'Session wrap-up',
    file: 'SessionWrap.astro',
    summary:
      'One minute after a session: what you learned from memory, time spent, how hard it was, where to start next time.',
    use: ['daily use', 'after every session'],
    data: 'today’s session (topic, hours, next step); writes <key>:log and <key>:activity',
    layout: { sizes: ['full', 'main', 'half'], surface: 'card' },
    role: 'core',
    local: 'Saves the session on this device (<key>:log, activity); Undo right after.',
    evidence:
      'Recall from memory (1), a written progress record (5), real hours for the forecast (7), and a set starting point for next time (4).',
    props: [
      ['topic', 'string', ''],
      ['topicId', 'string', ''],
      ['hours', 'number', 'Planned hours; the time field starts here'],
      ['nextStep', 'string', 'Prefills “start next time”'],
      ['date', 'ISO date', ''],
      ['storageKey', 'string', ''],
      ['color', 'string', 'Track colour'],
    ],
    events: ['rm:session', 'rm:open-topic'],
  },
  {
    n: 6,
    id: 'checkpoint-quiz',
    name: 'Checkpoint',
    file: 'CheckpointQuiz.astro',
    summary:
      'A phase’s “definition of done” questions: answer from memory, see the key, rate it. All “Got it” passes.',
    use: ['end of every phase'],
    data: 'phase.definitionOfDone (+ answers from topic.recall when they match)',
    layout: { sizes: ['main', 'full', 'half'], surface: 'card' },
    role: 'core',
    local: 'Saves ratings on this device (<key>:dod:<phase>); weak answers go to the review queue.',
    evidence: 'Answer from memory before seeing the key; self-ratings without an attempt are inflated (3).',
    props: [
      ['phaseId', 'string', ''],
      ['title', 'string', ''],
      ['questions', '(string | {q, a})[]', 'a: the answer key, shown after the attempt'],
      ['hint', 'string', ''],
      ['passText', 'string', ''],
      ['noKeyText', 'string', 'Shown when a question has no key'],
      ['storageKey', 'string', ''],
    ],
    events: ['rm:checkpoint', 'rm:review'],
  },
  {
    n: 7,
    id: 'weekly-review',
    name: 'Weekly review',
    file: 'WeeklyReview.astro',
    summary:
      'Start of the week: planned vs done, what you finished, a forecast at your real pace, a plan change and next week’s when and where.',
    use: ['weekly use', 'replanning'],
    data: '<key>:log hours vs schedule, topics finished, review count, phases.months vs pace',
    layout: { sizes: ['half', 'main'], surface: 'card' },
    role: 'core',
    local:
      'Saves the choice and when-and-where on this device. “Keep” and “Lighter” apply on the page; “Move optional” and “Move the end date” change the plan file, so it shows a request to copy to Claude.',
    evidence:
      'Progress monitoring (5), honest forecasts against the planning fallacy (7), if-then plans (4) and the new-week fresh start (9).',
    props: [
      ['weekLabel', 'string', ''],
      ['planned', 'number', 'Hours'],
      ['done', 'number', 'Hours'],
      ['sessions', '{planned, kept}', ''],
      ['reviews', 'number', 'Cards done'],
      ['finished', '{id, title}[]', ''],
      [
        'forecast',
        '{planned, atPace, pace, weeks, late?}',
        'End dates as labels; pace in h/week; late defaults to the dates differing',
      ],
      ['when', 'Record<day, string>', 'schedule.when'],
      ['days', 'day[]', 'Study days to plan'],
      ['choices', '{id, label, note}[]', 'Default: keep, lighter, move optional, later date'],
      ['storageKey', 'string', ''],
    ],
    events: ['rm:week-plan', 'rm:open-topic'],
  },
  {
    n: 8,
    id: 'week-rhythm',
    name: 'Week rhythm',
    file: 'WeekRhythm.astro',
    summary: 'The weekly study pattern: each day’s sessions as blocks sized by hours.',
    use: ['schedule', 'onboarding'],
    data: 'schedule.week, schedule.when',
    layout: { sizes: ['half', 'main'], surface: 'card' },
    role: 'core',
    local:
      'Read-only: the week in the plan file. The weekly review saves this week’s when and where on this device.',
    evidence: 'The week plan. With `when`, each study day has a time and place: an if-then plan (4).',
    props: [
      ['week', 'Record<day, {lane, hours, label, color}[]>', ''],
      ['today', 'day', 'Highlights a column'],
      ['note', 'string', ''],
      ['when', 'Record<day, string>', 'Time and place per study day'],
    ],
  },
  {
    n: 9,
    id: 'path-map',
    name: 'Path map',
    file: 'PathMap.astro',
    summary:
      'Topics as nodes (study as circles, practice as rounded squares): one phase as a winding path with its study/practice balance, a small roadmap as a prerequisite graph, or a large one as track lanes of phase cards.',
    use: ['track map', 'beginners', 'playful roadmaps', 'large roadmaps (lanes)'],
    data: 'topics + topicStatus(); graph/lanes: topic.prerequisites as edges; lanes: tracks + phases',
    layout: { sizes: ['half', 'full'], surface: 'panel' },
    role: 'support',
    local: 'Read-only. Status comes from steps ticked on this device.',
    evidence: 'Orientation: where you are and what is open next. Does not cause learning by itself.',
    props: [
      ['nodes', '{id, title, kind, status, hours}[]', ''],
      ['title', 'string', ''],
      ['label', 'string', 'Phase label badge'],
      ['color', 'string', 'Track colour'],
      ['amplitude', 'number', 'Sideways swing, px'],
      ['orientation', "'vertical' | 'horizontal'", ''],
      [
        'layout',
        "'path' | 'graph' | 'lanes'",
        'graph: rows by prerequisite depth, up to ~30 topics; lanes: a lane per track, a card per phase, for 30+ topics',
      ],
      ['edges', '[from, to][]', 'graph: prerequisite links'],
      ['nodes[].color', 'string', 'graph: per-node track colour'],
      ['colWidth / rowHeight', 'number', 'graph spacing, px'],
      ['lanes', '{id, name, color}[]', 'lanes: tracks in column order'],
      ['groups', '{id, lane, label, title}[]', 'lanes: phases, each in one lane'],
      ['nodes[].group', 'string', 'lanes: the phase id of each topic'],
      ['balance', 'boolean', 'path: study vs practice hours under the title; default true'],
    ],
    events: ['rm:open-topic'],
  },
  {
    n: 10,
    id: 'roadmap-header',
    name: 'Roadmap header',
    file: 'RoadmapHeader.astro',
    summary: 'Title, one-line promise, overall progress and the plan’s key facts.',
    use: ['overview', 'top of every page'],
    data: 'title, overall() → pct, hours, months',
    layout: { sizes: ['full'], surface: 'own' },
    role: 'support',
    local: 'Read-only. Shows the plan and progress from this device.',
    evidence:
      'Orientation. Lead with this phase and the next step; a lone overall % on a long plan does not motivate (6).',
    props: [
      ['title', 'string', 'Required'],
      ['lead', 'string', 'One sentence under the title'],
      ['pct', 'number', '0–100'],
      ['stats', '{label, value}[]', 'Facts on the right'],
      ['actions', '{label, href, primary}[]', 'Buttons'],
      ['layout', "'split' | 'stacked'", 'Default split'],
    ],
  },
  {
    n: 11,
    id: 'streak-card',
    name: 'Streak card',
    file: 'StreakCard.astro',
    summary:
      'Weeks on plan in a row (or study days), the best run, this week as dots and how to make up a miss.',
    use: ['motivation', 'daily use'],
    data: 'progress.activity',
    layout: { sizes: ['side', 'half'], surface: 'card' },
    role: 'support',
    local: 'Read-only. Sessions logged on this device.',
    evidence: 'Counts weeks on plan; rest days and one miss never break it; no blame (8).',
    props: [
      ['current', 'number', ''],
      ['best', 'number', ''],
      ['week', "('done' | 'missed' | 'rest' | 'today' | 'future')[]", '7 items, Mon first'],
      ['unit', "'week' | 'day'", 'Default week'],
      ['thisWeek', '{kept, needed}', 'Sessions this week vs needed to stay on plan'],
      ['makeUp', 'string', 'Shown when a day is missed'],
      ['message', 'string', ''],
      ['goal', 'number', ''],
    ],
  },
  {
    n: 12,
    id: 'timeline',
    name: 'Timeline',
    file: 'Timeline.astro',
    summary: 'Phases as bars across months by track, with a today line and milestones.',
    use: ['schedule', 'deadlines'],
    data: 'phases.months, milestones',
    layout: { sizes: ['full'], surface: 'card' },
    role: 'support',
    local: 'Read-only. Months come from the plan file; the today line from "Started on" on this device.',
    evidence: 'Plans run late (7); pair it with the forecast from the weekly review.',
    props: [
      ['rows', '{id, name, color, bars[]}[]', 'bars: {id, label, title, from, to, pct}'],
      ['months', 'number', ''],
      ['today', 'number', 'Month, may be fractional'],
      ['milestones', '{label, at}[]', 'at = month boundary'],
      ['labelWidth', 'string', ''],
    ],
  },
  {
    n: 13,
    id: 'goal-card',
    name: 'Goal card',
    file: 'GoalCard.astro',
    summary: 'A goal with its tag and why, and readiness per requirement.',
    use: ['goals tab', 'career and exam roadmaps'],
    data: 'goals + goalReadiness()',
    layout: { sizes: ['full'], surface: 'card', collection: true, maxCols: 2 },
    role: 'support',
    local: 'Read-only.',
    evidence: 'The far goal; keep it off Today (6).',
    props: [
      ['title', 'string', ''],
      ['subtitle', 'string', ''],
      ['tag', 'string', 'Primary, Secondary, Stretch, Bridge…'],
      ['why', 'string', ''],
      ['requirements', '{label, pct, topics}[]', ''],
      ['meta', 'string', ''],
      ['href', 'string', ''],
    ],
  },
  {
    n: 14,
    id: 'track-switcher',
    name: 'Track switcher',
    file: 'TrackSwitcher.astro',
    summary: 'Tabs for tracks or views; each shows its colour and progress. Arrow keys move.',
    use: ['multi-track roadmaps', 'view switching'],
    data: 'tracks + trackColor()',
    layout: { sizes: ['full'], surface: 'own' },
    role: 'support',
    local: 'Saves nothing.',
    evidence: 'Navigation for multi-track roadmaps.',
    props: [
      ['tabs', '{id, label, color, pct, count}[]', ''],
      ['active', 'string', 'Tab id'],
      ['variant', "'segmented' | 'underline' | 'pills'", ''],
    ],
    events: ['rm:tab'],
  },
  {
    n: 15,
    id: 'catch-up',
    name: 'Catch up',
    file: 'CatchUp.astro',
    summary: 'Unfinished topics past their planned finish date. Open a topic to pick up where you left off.',
    use: ['overview', 'returning after a break'],
    data: 'Planned sessions, topic hours, prerequisites and checked steps',
    layout: { sizes: ['full'], surface: 'card' },
    role: 'support',
    local: 'Reads the start date, lighter week and checked steps on this device.',
    evidence: 'A short list of concrete tasks makes it easier to restart (4, 9).',
    props: [
      [
        'items',
        'CatchUpItem[]',
        'Unfinished topics in priority order, with planned ISO dates and step counts',
      ],
    ],
    events: ['rm:open-topic'],
  },
];

export const themeAxes = {
  preset: ['precision', 'board', 'community', 'playful'],
  mode: ['light', 'dark'],
  accent: ['blue', 'teal', 'green', 'amber', 'coral', 'ink'],
  radius: ['sharp', 'soft', 'round'],
  density: ['compact', 'comfortable', 'spacious'],
  font: ['inter', 'nunito', 'system', 'mono'],
  depth: ['flat', 'press'],
} as const;

export const presets = [
  {
    id: 'precision',
    name: 'Precision',
    note: 'Dense, hairline borders, dark by default. For engineers and power users.',
    mode: 'dark',
  },
  {
    id: 'board',
    name: 'Board',
    note: 'Crisp planning surface, coloured tags. For work and team plans.',
    mode: 'light',
  },
  {
    id: 'community',
    name: 'Community',
    note: 'Warm and soft, serif headings. For hobbies, crafts and personal projects.',
    mode: 'light',
  },
  {
    id: 'playful',
    name: 'Playful',
    note: 'Rounded, pressable, celebratory. For beginners and habits.',
    mode: 'light',
  },
] as const;

export interface RecipeSection {
  /** The section's element id; never equal to a view id, so a #view link never scrolls. */
  id: string;
  title: string;
  lead?: string;
  widgets: readonly string[];
  /** When the section shows; leave out for always. */
  when?: string;
}
export interface RecipeView {
  id: string;
  label: string;
  note: string;
  when?: string;
  sections: readonly RecipeSection[];
}

/**
 * The default page: four tabbed views, ordered by how often they are opened. The study loop
 * (Today) comes first, the far view (Plan, Goals) behind it (references/learning-science.md).
 * LiveRoadmap is built from this; the topic drawer and the checkpoint sheet sit over every view.
 */
export const pageRecipe: readonly RecipeView[] = [
  {
    id: 'today',
    label: 'Today',
    note: 'The daily loop: one step per session, then wrap up from memory.',
    sections: [
      {
        id: 'due-reviews',
        title: 'Reviews',
        lead: 'Finished topics come back as questions. Answer each from memory before you look.',
        widgets: ['review-queue'],
        when: 'When cards from finished topics or weak checkpoint answers are due.',
      },
      { id: 'sessions', title: 'Today', widgets: ['today-panel', 'streak-card', 'session-wrap'] },
      {
        id: 'catch-up',
        title: 'Catch up',
        widgets: ['catch-up'],
        when: 'When core topics are still open after their planned finish date.',
      },
      {
        id: 'due-check',
        title: 'Checkpoint',
        lead: 'Every topic of this phase is done. Answer its questions from memory before the next phase.',
        widgets: ['checkpoint-quiz'],
        when: 'When every topic of a phase is done and its checkpoint is not passed.',
      },
    ],
  },
  {
    id: 'map',
    label: 'Roadmap',
    note: 'Where you are and what is open next.',
    sections: [
      {
        id: 'lanes',
        title: 'Roadmap',
        lead: 'Every track as a lane, every phase as a card. Hover a phase to see what it waits on; open a topic for its steps, or a phase’s checkpoint.',
        widgets: ['path-map'],
      },
    ],
  },
  {
    id: 'plan',
    label: 'Plan',
    note: 'The week and the far view.',
    sections: [
      { id: 'plan-week', title: 'This week', widgets: ['weekly-review', 'week-rhythm'] },
      {
        id: 'plan-schedule',
        title: 'Schedule',
        lead: 'Bars fill as you finish topics. Set “Started on” at the top to see real months and the today line.',
        widgets: ['timeline'],
      },
    ],
  },
  {
    id: 'goals',
    label: 'Goals',
    note: 'Readiness for each goal.',
    when: 'When the roadmap has goals.',
    sections: [{ id: 'goal-cards', title: 'Goals', widgets: ['goal-card'] }],
  },
];
