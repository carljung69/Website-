# roadmap-anything

[![skills.sh installs](https://skills.sh/b/alexeyfls/roadmap-anything)](https://skills.sh/alexeyfls/roadmap-anything)

Turn a learning goal into a **weekly study plan that fits your schedule**. This Claude Code skill builds a single HTML file where you can see today’s tasks, answer review questions, and track your progress offline.

![Japanese JLPT N4 roadmap with study tracks, today’s vocabulary session, a weekly routine, and the exam timeline](assets/roadmap-preview.png)

[Install](#install) · [Try a prompt](#make-your-first-roadmap) · [Share a roadmap](#share-a-roadmap) · [Browse the example](examples/japanese-n4/)

## Install

Choose one installation method.

### With skills.sh

Run this in your terminal.

```bash
npx skills add alexeyfls/roadmap-anything
```

### In Claude Code

Run each command separately in [Claude Code](https://code.claude.com/docs/en/plugins/install).

```text
/plugin marketplace add alexeyfls/roadmap-anything
```

```text
/plugin install roadmap-anything@roadmap-anything
```

If the skill doesn’t appear, run `/reload-plugins`.

## Make your first roadmap

Tell Claude **your goal**, **what you already know**, and **when you can study**.

> Use roadmap-anything to help me prepare for JLPT N4. I can read hiragana and katakana. I have seven hours a week, but only 20 minutes a day on weekdays.

Open `roadmap.html` in your browser to start your first session.

> [!TIP]
> Building the page requires Python 3.9+, Node.js 22.23.4+, and npm 9.6.5+. Ask Claude to check your setup, or start with an outline in chat without installing anything extra.

## What else can I ask for?

| Goal                    | Try saying…                                                               |
| ----------------------- | ------------------------------------------------------------------------- |
| Preview the plan        | “Show me the topics and estimated hours in chat before building it.”      |
| Change my schedule      | “I’m down to four hours a week. Keep Sundays free.”                       |
| Plan a break            | “I’m away August 3–10. Move those sessions and show my new end date.”     |
| Estimate my finish date | “Use my progress backup to estimate when I’ll finish at my current pace.” |
| Export the plan         | “Give me the scheduled plan as JSON.”                                     |

## Keep your plan and progress

- **Your plan** lives in the original roadmap folder. Keep it so Claude can update your schedule later.
- **Your progress** lives in your browser. Open **Your data** to export a backup. Import it when you switch browsers or move from a local file to a hosted site.

## Share a roadmap

**Your roadmap stays local by default.** If you want a link, choose where to publish it.

| Destination       | Ask Claude                                                                 |
| ----------------- | -------------------------------------------------------------------------- |
| Netlify Drop      | “Prepare a folder I can drag into Netlify Drop.”                           |
| GitHub Pages      | “Deploy my roadmap to GitHub Pages so I can update it from my repository.” |
| Netlify or Vercel | “Deploy this roadmap to my existing Vercel project.”                       |

Review your goals and schedule before publishing. Visitors can read the plan, and each browser tracks progress independently. Keep your backup private.

---

<details>
<summary>Command-line reference</summary>

From the repo root, run `node scripts/roadmap.mjs` followed by a command below. Replace `<folder>` with the folder containing your [roadmap.json](references/schema.md).

| Command                                  | What it does                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------- |
| `page <folder>`                          | Build `roadmap.html`. The first build installs dependencies with npm.           |
| `check <folder> --out planned.json`      | Validate the plan and save the scheduled JSON.                                  |
| `inspect <folder>`                       | Show the plan structure and IDs.                                                |
| `adjust <folder> --hours 4 --dry-run`    | Preview a four-hour week for an automatic schedule. Remove `--dry-run` to save. |
| `replan <folder> --progress backup.json` | Estimate a finish date without changing the plan.                               |
| `verify <folder>`                        | List links that need checking without opening them.                             |
| `project <dir> <folder>`                 | Bundle the UI kit and prepare an Astro site for GitHub Pages by default.        |

[Updates and forecasts](references/updates.md) · [Publishing and Astro exports](references/workflow.md) · [Example roadmap](examples/japanese-n4/)

</details>

> [!NOTE]
> **Vibecode alert** — I vibe-coded this to plan my own studies and decided to share it in case it helps you too.
