---
name: post-images
description: >-
  Plans and generates every image for a sujeet.pro post or series: cover, thumbnail, social images (Open Graph,
  LinkedIn, Instagram, X) and inline figures or diagrams, with exact pixel sizes, light and dark variants, alt text,
  captions and descriptions, using Antigravity generate_image (Nano Banana), ComfyUI, Mermaid or HTML templates.
  Also revises an existing image on request ("article X's cover: warmer light") by generating candidates to pick from.
  Don't use for social post text (use post-crosspost), audio (use post-voice), series README and style bible setup
  (use series) or running the whole pipeline (use post-media).
---

# post-images

**Per kind:** the default art style is the `imageStyle` of the post's kind ([content-kinds.json](../../content-kinds.json), [images.md](../../guidelines/images.md#style-per-kind)): Engineering `explanatory-illustration`, Life `warm-illustration`. Life images follow the [privacy rules](../../guidelines/writing-life.md#privacy-rules).

## Explain it in one picture

Cover, thumbnail and social art must pass **guess the topic**: someone who sees only the image (thumbnail at 400 px, no title) can say what the post is about in a few words. Draw the idea with recognisable objects and shapes (a waveform into a funnel that gives a clean page), not an abstract metaphor. One focal idea, few large objects, plain background, strong contrast, no text or faces ([rules and how to show concepts without text](../../guidelines/images.md#explain-it-in-one-picture)).

## Sizes

Exact pixels. Files under `<post>/_assets/`.

| Image | File | Width × height | `aspect_ratio` | Themes | Text |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Cover desktop | `cover.desktop.{light,dark}.jpg` | 1600×900 | 16:9 | both | no |
| Cover mobile | `cover.mobile.{light,dark}.jpg` | 1080×1080 | 1:1 | both | no |
| Thumbnail | `thumbnail.{light,dark}.jpg` | 800×450 | 16:9 | both | no |
| Open Graph / X card / link preview | `social/og.jpg` | 1200×630 | 16:9 (cropped) | one | yes |
| Social portrait | `social/portrait.jpg` | 1080×1350 | 4:5 | one | yes |
| Social square | `social/square.jpg` | 1080×1080 | 1:1 | one | yes |
| Social landscape | `social/landscape.jpg` | 1600×900 | 16:9 | one | yes |
| Story (optional) | `social/story.jpg` | 1080×1920 | 9:16 | one | yes |
| Figure art desktop | `<name>.desktop.{light,dark}.jpg` (or png, webp) | 1600×900 | 16:9 | both | only if it explains |
| Figure art mobile | `<name>.mobile.{light,dark}.jpg` | 1080×1350 | 4:5 | both | only if it explains |
| Figure diagram desktop | `<name>.desktop.{light,dark}.png` | 1600 × ≤ 1200 | rendered | both | labels |
| Figure diagram mobile | `<name>.mobile.{light,dark}.png` | 1080 × ≤ 1920 | rendered | both | labels |
| Series cover | group `_assets/series-cover.{desktop,mobile}.{light,dark}.jpg` | 1600×900, 1080×1080 | 16:9, 1:1 | both | no |

Social text safe area: inside the central 80%. `og.jpg`: also keep clear of the top and bottom edges (16:9 is cropped to 1.91:1, X crops to 2:1). Story: text between 14% and 65% of the height.

## Decide

```text
Change to an image that already exists? → Revise from chat
Which image?
├─ Flow / hierarchy / sequence figure     → Mermaid (.gen/diagrams/<name>.mmd)
├─ 2×2 / before-after / 3 steps figure    → renderer "template"
├─ Cover / thumbnail / art figure         → generative
└─ Social                                 → Nano Banana (art + text), or ComfyUI art + template overlay
Where am I running?
├─ Antigravity (generate_image available) → Route A
└─ Owner's Mac with ComfyUI + Ollama      → Route B
```

## Revise from chat

For requests like "the-default-heuristic cover: warmer light, show the door open, fewer stones". Never edit `_assets/` by hand.

1. **Resolve** the post (title or slug in the owner's words; `cli.mjs status`) and the plan image `id` in `.gen/images/plan.json`: "cover", "thumbnail", "social" / "share image", or the figure whose alt or caption matches. Ask only if two fit.
2. **Save** the entry: `node .agents/pipeline/cli.mjs images <post> --ids <id> --revise`
3. **Rewrite** only that entry to apply the feedback: `scene` (cover, thumbnail, art), `text` (social wording), `data` or `.gen/diagrams/<id>.mmd` (figures). Then delete its `prompts` (social art: `art.prompt`). Keep [subjects that work](../../guidelines/images.md#subjects-that-work); say so if the request asks for people or lettering.
4. **Generate candidates** (4 unless asked; figures usually 1):
   - Local: `node .agents/pipeline/cli.mjs images <post> --ids <id> --candidates 4 --note "<feedback>"`
   - Antigravity: compose the prompt from the new scene, call `generate_image` with the current image as reference (`image_paths`), light first, dark referencing it. Save as `.gen/images/candidates/<id>/incoming/<n>.<light|dark>.png` (social: `<n>.png`), then `images <post> --ids <id> --import-candidates --note "<feedback>"`
5. **Show** them: drop or flag any that fail guess the topic, attach the images in chat, each labelled with its `c<NNN>`, and name `.gen/images/candidates/index.html`.
6. **Pick** when the owner chooses: `images <post> --pick <id>@c003`, then `link <post>` and `check <post>`.
   - None good: adjust and repeat from step 3. Giving up: `images <post> --prune <id>` restores the previous entry.
7. **Prune** when the owner is done, and before merge: `images <post> --prune <id>`.

## Step 1: plan

1. Read [images.md](../../guidelines/images.md), [lessons.md](../../guidelines/lessons.md) and the post. In a series, read `<group>/.gen/series-style.json`.
2. Start figures from `.gen/images/figures.md` if it exists. Write `.gen/images/plan.json` to the schema in [image-plan.md](../../guidelines/image-plan.md): ids `cover`, `thumbnail`, `social`, and one per figure; every variant with `width`, `height`, `file`, `aspect`; prompts; alt, caption, description. Set `"locked": true`.
   - For Route A set `"renderer": "nano-banana"` on cover, thumbnail, social and art figures.
   - Local alternative: `node .agents/pipeline/cli.mjs image-plan <post>`, then review and edit.
3. Figures: 3–7 elements, one idea, plain labels. Give each an alt, caption and description.

## Route A: Antigravity, Nano Banana

1. If Node works: `node .agents/pipeline/cli.mjs images <post> --print-prompts` and use its prompts and target names. Otherwise read them from `plan.json`.
2. For each variant call `generate_image`:

   | Argument | Value |
   | :--- | :--- |
   | `prompt` | `prompts.<theme>` from the plan |
   | `aspect_ratio` | the variant's `aspect` |
   | `image_name` | `<id>_<layout>_<theme>` (social: `social_<layout>`) |
   | `image_paths` | ≤ 3 references: series sample, and the approved light image when making dark or mobile |

3. Order: desktop light → desktop dark (reference the light one) → mobile variants → social (reference the cover).
4. Copy each result into the repo:
   - cover and art figures: `.gen/images/incoming/<id>.<layout>.<theme>.png`
   - thumbnail: `.gen/images/incoming/thumbnail.desktop.<theme>.png`
   - social: `.gen/images/incoming/social.<og|portrait|square|landscape|story>.png` (one generation per size keeps text uncut; a single `social.png` is cropped to all sizes)
5. Look at every result. Regenerate on a wrong word, a stray text, a backdrop seam or a changed composition.
6. Finalise: `node .agents/pipeline/cli.mjs images <post> --import` (crops to exact size, QA, writes `_assets/`), then `link <post>`.
7. No Node: commit the incoming files and list `--import` and `link` as pending in the PR.

Prompt templates: [references/prompts.md](references/prompts.md) (read before writing prompts).

## Route B: local (ComfyUI, Mermaid, templates)

```text
node .agents/pipeline/cli.mjs image-plan <post>                 # skip if the plan is hand-written and locked
node .agents/pipeline/cli.mjs diagrams <post>
node .agents/pipeline/cli.mjs images <post>
node .agents/pipeline/cli.mjs images <post> --ids cover --reroll --force   # redo one (all its variants)
node .agents/pipeline/cli.mjs link <post>
node .agents/pipeline/cli.mjs check <post>
```

Social images locally use `"renderer": "template"`: ComfyUI (or gradient) art plus an exact HTML text overlay. Add the story size with `image-plan <post> --story`.

ComfyUI prompts: 3–5 prose sentences, colours as words, no tag lists or negative prompts, say "no people and no text" when text-free.

## Insert figures

When a figure's `desktop.dark` file exists, add its Markdown line and its **Image description** note to `index.md` at the planned placement ([content.md](../../guidelines/content.md#figures)). Leave both out until then: a missing file fails the build. `link` never edits the body; `images` only adds a missing note under an existing image line.

## Accessibility

| Text | Rule |
| :--- | :--- |
| Alt | What is shown, one sentence, never "image of" |
| Caption | Markdown image title: the takeaway |
| Description | **Image description** note under the image; required for diagrams, charts, text figures and screenshots; every label and relationship |

For the cover, give the plan entry `alt`, `caption` and `description`; `link` writes them to `media.cover`.

Reference figures as `./_assets/<name>.desktop.dark.<ext>`.

## Done

- [ ] Cover, thumbnail and social art pass guess the topic (compare `vision.about` with the post; it is a hint, not the test)
- [ ] Sizes and file names match the table
- [ ] Every rendered figure is referenced in `index.md`
- [ ] Light and dark share composition; figures blend into `#FAFAFA` / `#1E1E1E`, covers need no edge match
- [ ] Every word on social images spelled correctly
- [ ] Mobile figures readable at 390 px
- [ ] Anything not rendered is listed with its command
