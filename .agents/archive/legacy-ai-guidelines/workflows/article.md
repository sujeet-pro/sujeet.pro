# Workflow: `article` — prototype-first lifecycle orchestrator

Use to start a new article or move an existing one to its next phase. Read first: [../archetypes-and-standards.md](../archetypes-and-standards.md), [../voice-and-quality.md](../voice-and-quality.md), [../architecture.md](../architecture.md), and [../article-authoring.md](../article-authoring.md). For roadmap work, use [../../docs/editorial-queue.md](../../docs/editorial-queue.md) and [../../docs/editorial-topic-plan.md](../../docs/editorial-topic-plan.md).

**Definition of done for this workflow:** a fresh session can take a new slug from `idea` to `prototyping` using only this file and the files it links.

## State machine (6 canonical entry statuses)

```mermaid
stateDiagram-v2
  [*] --> idea
  idea --> ai_draft: selected, initial AI draft created (unreviewed)
  ai_draft --> ai_revision: iterating with AI for improvements
  ai_revision --> in_review: manual human review in progress (partial/no assets)
  in_review --> ready: manual review done, remaining artifacts pending (WIP / Upcoming on site)
  ready --> published: review done & all planned artifacts published
  in_review --> ai_revision: revision requested
```

`phase` lives in `article.json`. Legacy aliases (`discussing` → `ai-draft`, `prototyping`/`building` → `ai-revision`, `review` → `in-review`) remain accepted by `schema.ts`.

| `phase` | Label | Meaning | Site visibility |
| :--- | :--- | :--- | :--- |
| `idea` | **Idea** | Backlog topic you could write about | Unlisted (`/drafts/`, `noindex, nofollow`) |
| `ai-draft` | **AI Draft** | Selected idea with an initial AI-generated draft, not human-reviewed | Unlisted (`/drafts/`, `noindex, nofollow`) |
| `ai-revision` | **AI Revision** | Initial draft currently being improved in AI revision | Unlisted (`/drafts/`, `noindex, nofollow`) |
| `in-review` | **In Review (Draft)** | Manual human review in progress; full assets not generated yet | Unlisted (`/drafts/`, `noindex, nofollow`) |
| `ready` | **WIP / Upcoming** | Manual review done, not all artifacts generated yet | **Listed on site** with `WIP / Upcoming` badge |
| `published` | **Published** | Manual review done and all planned artifacts published | **Listed on site** (complete) |

Update `phase` and append to `logs/session-NNN.md` at every transition.

| Phase | Do | Exit criteria |
| :--- | :--- | :--- |
| `idea` | Create `src/articles/<slug>/` with `article.json` (`phase: "idea"`) and `pages/index.mdx` outline. Pick the archetype. Check `RESERVED_SLUGS` in `src/lib/articles/schema.ts` | Slug, archetype, title, one-line summary noted |
| `ai-draft` *(legacy: `discussing`)* | Antigravity writes the initial draft prose, Mermaid `.mmd` sources, and optional `cover-prompts.json` (not human-reviewed yet) | First complete draft ready for iteration |
| `ai-revision` *(legacy: `prototyping`, `building`)* | Iterate prose, structure, diagrams, fact-checks, and optional interactive labs in Antigravity until draft quality is solid; run `npm run validate:agents`, `npm run validate`, `npx astro check`, `npm run build` | Ready for human editing & review |
| `in-review` *(legacy: `review`)* | Owner manually reviews voice, tradeoffs, and technical claims on the Cloudflare preview; run `article-reviewer` / QA pass | No open blockers; owner approves the text |
| `ready` | Flip `phase: "ready"`, set `publishedAt`, `updatedAt`, `quickRead`. Shown on the site with a **WIP / Upcoming** badge while remaining optional artifacts (audio, covers, diagrams, PDF) are still pending | Remaining planned artifacts generated & verified |
| `published` | Flip `phase: "published"` once manual review is done **and** all planned artifacts (e.g., audio mp3/mp4, covers, PDF, social copy) are published | Owner approves the live site |

### `discussing` for evolution articles (Design X; Building Block / Business Story where useful)

For each level L0…Ln agree, in order:

