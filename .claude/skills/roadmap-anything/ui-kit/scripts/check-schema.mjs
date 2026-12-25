// Fails when the kit's roadmap types (src/lib/roadmap.ts, ThemeScope in src/lib/scope.ts) and the
// schema (../references/roadmap.schema.json) disagree: a field on one side only, a field required on
// one side only, or a different set of allowed values (enums against string-literal unions).
// Usage (from ui-kit/): node scripts/check-schema.mjs   (part of `npm run check`)
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const schema = JSON.parse(readFileSync('../references/roadmap.schema.json', 'utf8'));
const at = (ptr) =>
  ptr
    .split('/')
    .filter(Boolean)
    .reduce((n, k) => n?.[k], schema);
const deref = (s) => {
  while (s && s.$ref)
    s = { ...at(s.$ref.slice(1)), ...Object.fromEntries(Object.entries(s).filter(([k]) => k !== '$ref')) };
  return s;
};

// TypeScript interface -> schema object it mirrors.
const MAP = {
  Roadmap: '',
  Track: '/$defs/track',
  Phase: '/$defs/phase',
  Resource: '/$defs/resource',
  Topic: '/$defs/topic',
  Recall: '/$defs/recall',
  Goal: '/$defs/goal',
  GoalRequirement: '/$defs/goal/properties/requirements/items',
  Session: '/$defs/session',
  Schedule: '/$defs/schedule',
  WriteUp: '/$defs/schedule/properties/writeUp',
  Learner: '/$defs/learner',
  Labels: '/$defs/labels',
  Milestone: '/$defs/milestone',
  About: '/$defs/about',
  Notes: '/$defs/notes',
  ThemeScope: '/$defs/theme',
  Break: '/$defs/break',
};

const program = ts.createProgram(['src/lib/roadmap.ts', 'src/lib/scope.ts'], {
  strict: true,
  resolveJsonModule: true,
  skipLibCheck: true,
});
const checker = program.getTypeChecker();
const decls = {};
for (const f of ['src/lib/roadmap.ts', 'src/lib/scope.ts']) {
  ts.forEachChild(program.getSourceFile(f), (n) => {
    if (ts.isInterfaceDeclaration(n)) decls[n.name.text] = n;
  });
}

/** String literals of a type, ignoring undefined; null when it is not a pure literal union. */
const literals = (type) => {
  const parts = (type.isUnion() ? type.types : [type]).filter((t) => !(t.flags & ts.TypeFlags.Undefined));
  return parts.length && parts.every((t) => t.isStringLiteral()) ? parts.map((t) => t.value).sort() : null;
};

const problems = [];
const covered = new Set();
for (const [name, ptr] of Object.entries(MAP)) {
  const decl = decls[name];
  const node = deref(at(ptr));
  if (!decl) {
    problems.push(`${name}: interface not found`);
    continue;
  }
  if (!node?.properties) {
    problems.push(`${name}: schema ${ptr || '(root)'} has no properties`);
    continue;
  }
  covered.add(ptr);
  const where = `${name} <-> schema ${ptr || '(root)'}`;
  const tsProps = Object.fromEntries(
    decl.members.filter(ts.isPropertySignature).map((m) => [m.name.getText().replace(/^['"]|['"]$/g, ''), m]),
  );
  const required = new Set(node.required ?? []);
  for (const k of Object.keys(tsProps))
    if (!(k in node.properties)) problems.push(`${where}: '${k}' is in the type, not in the schema`);
  for (const k of Object.keys(node.properties)) {
    const m = tsProps[k];
    if (!m) {
      problems.push(`${where}: '${k}' is in the schema, not in the type`);
      continue;
    }
    if (!m.questionToken !== required.has(k))
      problems.push(
        `${where}: '${k}' is ${required.has(k) ? 'required' : 'optional'} in the schema but ${m.questionToken ? 'optional' : 'required'} in the type`,
      );
    const prop = deref(node.properties[k]);
    const lits = literals(checker.getTypeAtLocation(m));
    const en = prop.enum
      ? [...prop.enum].sort()
      : prop.const !== undefined && typeof prop.const === 'string'
        ? [prop.const]
        : null;
    if (en && lits && en.join() !== lits.join())
      problems.push(
        `${where}: '${k}' allows ${en.join('|')} in the schema but ${lits.join('|')} in the type`,
      );
    if (en && !lits && typeof en[0] === 'string')
      problems.push(
        `${where}: '${k}' is an enum in the schema (${en.join('|')}) but not a literal union in the type`,
      );
  }
}
// Every object definition in the schema must have a type, so new objects cannot slip in unmirrored.
for (const [k, d] of Object.entries(schema.$defs)) {
  if (d.type === 'object' && d.properties && !covered.has(`/$defs/${k}`))
    problems.push(`schema $defs/${k}: no TypeScript interface mirrors it (add one and list it in MAP)`);
}

if (problems.length) {
  console.error(`schema drift: ${problems.length} problem(s)\n  ` + problems.join('\n  '));
  process.exit(1);
}
console.log(`schema and types agree (${Object.keys(MAP).length} objects)`);
