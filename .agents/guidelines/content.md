# Content structure

Content lives in root-level section folders. The site (`_site/`) and agent tooling (`.agents/`) never live there.

## Sections and nesting

| Folder | Section | URL |
| :--- | :--- | :--- |
| `engineering/` | Engineering | `/engineering/…` |
| `leadership/` | Leadership | `/leadership/…` |
| `life/` | Life | `/life/…` |
| `fiction/` | Fiction | `/fiction/…` |
| `tom/` | Top of My Mind | `/tom/…` |

- A **post** is a folder that contains `index.md`. Its URL mirrors its path: `engineering/decisions/the-default-heuristic/index.md` → `/engineering/decisions/the-default-heuristic/`.
- Posts sit **1 to 3 folder levels** below the section root, counting the post folder itself. The build fails beyond that.
- Folders between the section and the post are **groups** (for example `engineering/decisions/`). A group gets a listing page.
- Folder names are lowercase kebab-case. A post folder never contains another post.
- The section list and titles live in `_site/sp.config.ts` (`sections`). A section appears in the header and on the home page once it has a published post. Its `README.md` is for GitHub readers only.

## Content kinds

A post's section decides its **kind**; there is no frontmatter override. The mapping, voice profile and default image style are in [`../content-kinds.json`](../content-kinds.json), read by skills and the pipeline.

| Kind | Sections | Writing rules |
| :--- | :--- | :--- |
| `engineering` | `engineering/`, `leadership/`, `tom/` | [writing-engineering.md](writing-engineering.md) |
| `life` | `life/`, `fiction/` | [writing-life.md](writing-life.md) |

## Post folder

```text
<section>/<…groups>/<post>/
  index.md                     frontmatter + GitHub Flavored Markdown
  _assets/                     files the site uses, and only those
    <name>.desktop.dark.png    figure variants: <name>.<layout>.<theme>.<ext>
    <name>.desktop.light.png
    <name>.mobile.dark.png
    <name>.mobile.light.png
    cover.desktop.light.jpg    cover.desktop.dark.jpg
    cover.mobile.light.jpg     cover.mobile.dark.jpg
    thumbnail.light.jpg        thumbnail.dark.jpg
    social/og.jpg  portrait.jpg  square.jpg  landscape.jpg  story.jpg
    audio/episode.mp3  audio/chapters.json
    <post>.pdf
    llms.md
  .gen/                        working files: never read by the site
    source.json  lock.json  llms-notes.md  llms-notes.json
    research.md  review.md      # Life: story.md (interview notes and outline)
    diagrams/<name>.mmd  <name>.mobile.mmd
    images/figures.md  images/plan.json  images/qa.json  images/incoming/
    audio/script.md  audio/pronunciations.json  audio/elevenlabs/  audio/qa.json
    social/                    LinkedIn, X, Instagram, Hashnode, Dev.to, Medium copy; log.md
    logs/
    cache/                     render candidates and TTS chunks (gitignored)
```

Everything about a post stays inside its folder. There is no central store.

## Markdown: plain GFM only

