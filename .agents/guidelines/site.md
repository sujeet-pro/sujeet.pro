# Site (`_site/`)

Astro 7 static site for `https://sujeet.pro`. It reads content from the repo-root section folders and renders only what is linked in frontmatter. It never generates content.

## Commands (run in `_site/`)

| Command | What |
| :--- | :--- |
| `npm ci` | Install |
| `npx astro dev --background` | Dev server (background in agent sessions; `astro dev stop` / `status` / `logs`) |
| `npx astro check` | Types and `.astro` diagnostics |
| `npm run build` | `astro build` + Pagefind index into `dist/` |
| `npm run validate:dist` | Post-build checks: links, anchors, drafts not leaked, noindex on drafts |
| `npm run test:e2e` | Playwright against `dist/`, including accessibility and keyboard tests |

Cloudflare Pages settings: root directory `_site`, output `dist`. Pages v3 does not read `mise.toml` or infer `engines`, so `_site/.node-version` pins Node. Set the build command below to install the npm version pinned in `package.json` before the strict install:

```sh
npm install --global "npm@$(node -p "require('./package.json').engines.npm")" && npm ci && npm run build
```

## Map

```text
_site/
  sp.config.ts            sections, shortcuts, theme defaults, analytics
  theme.json              page background/foreground (shared with the pipeline)
  astro.config.mjs        unified Markdown processor + remark plugins, post-assets integration, sitemap filter
  src/content.config.ts   posts collection (glob over ../<section>/**/index.md) + strict frontmatter schema
  src/lib/content.ts      posts, URLs, folder tree, breadcrumbs, pending items
  src/lib/markdown/       remark: strip leading H1, themed responsive figures, GFM alerts, relative .md links
  src/lib/integrations/post-assets.ts   mirrors each post's _assets/ + index.md into the site (dev + build)
  src/pages/[...path].astro             sections, groups and posts
  src/pages/drafts.astro                plain noindex attention list
  src/pages/[...path]/llms.txt.ts       per-post llms.txt (media.llms, else raw Markdown)
  src/pages/llms.txt.ts, rss.xml.ts, search-index.json.ts
  src/components/         command palette, shortcuts, theme, audio player, copy-AI-prompt, post list
  src/layouts/            BaseLayout (header/footer, pre-paint prefs), PostLayout
```

## Rendering contract

