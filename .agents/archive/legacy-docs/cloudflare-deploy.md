# Deploying on Cloudflare Pages (with PR Previews)

This project builds cleanly as a static site (`dist/`) for Cloudflare Pages, giving every pull request an isolated preview URL while keeping production on `sujeet.pro`.

## Build settings

| Setting | Value |
| :--- | :--- |
| Framework preset | Astro |
| Production branch | `main` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version env var | `NODE_VERSION=22` (or `24`) |

Preview deployments run automatically for every branch and pull request (`<branch>.<project>.pages.dev`). `public/_headers` configures immutable caching for `/_astro/*` and basic security headers.

## Custom domain

Since DNS for `sujeet.pro` is already on Cloudflare:
1. Open the Pages project → **Custom domains** → **Set up a custom domain** → `sujeet.pro`.
2. Cloudflare creates the proxied DNS record and TLS certificate automatically.

## Analytics (Cloudflare Web Analytics + optional GA4)

Both analytics integrations are guarded by `spConfig.analytics.productionHost` (`sujeet.pro`) and `!noindex`:
- Local dev, draft pages, and `*.pages.dev` PR previews **never** send production beacons.
- **Recommended default:** enable **Cloudflare Web Analytics** directly in the Pages project dashboard (cookieless, no banner, tiny beacon, Core Web Vitals included). If you prefer manual snippet injection, set `PUBLIC_CF_ANALYTICS_TOKEN` in Cloudflare Pages environment variables.
- **Optional GA4:** set `PUBLIC_GA_MEASUREMENT_ID` (e.g. `G-XXXXXXXXXX`) in Cloudflare Pages → **Settings → Environment variables** (Production only), or set `spConfig.analytics.gaMeasurementId` in `sp.config.ts`. The script in `src/layouts/BaseLayout.astro` disables automatic initial pageviews and sends `page_view` on `astro:page-load` so Astro View Transitions (`<ClientRouter />`) are counted exactly once per navigation.

## PR content workflow

1. Open Antigravity Web and ask it to draft or refine an article; it opens a PR with Markdown, optional `.mmd` Mermaid sources, optional cover prompts (or draft covers when image generation is available), and optional draft monologue script.
2. Cloudflare Pages posts a preview URL on the PR.
   - Draft pages (`phase !== 'published'`) render ` ```mermaid ` blocks live in the browser for quick visual review.
   - Published pages expect pre-rendered light/dark images referenced with relative paths so both GitHub Markdown and Astro render them properly.
3. Review the preview, curate prose/claims, and merge when satisfied.
4. Optionally run local pipelines on your MacBook after merge (`npm run media -- --slug <slug>` or individual `npm run audio` / `npm run cover:render` commands).