Write [GitHub Flavored Markdown](https://github.github.com/gfm/): headings, lists, tables, fenced code, links, images, blockquotes, task lists, footnotes, and GitHub alerts (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`). No MDX, no components, no HTML, and no custom syntax.

- Start the body with `# <title>` so the file reads well on GitHub. The site shows the frontmatter title and hides this heading.
- Link other posts by relative path to their `index.md` (`../other-post/index.md`). The site rewrites these to page URLs.
- Do not put Mermaid code fences in `index.md`. Diagrams are rendered to images.

## Figures

Reference the **desktop dark** variant, always. A figure is the image line, then its description as a note titled **Image description**:

```markdown
![Request passes through gateway, cache, then database](./_assets/request-flow.desktop.dark.png "A cache hit never reaches the database")

> [!NOTE]
> **Image description**
>
> Four steps, left to right.
>
> 1. A request arrives at the gateway.
> 2. The gateway asks the cache.
> 3. On a hit the cache answers and the flow ends.
> 4. On a miss the database answers and the cache stores the result.
```

GitHub shows the note open, under the image. The site folds it into the figure, behind an information button.

| Part | Rule |
| :--- | :--- |
| File | `_assets/<name>.<layout>.<theme>.<ext>`: layout `desktop` or `mobile`, theme `dark` or `light`, ext `png`, `jpg`, `webp`; `<name>` kebab-case |
| Variants | `desktop.dark` is required. Ship all four. Missing `mobile` falls back to `desktop`, then missing `light` falls back to `dark` |
| Alt | The Markdown alt. Required. States what the image shows. Never "image of" |
| Caption | The Markdown image title (the quoted string). Required. Plain text, no "Figure 1:": the site numbers figures |
| Description | The **Image description** note, directly after the image line. **Required** for diagrams, charts, text figures and screenshots. Optional for a photo or illustration that the alt fully covers. It conveys everything the figure conveys; paragraphs and lists are fine |

- Do not put anything between the image line and its note, and do not use that title anywhere else.
- Do not keep a description in a separate `_assets/<name>.md` file (the legacy form): `check` errors on it.
- The site pairs themes and layouts itself. Do not use `#gh-light-mode-only`, `<picture>`, or two image links.
- Figures are opaque and use the page colours from `_site/theme.json`.
- The legacy `<name>.light.<ext>` / `<name>.dark.<ext>` naming is not valid; `check` errors on it.
- Sizes and styles: [images.md](images.md).

A cover has the same three texts in frontmatter: `media.cover.alt`, and optionally `caption` and `description` (a string, Markdown allowed). Covers are not numbered.

## Post frontmatter

```yaml
---
title: The Default Heuristic                 # required
description: One or two sentences for cards, SEO and feeds.   # required
subtitle: Optional line under the title.
status: draft                                # draft | published (default draft)
date: 2027-01-02                             # required when published
updated: 2027-01-02                          # last meaningful edit
tags: [decision-making, architecture]
tldr: One-paragraph summary shown in the Summary box.
keyTakeaways:                                # up to 6
  - …
notes:                                       # only when the post draws on notes pages
  - url: https://notes.sujeet.pro/…          # one entry per page; url and title required
    title: Title of the notes page
series:                                      # normally omitted; derived from the folder
  order: 2
media:                                       # written by `cli.mjs link`; do not hand-edit
  cover:
    desktop: { light: ./_assets/cover.desktop.light.jpg, dark: ./_assets/cover.desktop.dark.jpg }
    mobile:  { light: ./_assets/cover.mobile.light.jpg, dark: ./_assets/cover.mobile.dark.jpg }
    alt: "…"
    caption: "…"           # optional
    description: "…"       # optional, Markdown
  thumbnail: { light: ./_assets/thumbnail.light.jpg, dark: ./_assets/thumbnail.dark.jpg, alt: "…" }
  social:
    og: ./_assets/social/og.jpg
    portrait: ./_assets/social/portrait.jpg
    square: ./_assets/social/square.jpg
    landscape: ./_assets/social/landscape.jpg
    alt: "…"
  audio: { src: ./_assets/audio/episode.mp3, chapters: ./_assets/audio/chapters.json, durationSec: 612 }
  pdf: ./_assets/the-default-heuristic.pdf
  llms: ./_assets/llms.md
---
```

- The schema is strict (`_site/src/content.config.ts`): unknown keys fail the build.
- The site shows a file **only when it is linked under `media`**. It never scans for files.
- SEO image precedence: `media.social.og` → series `social/og.jpg` → `media.cover.desktop.light` → site default.

## Custom alert titles

An alert whose first paragraph is only one bold phrase, followed by more content, uses that phrase as its title in place of "Note", "Tip" and so on. The alert keeps its type colour, and GitHub shows the phrase as a bold first line.

```markdown
> [!TIP]
> **Before the design review**
>
> Bring the last three incident timelines.
```

Colour is then the only sign of the type, so for a warning or caution keep the default title or say the risk in the title.

## Research notes

A post that draws on [notes.sujeet.pro](https://notes.sujeet.pro) pages records them in two places:

| Where | What | Used by |
| :--- | :--- | :--- |
| Frontmatter `notes` | List of `{ url, title }`, one or more | Per-post `llms.txt`, `/llms.txt`, pipeline, review. Renders nothing |
| Body | A note alert titled **Sujeet's Notes**, after the intro and before the first `##` | Readers, on the site and on GitHub |

```markdown
> [!NOTE]
> **Sujeet's Notes**
>
> The [build log for the local setup](https://notes.sujeet.pro/…) has the install steps and the full prompt.
> The [model comparison](https://notes.sujeet.pro/…) has the timings behind the choice made here.
```

Every `notes` URL is linked in the panel, and every notes link in the panel is listed in `notes`. The text is written for this post ([writing.md](writing.md#the-sujeets-notes-panel)). The post keeps the core ideas; implementation detail, measurements and full sources stay in the notes.

## Groups and series

A group's `README.md` may have frontmatter (GitHub shows it as a table):

```yaml
---
title: Agent Series              # else the first `# heading`
description: One or two sentences.   # else the first paragraph
series: true                     # series page + "Part n of m" + previous/next links
order: [first-post, second-post] # post folder names; else by date, then title
kicker: "PART {n}"               # label pattern for social images
media:                           # written by `cli.mjs link`
  cover:
    desktop: { light: ./_assets/series-cover.desktop.light.jpg, dark: ./_assets/series-cover.desktop.dark.jpg }
    mobile:  { light: ./_assets/series-cover.mobile.light.jpg, dark: ./_assets/series-cover.mobile.dark.jpg }
    alt: "…"
  social: { og: ./_assets/social/og.jpg, alt: "…" }
---
```

A series also has a style bible at `<group>/.gen/series-style.json` ([images.md](images.md#series-style-bible)).

## Drafts

- `status: draft` posts are built and reachable by direct URL, with `noindex, nofollow`.
- They are listed only at `/drafts/`, a plain noindex list that also shows published posts with pending items (missing summary, cover, audio…).
- Drafts never appear in navigation, section pages, search, the sitemap, RSS or `llms.txt`.

## Cross-posting

Every post's `_assets/` folder is published at `https://sujeet.pro/<post path>/_assets/`, and the canonical URL is `https://sujeet.pro/<post path>/`. Social copy and the Hashnode, Dev.to and Medium copies: [crosspost.md](crosspost.md).
