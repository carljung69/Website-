// The roadmap and brief checks for projects that use the kit: the same JSON Schema rules as the
// skill's scripts/schema_check.py (same keywords, same messages), then the cross-reference errors of
// scripts/build_roadmap.py. Content warnings and the month planner stay in the skill.
// scripts/test-checkers.mjs runs both checkers on the same files and fails when they disagree.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
/** The package ships the schemas in schema/; inside the skill repo they are in ../references/. */
export function loadSchema(name = 'roadmap') {
  for (const dir of [join(here, '..', 'schema'), join(here, '..', '..', 'references')]) {
    const f = join(dir, `${name}.schema.json`);
    if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  }
  throw new Error(`roadmap-ui-kit: ${name}.schema.json not found`);
}

const KEYWORDS = new Set([
  '$ref',
  'type',
  'enum',
  'const',
  'required',
  'properties',
  'additionalProperties',
  'items',
  'prefixItems',
  'minItems',
  'maxItems',
  'uniqueItems',
  'minLength',
  'maxLength',
  'pattern',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'anyOf',
  'allOf',
  'not',
  'if',
  'then',
  'else',
  'dependentRequired',
  'minProperties',
  '$schema',
  '$id',
  '$defs',
  'title',
  'description',
]);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const typeOk = (v, t) =>
  ({
    object: isObj(v),
    array: Array.isArray(v),
    string: typeof v === 'string',
    boolean: typeof v === 'boolean',
    integer: Number.isInteger(v),
    number: typeof v === 'number',
    null: v === null,
  })[t];
// Python's json.dumps(ensure_ascii=False) layout, so messages match the skill's checker
const dumps = (v) =>
  Array.isArray(v)
    ? `[${v.map(dumps).join(', ')}]`
    : isObj(v)
      ? `{${Object.entries(v)
          .map(([k, x]) => `${JSON.stringify(k)}: ${dumps(x)}`)
          .join(', ')}}`
      : JSON.stringify(v);
