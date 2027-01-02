---
name: series
description: >-
  Creates and maintains a post series on sujeet.pro: group folder README frontmatter (series, order, kicker), the
  visual style bible in .gen/series-style.json, and series cover and social images. Covers "make these posts a
  series", "add part 3", reordering parts. Don't use for writing an individual part (use engineering-write or life-write) or for images
  of a standalone post (use post-images).
---

# series

## Decide

```text
├─ New series            → all steps
├─ Add a part            → step 1 (order), then post → post-images with the style bible
├─ Reorder               → step 1 only
└─ Change the look       → step 2, then re-render all series images (ask first)
```

## 1. Group folder and README

`<section>/<group>/` with parts at `<section>/<group>/<post>/` (posts stay within 3 levels).

```yaml
---
title: Agent Series
description: One or two sentences.
series: true
order: [first-post, second-post]   # post folder names; else by date, then title
kicker: "PART {n}"
---

# Agent Series

One paragraph for GitHub readers, with relative links to the parts.
```

`media:` is written by `cli.mjs link`.

## 2. Style bible: `<group>/.gen/series-style.json`

Recurring setting, motif or mascot, light and dark palette, typography, title treatment, reference images. Example: [images.md](../../guidelines/images.md#series-style-bible). The owner approves it before the first render.

## 3. Series images, in `<group>/_assets/`

| File | Size | Aspect |
| :--- | :--- | :--- |
| `series-cover.desktop.{light,dark}.jpg` | 1600×900 | 16:9 |
| `series-cover.mobile.{light,dark}.jpg` | 1080×1080 | 1:1 |
| `social/og.jpg` | 1200×630 | 16:9, cropped |
| `social/portrait.jpg` | 1080×1350 | 4:5 |
| `social/square.jpg` | 1080×1080 | 1:1 |
| `social/landscape.jpg` | 1600×900 | 16:9 |

```text
node .agents/pipeline/cli.mjs image-plan <group>      # ids series-cover and social
node .agents/pipeline/cli.mjs images <group>          # or images <group> --import after generate_image
node .agents/pipeline/cli.mjs link <group>
```

Incoming names: `<group>/.gen/images/incoming/series-cover.<desktop|mobile>.<light|dark>.png` and `social.<og|portrait|square|landscape>.png`. Pass the approved reference image to every later `generate_image` call so the motif holds.

## 4. Each part

- Its plan sets `seriesStyle` and uses the kicker and series line in `text`.
- The site adds "Part n of m" and previous/next links; do not write them in the body.

Check: `node .agents/pipeline/cli.mjs link <post> <group>`, `check <post> <group>`, then build the site and open the group page.
