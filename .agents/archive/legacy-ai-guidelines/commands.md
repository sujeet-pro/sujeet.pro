# Commands

## Dev server rule

Always start the dev server in background mode and manage it with the Astro CLI:

```bash
astro dev --background      # or: npx astro dev --background
astro dev status
astro dev logs
astro dev stop
```

Never leave a foreground `astro dev` blocking an agent session.

## npm scripts (`package.json`)

"Exists" = the backing file is in the repo as of 2026-11-23. Scripts whose file does not exist yet fail until their stage lands (plan §1 tracks status).

| Script | Runs | Exists | Use |
| :--- | :--- | :--- | :--- |
| `npm run dev` | `astro dev` | yes | Prefer `astro dev --background` |
| `npm run build` | `astro build && npx pagefind --site dist` | yes | Full static build + search index |
| `npm run preview` | `astro preview` | yes | Serve `dist/` |
| `npm run check` | `astro check` | yes | Types + `.astro` diagnostics (CI runs `npx astro check`) |
| `npm run validate` | `node scripts/validate.mjs` | yes | Pre-build manifest/graph/evolution/publish-first/budget checks |
| `npm run validate:dist` | `node scripts/validate-dist.mjs` | yes | Post-build crawl: links, anchors, leaks |
| `npm run validate:agents` | `node scripts/validate-agents.mjs` | yes | Validates `AGENTS.md`, `ai-guidelines/`, and `.agents/skills/` wiring (CI) |
| `npm run scaffold:editorial` | `node scripts/generate-editorial-drafts.mjs` | yes | Additively scaffolds `docs/editorial-queue.md`, v6 source map, article outlines, and series from the preserved topic plan |
| `npm run test:e2e` | `playwright test` | yes | E2E on a built `dist/` |
| `npm run diagrams` | `node scripts/render-diagrams.mjs` | yes | Supporting concept diagram WebPs only (no thumbnails/social cards; safe for drafts) |
| `npm run visuals` | `node scripts/render-visuals.mjs` | yes | Post-publish opt-in: diagrams, thumbnails, LinkedIn card |
| `npm run audio` | `node scripts/render-audio.mjs` | yes | Post-publish opt-in: podcast MP3 + chapters (local Apple Silicon; see [setup/local-audio.md](setup/local-audio.md)) |
| `npm run pdf` | `node scripts/render-pdf.mjs` | yes | Post-publish opt-in: branded PDF export |
| `npm run review:local` | `node scripts/self-review.mjs` | yes | Optional offline fallback (default is running `article-self-review` directly in Antigravity): writes `logs/self-review-NNN.md` via Ollama (`LOCAL_REVIEW_MODEL`, `OLLAMA_HOST` / `OLLAMA_BASE_URL`) |
| `npm run cover:prompts` | `node scripts/cover.mjs prompts` | yes | Optional offline fallback (default is writing `social/cover-prompts.json` directly in Antigravity): generates prompts via Ollama (`--allow-draft`, `--force`); see [workflows/article-cover.md](workflows/article-cover.md) |
| `npm run cover:render` | `node scripts/cover.mjs render` | yes | Renders `social/ai-cover.png` + `social/ai-thumbnail.png` with `ai-image` (`--only`, `--seed N`, `--new-seed`); env `AI_IMAGE_BIN` |

Pass arguments after `--`, e.g. `npm run audio -- --slug design-url-redirection-service`.

## Other scripts

| Command | Use |
| :--- | :--- |
| `bash scripts/setup-audio.sh` | Idempotent local audio setup + warm-up synthesis in a temp dir |

## Verify chains

```bash
# quick (today)
npm run validate:agents && npx astro check && npm run build

# full target (plan §10), once Stage 5 lands
npm ci && npm run validate && npm run validate:agents && npx astro check && npm run build && npm run validate:dist && npm run test:e2e
```

## CI (`.github/workflows/deploy.yml`)

`npm ci` → `npm run validate:agents` → `npx astro check` → `npm run build` → Pages deploy. Media pipelines (`visuals`, `audio`, `pdf`) never run in CI; their outputs are committed with `generated.lock.json`.

## Search and git

- Search with `rg` / `fd`; GitHub via `gh`. No MCP server is required by this project.
- Commit only when the owner asks; conventional commits.
