# sujeet.pro: agent instructions

Personal site `https://sujeet.pro`. The repo has three parts:

| Path | What |
| :--- | :--- |
| `engineering/`, `leadership/`, `life/`, `fiction/`, `tom/` | **Content only.** Posts are `<section>/<1–3 folders>/index.md` in plain GitHub Flavored Markdown, with files in `_assets/` and working files in `.gen/` |
| `_site/` | **The Astro 7 site.** Renders the content folders and what each post links under `media:`. Deployed with Cloudflare Pages (root `_site`, build command in [site.md](.agents/guidelines/site.md), output `dist`) |
| `.agents/` | **Agent tooling.** `guidelines/` (single source of truth), `skills/`, `rules/`, `agents/`, `pipeline/` (content CLI), `archive/` (reference only) |

Raw notes live in `https://notes.sujeet.pro` (`sujeet-pro/notes`, local clone `/Users/sujeet/workspace/notes`).

## Start here

"Create a PR for a post" → skill `post`, which routes by content kind. Guideline index: [.agents/guidelines/README.md](.agents/guidelines/README.md).

Two kinds, decided by the section folder ([.agents/content-kinds.json](.agents/content-kinds.json)): **Engineering** (`engineering`, `leadership`, `tom`: professional, fact-checked) and **Life** (`life`, `fiction`: friendly story).

| Task | Skill | Guideline |
| :--- | :--- | :--- |
| New post or PR, kind not stated | `post` | [workflow.md](.agents/guidelines/workflow.md) |
| Engineering post, end to end | `engineering-post` | [workflow.md](.agents/guidelines/workflow.md#engineering) |
| Research and sources | `engineering-research` | [writing-engineering.md](.agents/guidelines/writing-engineering.md) |
| Write or edit an Engineering post | `engineering-write` | [content.md](.agents/guidelines/content.md), [writing-engineering.md](.agents/guidelines/writing-engineering.md) |
| Review an Engineering draft | `engineering-review` | [review.md](.agents/guidelines/review.md), [lessons.md](.agents/guidelines/lessons.md) |
| Life post, end to end | `life-post` | [workflow.md](.agents/guidelines/workflow.md#life) |
| Write or edit a Life post | `life-write` | [writing-life.md](.agents/guidelines/writing-life.md) |
| Review a Life draft | `life-review` | [review.md](.agents/guidelines/review.md), [writing-life.md](.agents/guidelines/writing-life.md) |
| Cover, social, figures | `post-images` | [images.md](.agents/guidelines/images.md), [image-plan.md](.agents/guidelines/image-plan.md) |
| Monologue, audio, ElevenLabs | `post-voice` | [monologue-script.md](.agents/guidelines/monologue-script.md) |
| Social copy, cross-posts | `post-crosspost` | [crosspost.md](.agents/guidelines/crosspost.md) |
| Branch and pull request | `post-pr` | [workflow.md](.agents/guidelines/workflow.md) |
| Series | `series` | [content.md](.agents/guidelines/content.md) |
| Run the local pipeline | `post-media` | [pipeline.md](.agents/guidelines/pipeline.md) |
| Site code, build, QA | `site-qa` | [site.md](.agents/guidelines/site.md) |

## Commands

```text
# content pipeline (repo root); --help lists every flag
node .agents/pipeline/cli.mjs status
node .agents/pipeline/cli.mjs run <post>
node .agents/pipeline/cli.mjs image-plan <post>
node .agents/pipeline/cli.mjs images <post> [--import | --print-prompts]
node .agents/pipeline/cli.mjs images <post> --ids cover --candidates 4 [--note "…"]   # options in .gen/; _assets untouched
node .agents/pipeline/cli.mjs images <post> --pick cover@c002                         # publish one
node .agents/pipeline/cli.mjs images <post> --prune cover                             # before merge
node .agents/pipeline/cli.mjs notes-panel <post> [--dry-run]                          # Sujeet's Notes panel
node .agents/pipeline/cli.mjs voice-export <post>
node .agents/pipeline/cli.mjs crosspost <post>                                        # .gen/social/: previews, README index, Hashnode/Dev.to/Medium copies
node .agents/pipeline/cli.mjs crosspost <post> --counts                               # written pieces against platform limits
node .agents/pipeline/cli.mjs audio-sample <post>
node .agents/pipeline/cli.mjs check --all
node .agents/pipeline/cli.mjs validate-agents

# site (in _site/)
npx astro dev --background        # never run the dev server in the foreground in an agent session
npx astro check
npm run build && npm run validate:dist
npm run test:e2e
```

## Hard rules

- Content folders hold content only: no site code, scripts or config.
- Plain GFM only: no MDX, HTML or custom syntax. Posts nest at most 3 folder levels below their section.
- Figures are `_assets/<name>.<desktop|mobile>.<dark|light>.<ext>`. Markdown references `desktop.dark`; the site pairs the rest. Images are opaque; figures use the page colours in `_site/theme.json`.
- Every figure has alt and a caption (the Markdown image title). Diagrams, charts, text figures and screenshots also need a `> [!NOTE]` titled **Image description** directly under the image ([content.md](.agents/guidelines/content.md#figures)). Covers carry `alt`, `caption` and `description` in `media.cover`.
- `notes:` is a list of `{ url, title }` (metadata). A post with `notes` carries a hand-written `> [!NOTE]` alert titled **Sujeet's Notes** that links each one ([content.md](.agents/guidelines/content.md#research-notes)). A series is a group `README.md` with `series: true`.
- Every post and section makes one point; the whole reads as one argument or story ([writing.md](.agents/guidelines/writing.md)).
- Engineering posts are 5–10 minute reads for Staff+, Director and VP readers; depth goes to the notes. Life posts are 4–8 minutes and follow the [privacy rules](.agents/guidelines/writing-life.md#privacy-rules).
- The site renders media only when linked in frontmatter; the pipeline's `link` step writes those links.
- Drafts (`status: draft`) are noindex and appear only at `/drafts/`, never in nav, search, sitemap, RSS or `llms.txt`.
- Accuracy first: cite official sources; never invent links, numbers or flags. Follow the banned-word list in [writing.md](.agents/guidelines/writing.md).
- Site code: `sp-` prefixes, one keyboard dispatcher, TypeScript 5.x, WCAG 2.2 AA.
- Media pipelines run locally, never in CI.
- Commit only when the owner asks (asking for a PR counts, on its branch). Conventional commits. Never push to `main` without approval.

## Astro docs

https://docs.astro.build: [routing](https://docs.astro.build/en/guides/routing/), [components](https://docs.astro.build/en/basics/astro-components/), [content collections](https://docs.astro.build/en/guides/content-collections/), [styling](https://docs.astro.build/en/guides/styling/).