1. **Trigger** — `kind` (`launch` | `scale` | `business` | `incident` | `feature-request` | `cost` | `org`) + a concrete scenario with a number or event.
2. **Minimum design** — only what this trigger needs.
3. **Deferred** — each item and the condition (`until`) that would bring it in.
4. **Exit criteria** — the observable signal that forces the next level.
5. **Build vs buy** — `configure` | `buy` | `build`, options, rationale.
6. **Cost band** — a tier id; numbers come later from official pricing or stay `ASSUMPTION:`.

Exit `discussing` when the ladder table is agreed, in this shape:

| Level | Mode | Trigger (scenario) | Design at this level | Deliberately deferred | Move up when |
| :--- | :--- | :--- | :--- | :--- | :--- |
| L0 | baseline | … | … | … | … |
| L1 | extend / replace | … | … | … | … |

## Templates

### Starting from the editorial queue

- Pick the first unchecked item in `docs/editorial-queue.md`, unless the owner explicitly chooses another item. The checkbox tracks editorial completion; `article.json.phase` remains the lifecycle source of truth.
- The queue contains AI-generated `idea` outlines. They are planning material, not reviewed article copy, research, a working lab, benchmark evidence, or approval to publish.
- At `idea`, ensure `pages/index.mdx` contains a bounded decision question, an independent reader contract, the proposed lab question, legacy reading candidates (when named), and open evidence/research tasks. Keep it useful as an outline without pretending later sections are complete.
- Read legacy source files from the local sibling `../legacy-personal-site/v6/content/articles/` only as starting material. The verified paths are in `docs/legacy-v6-source-map.md`. Recompute derived values and independently verify every limit, price, latency, protocol status, and other factual claim against current primary sources before including it.
- Treat Northloom and its scale figures as a fictional design frame supplied in the topic plan. The companion monorepo, per-article labs, tags, and reproducible benchmarks are proposals, not existing assets; never link to or claim results from them until they exist and have been verified.
- Keep each post self-contained: state its own problem, constraints, terms, decision, trade-offs, proposed outcome metric, and sources. Refer to no more than three foundations posts and restate the necessary context rather than requiring earlier reading.
- Design the lab before implementing it: record the question, inputs/defaults, outputs, model, data sources, and the prose decision it helps the reader inspect. A proposed interaction is not an implemented lab.

The Zod schemas in `src/lib/articles/schema.ts` are the authoritative templates; the flagship `src/articles/design-url-redirection-service/` is the worked example. Copy its files and edit; do not invent fields (all schemas are `strictObject`).

| File | Schema / reference | Notes |
| :--- | :--- | :--- |
| `article.json` | `ArticleManifestSchema` | Folder name = `slug`. `archetype`: `standard` / `design-x` / `business-story` / `building-block`. Drafts: no `publishedAt`. `features: { audio, pdf, thumbnails }` all default to `false` and flip to `true` only after publish (opt-in) |
| `pages/index.mdx` | `pages[].entry` regex `^pages\/[a-z0-9-]+\.mdx$` | **Single-file rule:** keep the entire blog in `pages/index.mdx` (do not split into multiple tabs). Statically import islands (P4). Evolution index: Summary → `<EvolutionLadder />` → `<EvolutionStage />` L0…Ln (ids `evolution-ladder`, `stage-l<n>`) |
| `diagrams/*` | Supporting concept images | Created during drafting to explain concepts (no thumbnails). Evolution drafts use `npm run diagrams -- --slug <slug>` |
| `prototypes/v1.html` | [article-prototype.md](article-prototype.md) | Standalone, `noindex` |
| `data/evolution.json` | `EvolutionSchema` (E1–E6) + `checkEvolutionRefs` (E7–E10) | One stage per agreed ladder row; `figures[].visual` = `stage-l<n>` |
| `data/topology.json` | `TopologySchema` | All nodes across all levels with fixed `x`/`y`; `awsLabel` for the Generic ↔ AWS toggle |
| `data/cost-models.json` | `CostModelSchema` | One tier per level (`l0`…`ln`); `pricingAsOf`, `sources[]` with official URLs; each component's `assumption` text |
| `slides/deck.html` | Post-publish, local-only | Screen-share recording deck (capped at ≤ 25 slides for a 20–30 min video); [article-social.md](article-social.md) |
| `audio/script.json` | `AudioScriptSchema` (post-publish, local-only) | Podcast/video script capped at ≤ 4,350 spoken words (~20–30 min at 145 WPM `ASSUMPTION:`); `{ text, spoken? }` paragraphs; `lexicon` for acronyms |
| `diagrams/architecture.diagram.json` | `TopologySchema` alias `SystemTopologySchema` | Optional for evolution articles |
| `social/linkedin-article.md` | Post-publish | Long-form LinkedIn Article adaptation; [article-social.md](article-social.md) |
| `social/linkedin.md`, `social/linkedin.json` | `LinkedInMetadataSchema` (post-publish) | Short-form LinkedIn post (≤ 1,300 chars); [article-social.md](article-social.md) |
| `llms-notes.md` | free text | What an LLM should know that the page does not say; [article-social.md](article-social.md) |
| `logs/session-NNN.md` | free text | Decisions, owner feedback, prototype picks |
| `tests/article.e2e.ts` | Playwright | Ladder links, each stage toggle, level picker, cost values derived from `cost-models.json` (not hard-coded) |

