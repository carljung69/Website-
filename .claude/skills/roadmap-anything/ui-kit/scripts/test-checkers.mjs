// The skill's checker (Python: scripts/build_roadmap.py, scripts/schema_check.py) and the kit's
// (integration/check.mjs) must report the same errors. This runs both on the examples and on
// broken copies of them, and fails on any difference. Usage (from ui-kit/): node scripts/test-checkers.mjs
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkRoadmap } from '../integration/check.mjs';

const ex = '../examples/japanese-n4';
const base = JSON.parse(readFileSync(`${ex}/roadmap.json`, 'utf8'));
const brief = JSON.parse(readFileSync(`${ex}/brief.json`, 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const T = (d, id) => d.topics.find((t) => t.id === id) ?? d.topics[0];

/** name -> change to a copy of the example roadmap (and brief) */
const cases = {
  'valid example': () => {},
  'unknown root field': (d) => {
    d.extra = 1;
  },
  'typo in a topic field': (d) => {
    d.topics[0].done_when = 'x';
  },
  'steps as a string': (d) => {
    d.topics[0].steps = 'Read it';
  },
  'missing doneWhen': (d) => {
    delete d.topics[1].doneWhen;
  },
  'bad enum': (d) => {
    d.tracks[0].kind = 'mian';
  },
  'zero hours': (d) => {
    d.topics[0].hours = 0;
  },
  'checkpoint with hours': (d) => {
    const c = d.topics.find((t) => t.kind === 'checkpoint');
    if (c) c.hours = 4;
  },
  'http url': (d) => {
    d.topics[0].resources = [{ title: 'R', url: 'http://example.com' }];
  },
  'long title': (d) => {
    d.title = 'x'.repeat(81);
  },
  'empty string': (d) => {
    d.topics[0].why = '';
  },
  'schemaVersion 2': (d) => {
    d.schemaVersion = 2;
  },
  'no schedule source': (d) => {
    delete d.schedule.hoursPerDay;
    delete d.schedule.week;
  },
  'breaks without start': (d) => {
    d.schedule.breaks = [{ from: '2027-07-01', to: '2027-07-31' }];
  },
  'break ends before start': (d) => {
    d.schedule.startDate = '2027-01-04';
    d.schedule.breaks = [{ from: '2027-07-31', to: '2027-07-01', label: 'X' }];
  },
  'bad date': (d) => {
    d.schedule.startDate = '2027-13-01';
  },
  'unknown prerequisite': (d) => {
    d.topics[2].prerequisites = ['nope'];
  },
  'self prerequisite': (d) => {
    d.topics[2].prerequisites = [d.topics[2].id];
  },
  'prerequisite cycle': (d) => {
    d.topics[0].prerequisites = [d.topics[1].id];
    d.topics[1].prerequisites = [d.topics[0].id];
  },
  'duplicate topic id': (d) => {
    d.topics[1].id = d.topics[0].id;
  },
  'unknown phase': (d) => {
    d.topics[0].phase = 'ZZ';
  },
  'two main limits': (d) => {
    for (let i = 0; i < 4; i++) d.tracks.push({ id: `m${i}`, name: `M${i}`, kind: 'main' });
  },
  'unknown goal in requirement': (d) => {
    if (d.goals?.[0]) d.goals[0].requirements = [{ label: 'L', topics: ['nope'] }];
  },
  'bad primaryGoal': (d) => {
    d.primaryGoal = 'nope';
  },
  'milestone unknown phase': (d) => {
    d.milestones = [{ label: 'M', afterPhases: ['ZZ'] }];
  },
  'recall without answer': (d) => {
    T(d, 'hira').recall = [{ q: 'Why?' }];
  },
  'bad theme': (d) => {
    d.theme = { preset: 'dark' };
  },
  'bad language': (d) => {
    d.language = 'English';
  },
  'duplicate in a list': (d) => {
    d.topics[2].prerequisites = [d.topics[0].id, d.topics[0].id];
  },
  'bad brief': (_d, b) => {
    b.goal.type = 'carreer';
    b.output = { type: 'astro' };
    b.time.days = {};
  },
};

const tmp = mkdtempSync(join(tmpdir(), 'checkers-'));
const pyErrors = (file, briefFile) => {
  const r = spawnSync('python3', ['../scripts/build_roadmap.py', file, '--quiet', '--brief', briefFile], {
    encoding: 'utf8',
  });
  return (
    r.stderr
      .split('\n')
      .filter((l) => l.startsWith('error: '))
      .map((l) => l.slice(7))
      // the kit checks the brief's schema only; agreement between brief and roadmap is the skill's job
      .filter((e) => !/^(roadmap |brief: )/.test(e))
  );
};
let failed = 0;
try {
  for (const [name, change] of Object.entries(cases)) {
    const d = clone(base),
      b = clone(brief);
    change(d, b);
    const f = join(tmp, 'roadmap.json'),
      bf = join(tmp, 'brief.json');
    writeFileSync(f, JSON.stringify(d));
    writeFileSync(bf, JSON.stringify(b));
    const py = pyErrors(f, bf);
    const js = checkRoadmap(d, b);
    const onlyPy = py.filter((e) => !js.includes(e)),
      onlyJs = js.filter((e) => !py.includes(e));
    const valid = name === 'valid example';
    if (onlyPy.length || onlyJs.length || (valid ? py.length : !py.length)) {
      failed++;
      console.error(`FAIL ${name}${valid ? '' : !py.length ? ' (no error found)' : ''}`);
      onlyPy.forEach((e) => console.error(`  python only: ${e}`));
      onlyJs.forEach((e) => console.error(`  js only:     ${e}`));
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
const n = Object.keys(cases).length;
if (failed) {
  console.error(`${failed} of ${n} cases differ`);
  process.exit(1);
}
console.log(`python and js checkers agree on ${n} cases`);
