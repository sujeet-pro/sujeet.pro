# Social copy and cross-posts

Working files in the post's `.gen/social/` folder; the site never reads them. Posting is manual: the owner posts, and there is no automation or API call.

Run this on a finalized (`published`) post. For a draft, the four written pieces may be prepared; every preview carries a draft warning (outside the text to paste).

## Preview files

Every file in `.gen/social/` except the three paste files and `log.md` is a preview: open it in any Markdown viewer (VS Code, GitHub, Antigravity) and see the images, the exact text to paste and the notes for that platform. Images use relative paths (`../../_assets/…`).

| File | Platform | Text written by | What it holds |
| :--- | :--- | :--- | :--- |
| `README.md` | n/a | Pipeline | Index: every piece with thumbnail, status, character count, link placement, and the posting checklist in order |
| `linkedin-article.md` | LinkedIn Articles | Agent | Cover, figures with alt text, headline, [article](#linkedin-article) |
| `linkedin-post.md` | LinkedIn feed | Agent | Image, alt text, post, first comment |
| `x-post.md` | X | Agent | Image, alt text, single post, optional thread |
| `instagram.md` | Instagram | Agent | Image, [carousel list](#which-image-goes-where), caption, bio link |
| `hashnode.md`, `devto.md`, `medium.md` | [Exact copies](#exact-copies) | Pipeline | Paste or import file; nothing else in it |
| `hashnode.preview.md`, `devto.preview.md`, `medium.preview.md` | Exact copies | Pipeline | Fields, cover and the body with local images |
| `log.md` | n/a | Owner | What was posted where. Created if missing, never overwritten |

The exact copies keep their notes in a separate `*.preview.md` because anything added to them would be pasted or imported with the article.

```text
node .agents/pipeline/cli.mjs crosspost <post>            # create or refresh everything
node .agents/pipeline/cli.mjs crosspost <post> --counts   # measure the written pieces; exit 1 if something needs fixing
```

1. Run `crosspost`: it writes the scaffolds, with a `WRITE:` placeholder in each written piece.
2. The agent replaces the placeholders, **only between the `sp:copy` markers**.
3. Run `crosspost` again: head, counts, checks and index are rebuilt; the text between the markers is kept.

- The text to paste sits in `text` code blocks, so it copies cleanly. The LinkedIn article is rendered Markdown instead: copy from the rendered view so headings, bold and lists survive.
- A file without markers (hand-written) is left alone, with a warning.
- A draft post gets previews only; exact copies need a published post (`--allow-draft` for tests). With `--all`, drafts are skipped.
- Status: `to write`, `fix` (a check fails), `draft` (post not published), `ready`, or `posted <date>`. A piece counts as posted when `log.md` has a row with its file name in **File** and a URL.
- Checks per piece: limits, hashtags, link placement, banned filler and bait, and for the article tables, missing images and the canonical link.

## Which image goes where

Paths are under `_assets/`.

| Destination | Image | Size |
| :--- | :--- | :--- |
| Any pasted link (LinkedIn, X, Slack) | automatic from `og:image`: `social/og.jpg` | 1200×630 |
| LinkedIn image post | `social/portrait.jpg` (or `square.jpg`) | 1080×1350 (1080×1080) |
| LinkedIn article cover | `social/landscape.jpg` (LinkedIn asks for 1920×1080 and crops to 16:9) | 1600×900 |
| X photo post | `social/landscape.jpg` (or `og.jpg`) | 1600×900 |
| Instagram feed | `social/portrait.jpg` | 1080×1350 |
| Instagram carousel (optional) | the figures' `<name>.mobile.light` files, if between 1.91:1 and 3:4; the preview lists them and what it left out | varies |
| Instagram or LinkedIn story | `social/story.jpg` | 1080×1920 |
| Hashnode, Dev.to cover | `social/landscape.jpg`, set by `crosspost` | 1600×900 |

- A LinkedIn post carries a link preview or an attached image, not both: attach the image (if the link is in the body, remove the preview card).
- Alt text for every attached image comes from `media.social.alt` (figures: the Markdown alt).
- Dev.to states 1000×420 as the best cover size, so it will crop 16:9: check the preview. `ASSUMPTION:` Hashnode may crop too.
- A missing image: say so and hand off to the `post-images` skill.

## Platform limits

Checked 2027-01-02; sources in the [research report](../plans/research-2027-01-02.md#cross-posting-platforms).

| Platform | Limit | Our rule |
| :--- | :--- | :--- |
| LinkedIn post | 3,000 characters (`ASSUMPTION:` counted as UTF-16 units) | Aim for 600 to 1,300; ≤ 3 hashtags |
| LinkedIn article | 125,000 characters; no tables in the editor | Turn tables into lists |
| X post (without Premium) | 280 weighted characters; each link counts 23; each emoji counts 2 | Count before finishing; 280 per post in a thread |
| Instagram caption | 2,200 characters; 5 hashtags | ≤ 5 hashtags. Caption links are not clickable for most accounts: say "link in bio" |
| Dev.to | 4 tags; `canonical_url` in front matter | Set by `crosspost` |
| Hashnode | 15 tags; canonical URL field | Set by `crosspost` |
| Medium | Import tool sets the canonical link; no tables in the editor | Prefer import |

## Copy rules

- First line is the hook: a concrete tension, number or moment from the post, not bait in question form.
- Each piece makes the same one point as the post ([writing.md](writing.md#one-point-one-argument)).
- Banned filler as in [writing.md](writing.md#banned-filler). Never name the reader's seniority.
- One link, to `https://sujeet.pro/<post path>/`, placed as [link placement](#link-placement) says. Never link a draft.
- Every number, fact and experience is already in the post or its notes. "From experience" means an experience Sujeet recorded; without one, open on the post's scene or number. Life copy follows the [privacy rules](writing-life.md#privacy-rules).

## Tone matrix

The kind comes from the section folder; the piece sets the shape and register. The opening lines are **examples of the register**, not text to reuse.

| Piece | Engineering | Life |
| :--- | :--- | :--- |
| LinkedIn article | The post's argument as a considered long read, with a little more context for a general professional audience. Headings that say something, one clear takeaway. <br>*Example:* "Most teams write 'max 50 characters' without ever deciding what a character is." | The story with its scene intact, warm and unhurried; one takeaway offered lightly. <br>*Example:* "The dal was already on the stove when I realised we had no cumin." |
| LinkedIn post | Personal hook, one sharp insight, short lines, a real question that invites comments. No hype. <br>*Example:* "One family emoji. One character to the person who typed it. Eleven to JavaScript." | A moment first, then why it stuck. Conversational and a bit playful. <br>*Example:* "I planned a quiet Sunday. The bicycle chain had other ideas." |
| X post or thread | Punchy, one idea, wit welcome. The number does the work; a thread only when each post stands alone. <br>*Example:* "'Max 50 characters' is not a requirement until it names the unit." | Short, funny where the story is, self-deprecating rather than clever. <br>*Example:* "Day one of sourdough: I have made a very confident brick." |
| Instagram caption | Visual first and friendly: one line on the picture, the idea in plain words, carousel-friendly ("swipe for…"). <br>*Example:* "One emoji, eleven 'characters'. Swipe to see why." | Warm and sensory: the photo's moment, a small detail, an easy sign-off. <br>*Example:* "This is the face of someone who has just found the last good mango." |
| Hashnode, Dev.to, Medium | The post's own text and tone. Nothing is rewritten. | The same. |

Sentence length, emoji and hashtags:

| Piece | Lines | Emoji | Hashtags |
| :--- | :--- | :--- | :--- |
| LinkedIn article | Paragraphs | Only those the post uses | None |
| LinkedIn post | One idea per line | Rare; engineering: only when the subject is one | ≤ 3, at the end |
| X | Fragments are fine | Sparing | 0 to 2 |
| Instagram | 2 to 4 short paragraphs | Sparing; Life may use a few | ≤ 5, at the end |

### Banned patterns

| Pattern | Example | Instead |
| :--- | :--- | :--- |
| Announcement filler | "I'm thrilled to announce…", "Excited to share…" | Start with the thing itself |
| Engagement bait | "Agree?", "Comment 'yes' below", "Like if you…", "Which one are you? 👇" | A question you want answered |
| Link pointing | "Link in comments 👇👇", arrows and pleas | Say nothing; or one plain sentence on what the link adds |
| Emoji walls and bullets made of emoji | "🚀🔥💡✨" | Plain lines |
| Hashtag stuffing | Ten tags, or tags mid-sentence | A few specific ones at the end |
| Fake suspense | "You won't believe…", "…and that changed everything." | The concrete number or moment |

LinkedIn says it is reducing engagement-bait and click-driven posts ([2026-03-12](https://news.linkedin.com/2026/ImprovingTheFeed)).

## Link placement

Settings: [`.agents/crosspost.json`](../crosspost.json) (`linkPlacement` and `linkText` per platform; the owner edits it). The step and the skill read it; `--counts` flags copy that disagrees. Evidence and sources, checked 2027-01-02: [research report](../plans/research-2027-01-02.md#cross-post-link-placement).

| Piece | Default | Other values | Why |
| :--- | :--- | :--- | :--- |
| LinkedIn article | `end`: "Originally published at <URL>" | none | A long read on LinkedIn; the link is for those who want the original. Publish it after the site |
| LinkedIn post | `comment`: the author's first comment | `post` (URL at the end of the body), `article` (the post shares the LinkedIn article, no external link) | LinkedIn says links are not penalised; observational studies still measure fewer impressions for link posts, and disagree on whether a comment avoids it |
| X | `post`: in the body | `reply` | X staff and owner say links are not deboosted and replies are unnecessary |
| Instagram | `bio`: "link in bio", plus a story link sticker | none | Caption links are clickable only for some paying subscribers |
| Hashnode, Dev.to, Medium | `canonical` | none | The canonical field points search engines at sujeet.pro |

For the owner's question, in short: the full article carries its own link at the end; for the **short LinkedIn post**, write it to stand alone and put the link in your first comment, or use `article` to share the LinkedIn article and keep the reader on LinkedIn. No option is proven to get more reach; compare your own numbers after a few posts.

## LinkedIn article

Start from `index.md` and adapt it:

- Keep the argument and section order; shorten where LinkedIn readers skim.
- Make links absolute: `../other/index.md` → `https://sujeet.pro/<section>/…/other/`.
- Figures: `![alt](../../_assets/<name>.desktop.light.<ext>)` (renders in the preview; upload each by hand), the title as an italic line below. Use the "Image description" alert's text as context, not as a block.
- Replace tables with lists. Replace alerts with a blockquote that opens with a bold title.
- End with "Originally published at <canonical URL>" and keep the notes links.
- The headline goes in the `text` block under "Headline:".

## Exact copies

`crosspost` writes `hashnode.md`, `devto.md`, `medium.md` and a `*.preview.md` for each, for published posts (drafts only with `--allow-draft`, test only). Never hand-edit them: change the post and run it again.

The body is the post unchanged, except:

| Change | Detail |
| :--- | :--- |
| Title heading | The leading `# <title>` is dropped (Medium gets title and subtitle headings) |
| Images | Absolute URLs; figures switch to `desktop.light` when it exists |
| Links | Relative links become absolute `https://sujeet.pro/…` URLs. Code is left alone |
| Alerts | Plain blockquote with a bold title |
| Image description alerts | Dev.to: `{% details Image description %}` … `{% enddetails %}` ([editor guide](https://dev.to/p/editor_guide)). Hashnode, Medium: a blockquote that opens with *Image description:*. The Markdown alt stays the image alt |
| Dollar signs | Hashnode only: escaped on lines that would render as LaTeX |
| First line | `Originally published at <canonical URL>` |

| File | Front matter | How the owner posts it |
| :--- | :--- | :--- |
| `devto.md` | `title`, `published: false`, `description`, `tags` (≤ 4), `canonical_url`, `cover_image`, `series` | Paste into the Markdown editor, preview, set `published: true` |
| `hashnode.md` | `title`, `slug`, `subtitle`, `tags` (≤ 15), `cover`, `canonical`, `saveAsDraft: true` | Editor: paste the body, then set title, subtitle, tags, cover and the original URL under "Are you republishing?". The front matter matches Hashnode's GitHub publishing format, which needs Hashnode Pro. `ASSUMPTION:` the web editor does not read front matter |
| `medium.md` | none (Medium has none) | Preferred: Medium → Stories → Import a story → the post URL (sets the canonical link and date). Fallback: paste the rendered text, then More settings → Advanced settings → "This story was originally published elsewhere" |

## After the post changes

When `index.md` changes after something was posted, run `crosspost` again and add a dated line to `.gen/social/log.md`. Update a posted copy only for corrections to facts.
