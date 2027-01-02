---
name: post-crosspost
description: >-
  Turns a finalized sujeet.pro post into cross-posts in .gen/social/: a long LinkedIn article, short text and image
  posts for LinkedIn, X and Instagram, and exact copies for Hashnode, Dev.to and Medium with canonical URLs, and
  states which image goes where. Covers sharing, promoting, announcing and republishing a post. Don't use for
  creating the images (use post-images), editing the article (use engineering-write or life-write) or publishing it to
  the site (use post).
---

# post-crosspost

Read [crosspost.md](../../guidelines/crosspost.md) (preview files, tone matrix, link placement, limits), the post, and [crosspost.json](../../crosspost.json) (`linkPlacement` per platform). Agents never post and never call a social API.

## Decide

```text
Post status?
├─ published → written pieces and exact copies
└─ draft     → written pieces only (previews carry the draft warning)
Which channel?
├─ All (default) → steps 1–4
└─ One           → write only that file's copy
Kind?  → engineering | life, from the section; tone from the matrix (crosspost.md#tone-matrix)
```

## 1. Scaffold

```text
node .agents/pipeline/cli.mjs crosspost <post>
```

Writes a preview per piece (images, alt text, first comment, counts), `README.md`, `log.md` and, for published posts, the exact copies with their previews. Pass on its warnings (for example tables on Medium). Without Node, list the command as pending; do not build the files by hand.

## 2. Write the four pieces

Replace the `WRITE:` blocks, **only between the `sp:copy` markers**. One prompt per piece, with the post as input:

```text
Write the <piece> for this post in the <engineering|life> register of the tone matrix. Keep its one point.
First line is the hook: a concrete tension, number or moment, not a bait question. Use only facts and experiences
in the post. Link placement: <value from crosspost.json>. No banned filler (writing.md) and none of the banned
patterns (crosspost.md#banned-patterns).
```

| File | Shape between the markers |
| :--- | :--- |
| `linkedin-article.md` | Headline block, then rendered Markdown, [adapted](../../guidelines/crosspost.md#linkedin-article); no tables; canonical link last |
| `linkedin-post.md` | One `text` block: hook, short lines, a real question, ≤ 3 hashtags (aim 600–1,300 characters) |
| `x-post.md` | One `text` block under "Single post" (≤ 280 weighted); thread of ≤ 5 blocks under the thread heading, or delete that heading |
| `instagram.md` | One `text` block: caption, "link in bio", ≤ 5 hashtags |

Put the URL in the copy only where `linkPlacement` is `post` (or `end`). The preview generates the first comment or reply.

## 3. Check

```text
node .agents/pipeline/cli.mjs crosspost <post>            # refresh previews and index
node .agents/pipeline/cli.mjs crosspost <post> --counts   # must exit 0
```

- Every number is in the post. Life posts: privacy rules hold.
- Each attached image exists; if not, hand off to `post-images`.

## 4. Report

Point the owner to `.gen/social/README.md`. Per piece: file, status, count, where the link goes. Remind them to record URLs in `log.md`.
