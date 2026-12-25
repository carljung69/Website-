// Run the same TypeScript modules as the live page, without a browser or a saved plan.
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

const { plannedFinishes } = (await runnerImport('./src/lib/plannedFinishes.ts')).module;
const { catchUpItemsFor } = (await runnerImport('./src/lib/catchUp.ts')).module;
const topic = (id, extra) => ({
  id,
  title: id,
  phase: 'one',
  core: true,
  kind: 'learn',
  hours: 1,
  prerequisites: [],
  steps: ['read', 'practice'],
  ...extra,
});
const plan = {
  tracks: [
    { id: 'main', kind: 'main', name: 'Main' },
    { id: 'drills', kind: 'practice', name: 'Drills' },
  ],
  phases: [
    { id: 'one', track: 'main' },
    { id: 'two', track: 'drills' },
  ],
  topics: [
    topic('optional', { core: false }),
    topic('quiz', { kind: 'checkpoint' }),
    topic('project', { kind: 'build', prerequisites: ['intro'] }),
    topic('intro', { hours: 2 }),
    topic('practice', { phase: 'two' }),
  ],
  week: {
    mon: [
      { lane: 'main', hours: 1 },
      { lane: 'write', hours: 2 },
    ],
    tue: [{ lane: 'main', hours: 2 }],
    wed: [
      { lane: 'main', hours: 2 },
      { lane: 'practice', hours: 1 },
    ],
  },
  breaks: [{ from: '2026-12-15', to: '2026-12-15' }],
};
const monday = '2026-12-14',
  wednesday = '2026-12-16',
  thursday = '2026-12-17';
assert.equal(plannedFinishes(plan, '', thursday).size, 0);
assert.equal(plannedFinishes(plan, thursday, monday).size, 0);
// A partial session, a break and today's planned work cannot make a topic overdue.
assert.equal(plannedFinishes(plan, monday, wednesday).size, 0);
const dates = plannedFinishes(plan, monday, thursday);
assert.deepEqual(
  [...dates],
  [
    ['intro', wednesday],
    ['project', wednesday],
    ['practice', wednesday],
  ],
);
assert.equal(plannedFinishes(plan, monday, thursday, (_, h) => h * 0.5).size, 0);

const states = { intro: 'doing', project: 'locked', practice: 'todo' };
const items = () =>
  catchUpItemsFor(
    plan,
    dates,
    (t) => states[t.id],
    (t) => (t.id === 'intro' ? 1 : 0),
  );
assert.deepEqual(
  items().map((t) => t.id),
  ['intro', 'practice', 'project'],
);
assert.equal(items()[0].done, 1);
assert.equal(items()[2].needs, 'intro');
states.intro = 'done';
states.project = 'todo';
assert.deepEqual(
  items().map((t) => t.id),
  ['project', 'practice'],
);
assert.equal(items()[0].needs, undefined);
console.log('Catch up schedule and progress checks passed');
