# Legacy plans only

New plans use [roadmap.json](schema.md). Upgrade in place with `migrate <folder>` (backed up) or copy with `import <folder> <new-folder>`.

Legacy `brief.json` supplies learner and schedule defaults; a custom week must match its daily totals.

```json
{"schemaVersion":1,"goal":{"type":"skill","outcome":"Read kana"},"start":{"background":"Beginner"},"time":{"hoursPerWeek":1,"days":{"sat":1}},"output":{"type":"page"}}
```

The sibling `draft.json` nests topics in phases; `done` and `needs` expand to `doneWhen` and `prerequisites`.

```json
{
  "title":"Reading kana","key":"kana",
  "tracks":[{"id":"jp","name":"Japanese","kind":"main"}],
  "phases":[{"id":"J1","track":"jp","label":"Japanese 1","title":"Hiragana","summary":"Read vowels.","definitionOfDone":["Can you read あい?"],"topics":[
    {"id":"cards","kind":"build","title":"Vowel cards","hours":1,"what":"Make five cards.","why":"Read kana unaided.","steps":["Write each vowel.","Shuffle.","Read aloud."],"done":"Read all five correctly."},
    {"id":"test","kind":"checkpoint","title":"Reading test","needs":["cards"],"done":"Read five shuffled vowels in ten seconds."}
  ]}]
}
```

- `compile <folder>` replaces roadmap.json on success; `--batch` validates a partial draft without writing.
- Reuse compiled topics as `"sibling/id"` or as objects with `from` plus overrides; null removes an inherited field. Recompile changed siblings first.
- `resources.json` maps IDs to resources. Topics use inline resources, local IDs or objects with `ref` (sibling/id) and `note`; `inspect <folder> --registry` lists them.
