# sujeet.pro — agent instructions

Static, keyboard-first Astro 7 site of interactive system-design articles, deployed to GitHub Pages (`https://sujeet.pro`). Each article lives in one folder with a Summary, an evolution-first body (L0…Ln stages with figures), an interactive lab, optional podcast audio and PDF, and `llms.txt` endpoints. No backend, DB, CMS or auth.

This file is read by **Junie** (root `AGENTS.md`) and by **Claude Code** (imported from `CLAUDE.md`). Detailed rules live in [`ai-guidelines/`](ai-guidelines/README.md) — the single source of truth for both tools. Never put rules in the `.junie/` or `.claude/` wrappers.

## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Commands

| Command | What | Status |
| :--- | :--- | :--- |
| `astro dev --background` | Dev server (never foreground in an agent session) | ready |
| `npx astro check` | Types + `.astro` diagnostics | ready |
| `npm run build` | `astro build && npx pagefind --site dist` | ready |
| `npm run validate:junie` | Validates `ai-guidelines/` + `.junie/` + `.claude/` wiring (runs in CI) | ready |
| `npm run validate` | Pre-build manifest, evolution, publish-first, and script-budget checks | ready |
| `npm run validate:dist` | Post-build link, anchor, leak, and PDF checks | ready |
| `npm run test:e2e` | Playwright E2E against `dist/` | ready |
| `npm run diagrams -- --slug <slug>` | Supporting concept diagram WebPs only (no thumbnails/social cards; safe for drafts) | ready |
| `npm run audio -- --slug <slug>` | Post-publish opt-in: local MLX Kokoro podcast render (Apple Silicon; setup: `bash scripts/setup-audio.sh`) | ready |
| `npm run pdf -- --slug <slug>` | Post-publish opt-in: branded PDF export | ready |
| `npm run visuals -- --slug <slug>` | Post-publish opt-in: diagrams + thumbnails + LinkedIn card | ready |

Full table and verify chains: [ai-guidelines/commands.md](ai-guidelines/commands.md).

## Architecture map

```text
sp.config.ts              typed config: features (audio/pdf/thumbnails default false), companion (20-30 min budgets), shortcuts, audio, pdf, layout (hybrid), qaBudgets
src/articles/<slug>/      ONE folder per article: article.json, pages/index.mdx (single-file blog), components/, data/{evolution,topology,cost-models}.json,
                          diagrams/, prototypes/vN.html, slides/deck.html (post-publish), audio/, exports/, social/{linkedin-article.md,linkedin.md,linkedin.json},
                          logs/, llms-notes.md, tests/
src/series/series.json    series membership + order (single source)
src/components/           palette, shortcuts, theme, explore graph; ui/, evolution/, interactive/
src/layouts/              BaseLayout (pre-paint prefs, ClientRouter, WIP banner), ArticleLayout
src/lib/                  articles/{schema,registry,evolution}.ts, graph/, keyboard/dispatcher.ts, prefs.ts, media.ts
src/pages/                index, 404, explore, [...slug], [slug]/prototype/[...variant], series/[series], drafts, drafts-index, graph-index
scripts/                  render-diagrams.mjs, render-visuals.mjs, render-audio.mjs, render-pdf.mjs, render-standard-thumbnails.mjs, validate*.mjs
docs/                     implementation-plan.md (canonical plan), preview-guide.md
```

Details: [ai-guidelines/architecture.md](ai-guidelines/architecture.md).

## Visibility tiers

| Tier | What | Rule |
| :--- | :--- | :--- |
| `published` | `phase === 'published'` | Listed everywhere: home, series, `/explore/`, sitemap, RSS, Pagefind, graph index, `/llms.txt` |
| `unlisted` | Drafts (any other phase) + `prototypes/vN.html` | Direct URL only, `noindex, nofollow`; only `/drafts/` and `/drafts-index.json` (`/?drafts=true`) list them. Never an `href` in published HTML, sitemap, RSS, Pagefind, graph index or `llms.txt` |
| `local-only` | `/print-export/`, `slides/`, `audio/.cache/`, `audio/script.json`, `diagrams/.cache.json`, raw `prototypes/` files | Never under `dist/` |

## Hard rules (summary — details in ai-guidelines)

- **Default-off media & publish-first:** `features.audio`, `features.pdf`, and `features.thumbnails` default to `false`. While in progress (`phase !== 'published'`), create only the single-file blog (`pages/index.mdx`) and supporting concept images (`diagrams/`). Publish first; only after `phase === 'published'` produce the companion bundle (LinkedIn article `social/linkedin-article.md`, short LinkedIn post `social/linkedin.md`, screen-share `slides/deck.html` ≤ 25 slides, recording `audio/script.json` ≤ 4,350 spoken words for 20–30 min at 145 WPM `ASSUMPTION:`) and any opted-in audio/PDF/thumbnails.
- **Slug permanence:** Published article slugs are **final**. Every slug listed in `src/lib/articles/published-slugs.lock.json` must always exist and remain `phase: 'published'`. Never rename or delete a published slug (`npm run validate` enforces this).
- **Lifecycle stages:**
  - *Potential / Idea* (`idea`, `discussing`, `prototyping`, `building`): unlisted, `noindex, nofollow`, clearly marked on-page, no PDF/audio.
  - *In Review / WIP* (`review`): `noindex, nofollow`, excluded from sitemap/RSS/Pagefind/graph-index/`llms.txt`, **listed** in a separate "In review · Drafts needing review" section on `/` and `/series/<slug>/`, clearly marked on-page that review is incomplete, no PDF/audio.
  - *Published* (`published`): manually reviewed and approved; listed and indexed everywhere. May receive updates while keeping the same slug.