Minimal `article.json` for a new draft:

```json
{
  "slug": "<slug>",
  "archetype": "design-x",
  "title": "<title>",
  "subtitle": "<one line>",
  "summary": "<one paragraph>",
  "phase": "idea",
  "tags": [],
  "concepts": [],
  "version": 1,
  "updatedAt": "<YYYY-MM-DD>",
  "features": { "audio": false, "pdf": false, "thumbnails": false },
  "pages": [{ "title": "<title>", "entry": "pages/index.mdx", "summary": "<one line>" }]
}
```

One evolution stage (shape only; see `EvolutionStageSchema`):

```json
{
  "id": "l1-<short-name>", "level": 1, "title": "<title>", "mode": "extend",
  "trigger": { "kind": "business", "headline": "<event>", "scenario": "<concrete scenario>" },
  "requirements": [{ "label": "Rules", "value": "<number + unit>" }],
  "keyPoints": ["<bullet>", "<bullet>"],
  "decision": { "add": ["<node-id>"], "change": [], "remove": [], "defer": [{ "item": "<thing>", "until": "<condition>" }] },
  "buildVsBuy": { "verdict": "configure", "options": ["<option>"], "rationale": "<why>" },
  "costTierId": "l1",
  "figures": [{ "visual": "stage-l1", "alt": "<alt text>", "interactive": "diff" }],
  "exitCriteria": ["<observable signal>"]
}
```

## Series and graph

- Add the article to `src/series/series.json` only when it should appear in a series; then set `primarySeries`.
- Relations go in `article.json` `relations[]`. Linking a published article to a draft renders the unlinked Coming Soon card — that is intended.

## Unified Antigravity workflow (cloud/web & local)

- **One article at a time:** pick a single item from `docs/v6-migration-map.md` (or `docs/editorial-queue.md`) per session/PR. Never batch-write multiple articles in one go. Keep `src/ideas/` limited to active ideas/drafts — do not bulk-scaffold empty stubs.
- Text-first publishing is always allowed: an article can be published with prose and relative images alone; audio, PDF, and extra media are optional local runs (e.g., weekly).
- Initial authoring in Antigravity (cloud/web or local): do all text and code work directly here — `pages/index.mdx`, `article.json`, `diagrams/*.mmd`, `social/cover-prompts.json`, spoken monologue `audio/script.json`, `llms-notes.md` (used with `pages/index.mdx` to auto-generate `/<slug>/llms-full.txt`), PDF content source, social drafts, first-pass self-review, and initial draft cover/thumbnail images (when image generation is available) → raise a PR.
- Inspect the Cloudflare Pages branch preview URL (drafts render ` ```mermaid ` fences live in light/dark mode; preview hostnames never send production analytics).
- Manually curate tone, tradeoffs, and technical accuracy before merging or flipping `phase: "published"`.
- Optional local polish after merge: run `npm run audio -- --slug <slug>` (weekly batch for TTS mp3/mp4), `npm run cover:render -- <slug> --count 4` (regenerate and pick a better cover), or `npm run pdf -- --slug <slug>`. Present media files auto-detect on the site; absent ones are hidden cleanly.

## Guardrails

- Never edit `prototypes/v1.html` / `v2.html` of the flagship (frozen). New iterations are new files.
- Keep the site-wide WIP banner.
- Do not mark `published` without the owner's explicit approval.
