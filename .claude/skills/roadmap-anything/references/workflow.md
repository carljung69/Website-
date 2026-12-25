# Publishing and Astro exports

## Choose a destination

For a shareable link, suggest Netlify Drop for a single page without a repository, GitHub Pages for updates on push, or Netlify or Vercel for an existing hosted project. Respect a named destination. For a local Astro export, skip publishing and use `--hosting none`.

Before uploading, explain who can read the plan, including goals and schedule. Static sites save progress separately per browser and origin. Use **Your data** to transfer a backup privately. Confirm the destination, visibility and any replacement with the learner unless already authorized. Preparing files or choosing a provider alone does not authorize publication.

## Prepare and deploy

Use [Deliver](../SKILL.md#deliver) for link checks and export validation. For an existing plan, skip intake. Keep the original folder for updates.

- **Netlify Drop** — Run `page <folder>`. Copy only the successful roadmap.html into a new empty folder as index.html. Upload that folder to [Netlify Drop](https://app.netlify.com/drop) or hand it to the learner for drag and drop. For updates use the existing site's deploys page.
- **Astro** — Run `project <dir> <folder> --hosting <host>` with `github-pages`, `netlify`, `vercel` or `none`. Use a dedicated directory. The command bundles the UI kit and prepares configuration only. Run `npm install` and `npm run build` there. Check the output before publishing.
- **GitHub Pages** — Use a dedicated project repository. Review the staged files, including vendor/ and the lockfile. Enable GitHub Actions as the Pages source and push to main. The generated workflow expects a project URL under the repository name. Check the base path before using a custom domain or root site.
- **Netlify or Vercel** — Deploy the built dist/ as static output or connect the approved project repository with its generated hosting settings. Use the existing site for updates.

Never upload progress backups, credentials or the whole skill workspace. A project repository can expose brief.json, source plans and other roadmaps in the project. Review those separately before pushing. Prefer a static upload when only the rendered plan should be shared.

With authorized tools, verify the deployed URL loads the intended roadmap before reporting success. If access or sign-in is missing, give the prepared folder, the remaining provider step and the actual deployment status. Never invent a URL.

## Publishing an artifact

Without publishing tools offer HTML or Astro instead. Otherwise follow [Deliver](../SKILL.md#deliver) with `page <folder>`, publish roadmap.html as index.html under the roadmap title and declare `db` with rules `[{"path":"","read":"view","write":"admin"}]` for progress sync. Republish to the same slug.