- **Multi-view articles:** Support three tabs per article: **Full article** (default, complete detail + labs), **Scenarios** (`viewKind: 'scenarios'`, pure interactive food-for-thought prompts with zero explainer prose), and **Simplified** (`viewKind: 'simplified'`, concise text+visual edition for cross-posting on LinkedIn/other blogs with canonical URL pointing to `https://sujeet.pro/<slug>/`). Distinct from **Summary** (the short Quick Read / social post card).
- **First-class sources & verification:** Tag claims using `<SourceRef category="spec|docs|blog|paper|article" ... />` (color-coded with hover popover and external open button), `<SourceLegend />`, and `<FactCheck ... />` (verified/assumption/caveat icon with hover popover + click Radix dialog). Always link blog-backed claims directly.
- **Northloom reference tiers:** Cite the relevant slice from `northloom-reference-architecture-and-traffic-tiers` (LT: 500 PV/s avg, AT: 5,000 PV/s avg, HT: 20,000 PV/s avg; 0.2×–10× variance; fan-out multipliers) instead of redefining storefront assumptions inline.
- **No legacy v6 references:** Do not reference or link the legacy v6 site anywhere on `sujeet.pro`. Bring needed patterns directly into this repo.
- **Accuracy first.** Cite official sources for every quota, limit, latency and price; label anything unverifiable `ASSUMPTION:`. Never invent links, numbers or CLI flags.
- **Voice:** senior-engineer register, but UI copy never names the audience (the Quick Read label is `Summary`). Banned: `in conclusion`, `it's worth noting`, `robust`, `seamless`, `leverage`, `delve`.
- **Evolution-first, right-sized:** every stage has a concrete trigger, a deferred list, exit criteria, a build-vs-buy verdict and a cost band; no component before the level that justifies it (E1–E10).
- **Prototypes v1/v2 are frozen** — iterate via `v3.html`.
- **Site-wide WIP banner stays** until the owner removes it.
- **`sp-` namespacing** for classes, attributes, storage keys, CSS variables and events.
- **One keyboard dispatcher** (`src/lib/keyboard/dispatcher.ts`) owns `keydown`; never add another listener.
- **Radix dialogs** with opener focus restore; **no React for breadcrumbs** / series navigation.
- **TypeScript 5.x only** (Astro 7 rejects TS 7). Media pipelines never run in CI.
- **Git:** commit only when the owner asks; conventional commits; never push to `main` without explicit approval.

## Router: skills and agents

Read [ai-guidelines/README.md](ai-guidelines/README.md) first for any article work.

| Task | Skill / agent | Instructions |
| :--- | :--- | :--- |
| Start or advance an article (`idea → … → published`) | skill `article` | [ai-guidelines/workflows/article.md](ai-guidelines/workflows/article.md) |
| Build a standalone prototype `vN.html` | skill `article-prototype` | [ai-guidelines/workflows/article-prototype.md](ai-guidelines/workflows/article-prototype.md) |
| Visuals, audio, PDF, lock hashes | skill `article-media` | [ai-guidelines/workflows/article-media.md](ai-guidelines/workflows/article-media.md) |
| LinkedIn copy, `linkedin.json`, `llms-notes.md` | skill `article-social` | [ai-guidelines/workflows/article-social.md](ai-guidelines/workflows/article-social.md) |
| Real-browser QA pass | skill `article-qa` | [ai-guidelines/workflows/article-qa.md](ai-guidelines/workflows/article-qa.md) |
| Fact-finding with primary sources (read-only) | agent `article-researcher` | [ai-guidelines/roles/article-researcher.md](ai-guidelines/roles/article-researcher.md) |
| Implement article content and code | agent `article-builder` | [ai-guidelines/roles/article-builder.md](ai-guidelines/roles/article-builder.md) |
| Adversarial review before publish | agent `article-reviewer` | [ai-guidelines/roles/article-reviewer.md](ai-guidelines/roles/article-reviewer.md) |
| Set up local audio generation | — | [ai-guidelines/setup/local-audio.md](ai-guidelines/setup/local-audio.md) |

Wrappers: Junie `.junie/skills/<name>/SKILL.md`, `.junie/agents/<name>.md`; Claude Code `.claude/skills/<name>/SKILL.md`, `.claude/agents/<name>.md`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