| Feature | Behaviour |
| :--- | :--- |
| Figures | A Markdown image becomes `<figure class="sp-figure">`: zoom link with a themed `<picture>` (desktop and mobile, light and dark, AVIF and WebP), description, then `<figcaption>` ("Figure n: " plus the image title, numbered in document order). See [figure markup](#figure-markup). One `<img>`, one alt, intrinsic size |
| Theme switch | The theme script rewrites each source's `media`; without JavaScript, `prefers-color-scheme` applies |
| Covers | Same figure markup (`figure.sp-article-cover`), framed and not numbered; alt, caption and description from `media.cover`; loads eagerly with high priority |
| Formats | Every `<picture>` offers AVIF, then WebP, with a WebP `<img>`. Renditions are never upscaled; a native size up to twice the displayed width joins the `srcset`. AVIF quality: 70 for PNG sources (figures with text), 55 for photos |
| Click to enlarge | Post figures and post covers (not thumbnails, series covers or decorative images); see below |
| Originals | Ship at `/<post>/_assets/…` only when a page or Markdown file links to them (so GitHub-relative links keep working). `_assets/social/` always ships |
| Alerts | `aside.sp-alert` with `role="note"`, named by its title (`aria-labelledby`). A lone bold first paragraph replaces the default title |
| Research notes | Visible as the **Sujeet's Notes** alert in the post body. `notes` frontmatter is metadata, listed in the post's `llms.txt` and `/llms.txt` |
| Series | Group `README.md` with `series: true` → series page, "Part n of m", previous/next links (plain links) |
| Social meta | `og:image` with width, height, alt; `twitter:card=summary_large_image`; precedence in [content.md](content.md#post-frontmatter) |

## Figure markup

`src/lib/media/figures.ts` builds it for post images and covers.

```html
<figure class="sp-figure" id="fig-name" aria-labelledby="fig-name-caption">
  <a class="sp-zoom" href="<native AVIF>"><span class="sp-sr-only">Enlarge image: </span><picture>… <img alt="…" aria-describedby="fig-name-desc"></picture></a>
  <template class="sp-zoom-full">…</template>
  <div id="fig-name-desc" hidden>the description as plain text</div>
  <details class="sp-figure__desc" id="fig-name-details"><summary>(icon) Image description</summary>…the description…</details>
  <figcaption id="fig-name-caption"><span class="sp-figure__num">Figure 1:</span> Caption</figcaption>
</figure>
```

- `<figcaption>` is the last child, as HTML requires it to be first or last.
- `aria-labelledby` and the hidden copy are there for Chrome: it neither names a `<figure>` from its caption nor computes a description from inside a closed `<details>`.

## Figure description

`src/lib/media/figure-desc.ts`.

| Area | Behaviour |
| :--- | :--- |
| Without JavaScript | A labelled `<details>` disclosure between the image and the caption |
| With JavaScript | An information button beside the caption; the description floats over the page, below it or above when there is more room |
| Hover, keyboard focus | Shows it (fine pointers, after 150 ms). It stays while the pointer or focus is on it (WCAG 1.4.13) |
| Click, Enter, Space | Pins it open; the same again closes it. Touch: tap toggles |
| Esc | Closes it (through the dispatcher's `sp:escape`) |
| Print | Expanded |

Hovering the image does nothing: the panel would cover what the reader is looking at, and the image's click is the viewer.

## Image viewer

`src/lib/media/viewer.ts`; markup from `renderPicture` with `zoom: true`.

| Area | Behaviour |
| :--- | :--- |
| Without JavaScript | `a.sp-zoom` opens the native-size AVIF of the dark desktop variant, the one Markdown references |
| With JavaScript | The link opens a native modal `<dialog>` built from the `<template>` after it. Its `href` follows the theme, for opening in a new tab |
| Variant | Same theme and layout as the page: the mobile variant on narrow screens, so the reader enlarges what they tapped |
| Size | Fitted to the screen first. Zoom in, out and Reset buttons with a level readout, up to 400% of native size |
| Gestures | Ctrl/⌘ + wheel and trackpad or touch pinch zoom around the pointer; drag or swipe pans; double-click or double-tap steps fit → 100% → 200% |
| Text | The caption, and the description collapsed |
| Closing | Esc, Close or the backdrop. Focus returns to the link |
| Keyboard | `+`, `-`, `0` and the arrow keys, given to the dispatcher by the viewer only while it is open; `t` still changes theme and mod+K does nothing |
| Motion | Nothing animates |

## Accessibility (WCAG 2.2 AA)

| Area | Requirement |
| :--- | :--- |
| Structure | One `main`, labelled `nav`s, skip link first, `lang="en"`, unique titles, one `h1`, no skipped levels |
| Keyboard | Everything reachable and operable; visible focus (≥ 3:1), not hidden by the sticky header or audio bar; no traps; dialogs restore focus; single-key shortcuts can be turned off |
| Screen readers | Table header `scope`; scrollable code blocks focusable and labelled; audio controls and seek value labelled; polite live region for "Copied" and theme changes |
| AI disclosure | Generated narration is labelled "AI narrated in Sujeet’s voice" next to Listen (also its accessible description) and in the audio bar (hidden below 640px, where the Listen note stays) |
| Visual | Text ≥ 4.5:1, large text and UI ≥ 3:1 in every theme; targets ≥ 24×24 CSS px; honour `prefers-reduced-motion` |
| Tests | `@axe-core/playwright` on each page type in light and dark, desktop and mobile, no violations; a keyboard-walk test |

## Rules

- `sp-` prefix for classes, data attributes, storage keys, CSS variables and events.
- One keyboard dispatcher (`src/lib/keyboard/dispatcher.ts`) owns `keydown`. Never add another listener.
- Radix dialogs restore focus to the element that opened them.
- `--sp-bg` must equal `theme.json` so figures blend in. Change both together, then re-render diagrams and images.
- TypeScript 5.x (Astro 7 does not support TypeScript 7).
- Media pipelines never run in CI. CI runs `check` and `validate-agents` from the pipeline, then the site build.