const show = (v) => {
  const s = dumps(v);
  return [...s].length <= 60 ? s : [...s].slice(0, 57).join('') + '...';
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const label = (x) => (isObj(x) && typeof x.id === 'string' ? `(${x.id})` : '');

/** The longest run of equal characters in s and t: where it starts in each, and its length. */
function longestMatch(s, t) {
  let best = { i: 0, j: 0, n: 0 };
  for (let i = 0; i < s.length; i++) {
    for (let j = 0; j < t.length; j++) {
      let n = 0;
      while (i + n < s.length && s[i + n] === t[j + n]) n++;
      if (n > best.n) best = { i, j, n };
    }
  }
  return best;
}

/** Characters in matching blocks, found recursively around the longest match (as difflib does). */
function matchedChars(s, t) {
  const { i, j, n } = longestMatch(s, t);
  if (!n) return 0;
  return n + matchedChars(s.slice(0, i), t.slice(0, j)) + matchedChars(s.slice(i + n), t.slice(j + n));
}

/** The option most like k, or null: a small stand-in for Python's difflib.get_close_matches(n=1, cutoff=0.6). */
function closest(k, options) {
  let best = null;
  let score = 0.6;
  for (const option of options) {
    const ratio = (2 * matchedChars(k, option)) / (k.length + option.length);
    if (ratio > score || (best === null && ratio >= score)) {
      best = option;
      score = ratio;
    }
  }
  return best;
}

export function schemaErrors(data, schema) {
  const resolve = (ref) =>
    ref
      .slice(2)
      .split('/')
      .reduce((n, p) => n[p.replace(/~1/g, '/').replace(/~0/g, '~')], schema);
  const check = (v, s, path) => {
    if (s === true || (isObj(s) && !Object.keys(s).length)) return [];
    if (s === false) return [`${path}: not allowed here`];
    const unknown = Object.keys(s).filter((k) => !KEYWORDS.has(k));
    if (unknown.length) throw new Error(`schema keyword(s) not supported: ${unknown}`);
    const errs = [];
    if (s.$ref) errs.push(...check(v, resolve(s.$ref), path));
    if (s.type) {
      const types = Array.isArray(s.type) ? s.type : [s.type];
      if (!types.some((t) => typeOk(v, t)))
        return [...errs, `${path}: must be ${types.join(' or ')}, got ${show(v)}`];
    }
    if ('const' in s && !eq(v, s.const)) errs.push(`${path}: must be ${show(s.const)}, got ${show(v)}`);
    if (s.enum && !s.enum.some((e) => eq(e, v)))
      errs.push(`${path}: must be one of ${s.enum.join(', ')}; got ${show(v)}`);
    if (typeof v === 'string') {
      const len = [...v].length;
      if (s.minLength !== undefined && len < s.minLength)
        errs.push(
          s.minLength === 1 ? `${path}: must not be empty` : `${path}: at least ${s.minLength} characters`,
        );
      if (s.maxLength !== undefined && len > s.maxLength)
        errs.push(`${path}: at most ${s.maxLength} characters (has ${len})`);
      if (s.pattern && !new RegExp(s.pattern, 'u').test(v))
        errs.push(`${path}: ${show(v)} does not match ${s.pattern}`);
    }
    if (typeof v === 'number') {
      if (s.minimum !== undefined && v < s.minimum)
        errs.push(`${path}: must be at least ${s.minimum}, got ${v}`);
      if (s.maximum !== undefined && v > s.maximum)
        errs.push(`${path}: must be at most ${s.maximum}, got ${v}`);
      if (s.exclusiveMinimum !== undefined && v <= s.exclusiveMinimum)
        errs.push(`${path}: must be more than ${s.exclusiveMinimum}, got ${v}`);
    }
    if (Array.isArray(v)) {
      if (s.minItems !== undefined && v.length < s.minItems)
        errs.push(`${path}: needs at least ${s.minItems} item(s), has ${v.length}`);
      if (s.maxItems !== undefined && v.length > s.maxItems)
        errs.push(`${path}: at most ${s.maxItems} item(s), has ${v.length}`);
      if (s.uniqueItems) {
        const seen = [];
        for (const x of v) {
          if (seen.some((y) => eq(x, y))) errs.push(`${path}: ${show(x)} is listed twice`);
          seen.push(x);
        }
      }
      const pre = s.prefixItems ?? [];
      v.forEach((x, i) => {
        const sub = i < pre.length ? pre[i] : s.items;
        if (sub !== undefined) errs.push(...check(x, sub, `${path}[${i}]${label(x)}`));
      });
    }
    if (isObj(v)) {
      for (const k of s.required ?? []) if (!(k in v)) errs.push(`${path}: missing required field '${k}'`);
      if (s.minProperties !== undefined && Object.keys(v).length < s.minProperties)
        errs.push(`${path}: needs at least ${s.minProperties} field(s)`);
      for (const [k, needs] of Object.entries(s.dependentRequired ?? {}))
        if (k in v) for (const n of needs) if (!(n in v)) errs.push(`${path}: '${k}' needs '${n}' as well`);
      const props = s.properties ?? {};
      for (const [k, x] of Object.entries(v)) {
        if (k in props) errs.push(...check(x, props[k], `${path}.${k}`));
        else if ('additionalProperties' in s) {
          if (s.additionalProperties === false) {
            const near = closest(k, Object.keys(props));
            errs.push(
              `${path}: unknown field '${k}'${near ? ` (did you mean '${near}'?)` : ` (allowed: ${Object.keys(props).join(', ')})`}`,
            );
          } else errs.push(...check(x, s.additionalProperties, `${path}.${k}`));
        }
      }
    }
    for (const sub of s.allOf ?? []) errs.push(...check(v, sub, path));
    if (s.anyOf) {
      const branches = s.anyOf.map((sub) => check(v, sub, path));
      if (branches.every((b) => b.length))
        errs.push(
          `${path}: must match one of: ` +
            branches.map((b) => b[0].split(': ').slice(1).join(': ')).join('; or '),
        );
    }
    if (s.not && !check(v, s.not, path).length) errs.push(`${path}: is not allowed in this form`);
    if (s.if) {
      const branch = !check(v, s.if, path).length ? s.then : s.else;
      if (branch !== undefined) errs.push(...check(v, branch, path));
    }
    return errs;
  };
  return [...new Set(check(data, schema, '$'))];
}

/** Errors that a schema cannot express: references between ids, cycles, limits. */
export function referenceErrors(d) {
  const errs = [];
  const ids = (list, what) => {
    const seen = new Set();
    for (const x of list ?? []) {
      if (seen.has(x.id)) errs.push(`duplicate ${what} id '${x.id}'`);
      seen.add(x.id);
    }
    return seen;
  };
  const tracks = ids(d.tracks, 'track'),
    phases = ids(d.phases, 'phase'),
    topics = ids(d.topics, 'topic'),
    goals = ids(d.goals, 'goal');
  const kinds = d.tracks.map((t) => t.kind);
  for (const [k, mx] of [
    ['foundation', 1],
    ['fundamentals', 1],
    ['practice', 1],
    ['main', 4],
  ]) {
    const n = kinds.filter((x) => x === k).length;
    if (n > mx) errs.push(`at most ${mx} track(s) of kind '${k}' (found ${n})`);
  }
  if (!kinds.includes('main')) errs.push("at least one track of kind 'main' is needed");
  for (const p of d.phases) {
    if (!tracks.has(p.track)) errs.push(`phase '${p.id}': unknown track '${p.track}'`);
    if (p.months && p.months[0] > p.months[1])
      errs.push(`phase '${p.id}': months must be [start, end] with 1 <= start <= end`);
    for (const g of p.goals ?? []) if (!goals.has(g)) errs.push(`phase '${p.id}': unknown goal '${g}'`);
  }
  for (const t of d.topics) {
    if (!phases.has(t.phase)) errs.push(`topic '${t.id}': unknown phase '${t.phase}'`);
    for (const k of ['prerequisites', 'usedBy'])
      for (const x of t[k] ?? []) {
        if (!topics.has(x)) errs.push(`topic '${t.id}': ${k} names unknown topic '${x}'`);
        if (x === t.id) errs.push(`topic '${t.id}': lists itself in ${k}`);
      }
    for (const g of t.goals ?? []) if (!goals.has(g)) errs.push(`topic '${t.id}': unknown goal '${g}'`);
  }
  for (const p of d.phases) {
    const own = d.topics.filter((t) => t.phase === p.id);
    if (!own.some((t) => t.kind !== 'checkpoint')) errs.push(`phase '${p.id}': has no topics`);
    if (own.filter((t) => t.kind === 'checkpoint').length > 1)
      errs.push(`phase '${p.id}': at most one checkpoint`);
  }
  const pre = new Map(d.topics.map((t) => [t.id, t.prerequisites ?? []]));
  const state = new Map();
  const visit = (n, path) => {
    if (state.get(n) === 2) return false;
    if (state.get(n) === 1) {
      errs.push('prerequisite cycle: ' + [...path.slice(path.indexOf(n)), n].join(' -> '));
      return true;
    }
    state.set(n, 1);
    for (const x of pre.get(n) ?? []) if (pre.has(x) && visit(x, [...path, n])) return true;
    state.set(n, 2);
    return false;
  };
  for (const id of pre.keys()) if (visit(id, [])) break;
  for (const g of d.goals ?? [])
    for (const r of g.requirements ?? [])
      for (const x of r.topics)
        if (!topics.has(x)) errs.push(`goal '${g.id}': requirement '${r.label}' names unknown topic '${x}'`);
  if (d.primaryGoal && !goals.has(d.primaryGoal))
    errs.push(`primaryGoal '${d.primaryGoal}' is not a goal id`);
  for (const m of d.milestones ?? [])
    for (const x of m.afterPhases)
      if (!phases.has(x)) errs.push(`milestone '${m.label}': unknown phase '${x}'`);
  for (const b of d.schedule.breaks ?? [])
    if (b.to < b.from)
      errs.push(`schedule.breaks: '${b.label ?? b.from}' ends (${b.to}) before it starts (${b.from})`);
  return errs;
}

/** All errors for one roadmap (and its brief, when given). Empty when it may be built. */
export function checkRoadmap(roadmap, brief) {
  const errs = schemaErrors(roadmap, loadSchema('roadmap')).map((e) => `schema: ${e}`);
  if (!errs.length) errs.push(...referenceErrors(roadmap));
  if (brief !== undefined)
    errs.push(...schemaErrors(brief, loadSchema('brief')).map((e) => `brief schema: ${e}`));
  return errs;
}

/** Phases without months: the timeline cannot place them (the skill's planner fills them in). */
export function missingMonths(roadmap) {
  return roadmap.phases.filter((p) => !p.months).map((p) => p.id);
}
