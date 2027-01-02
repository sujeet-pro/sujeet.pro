# Workflow: `article-social` — post-publish bundle (LinkedIn article, post, slides, script, LLM notes)

Run this **only after** an article reaches `phase: "published"` (except `llms-notes.md`, which is required by the publish gate). Do not create LinkedIn copy, slides, or monologue scripts while a draft is in progress. Read first: [../voice-and-quality.md](../voice-and-quality.md).

## Per-blog deliverable bundle

| # | Deliverable | Path inside `src/articles/<slug>/` | When |
| :--- | :--- | :--- | :--- |
| 1 | Site blog (single responsive file) | `pages/index.mdx` | In progress → published |
| 2 | Supporting concept images | `diagrams/*` | In progress → published (no thumbnails by default) |
| 3 | LinkedIn article (long-form) | `social/linkedin-article.md` | After `published` |
| 4 | LinkedIn post (short-form, ≤ 1,300 chars) | `social/linkedin.md` (+ `social/linkedin.json`) | After `published` |
| 5 | Slides / artifact for screen sharing & recording | `slides/deck.html` (self-contained, local-only) | After `published` |
| 6 | Recording script | `audio/script.json` (local-only) | After `published` |

Optional binary exports (`audio/episode.mp3`, `exports/<slug>.pdf`, `social/thumbnail*`, `social/linkedin-card.png`) stay OFF by default and are generated only when explicitly opted in after publish.

## `social/linkedin-article.md` (long-form)

- Standalone adaptation of the finalized site blog for LinkedIn Articles (no MDX/JSX, no interactive lab dependencies — summarize interactive findings as concrete tables/bullets and reference supporting concept images in `diagrams/`).
- Same voice, citation, and `ASSUMPTION:` rules as the site article.
- Link back to the canonical published URL: `https://sujeet.pro/<slug>/`.

## `slides/deck.html` & `audio/script.json` (20–30 min recording cap)

- Budgets live in `sp.config.ts` (`spConfig.companion`):
  - **Target duration:** 20–30 minutes (`ASSUMPTION:` ~145 spoken words/min).
  - **Script cap:** `audio/script.json` ≤ 4,350 spoken words (`validate.mjs` warns above this cap).
  - **Slide cap:** ≤ 25 slides in `slides/deck.html` (roughly 1–1.5 min per slide), clean high-contrast layout suited for screen sharing.
- `slides/` and `audio/script.json` are local-only artifacts; `article-assets.ts` keeps them out of `dist/`.

## `social/linkedin.md` (short-form post)

- ≤ 1,300 characters. Human-first hook in the first line (a concrete tension or number from the article, not a question bait).
- Same register and banned-filler rules as the article. Never name the audience's seniority ("for Principal Engineers…").
- One link: `https://sujeet.pro/<slug>/` (published URL only; never a draft or `/prototype/` URL).
- No hashtag spam (0–3 relevant tags at most). No emoji walls.
- Any number in the post must already be sourced in the article.
- Evolution articles: the hook is usually the gap between the interview answer and the right-sized design; if `features.thumbnails` is opted in, the card is `social/linkedin-card.png` (produced by [article-media.md](article-media.md)).

## `social/linkedin.json` lifecycle (`LinkedInMetadataSchema`)

```mermaid
stateDiagram-v2
  [*] --> not_started
  not_started --> drafted: linkedin.md written
  drafted --> scheduled: owner scheduled the post
  scheduled --> published: post live (add postUrl / postUrn)
  published --> published: article revised → add revisions[] entry, bump syncedArticleVersion
```

| Field | Rule |
| :--- | :--- |
| `status` | `not-started` / `drafted` / `scheduled` / `published`. **Non-blocking**: social state never blocks a prose fix or the publish gate |
| `postUrl`, `postUrn` | Only after the owner posts. Never fabricate |
| `syncedArticleVersion` | `article.json` `version` the post copy matches |
| `cardPath` | Literal `social/linkedin-card.png` |
| `revisions[]` | `{ date, note }` per change after posting |

Posting is manual (the owner posts); no automation, no API calls.

## `llms-notes.md`

Short notes for LLM consumers, included in `/<slug>/llms-full.txt`:

- What the article decides and why, in 5–10 bullets.
- Assumptions (copy the `ASSUMPTION:` items verbatim) and the date pricing was checked (`pricingAsOf`).
- What the interactive lab shows that the text does not (levels, failure injection).
- Do not restate the whole article; do not include draft slugs or prototype URLs.
