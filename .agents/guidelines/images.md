# Images: strategy, sizes, styles, accessibility, prompts

Every post gets an **image plan** before anything is rendered: [image-plan.md](image-plan.md). Platform size sources: [research report](../plans/research-2027-01-02.md).

## Kinds

| Kind | Job | Style | Generator | Text on image |
| :--- | :--- | :--- | :--- | :--- |
| cover | Explain the post's idea in one picture | Explanatory illustration (Engineering) or story scene (Life) | ComfyUI or Nano Banana | No |
| thumbnail | The cover idea, readable at list size | The same picture with fewer, bigger objects | ComfyUI or Nano Banana | No |
| social | Say what the post is at a glance on LinkedIn, X, Instagram | Bold title, 1–2 highlighted keywords, optional kicker, footer, concept illustration | Nano Banana (art + text) or ComfyUI art + HTML overlay template | Yes |
| figure | Explain one idea in 10 seconds | Diagram, concept card, or art when it represents the content | Mermaid, HTML template, ComfyUI, Nano Banana | Only if it explains |
| series cover / social | Identify the series | Series style bible | As cover / social | As cover / social |

## Explain it in one picture

Art is there to make the post's core idea recognisable at a glance, not to decorate it.

**Guess the topic:** someone who sees only the cover, or the thumbnail at 400 px wide, without the title, can say what the post is about in a few words. "Dictation gets cleaned up" passes. "Some wire on a table" fails, however nice it looks.

| Rule | Detail |
| :--- | :--- |
| Explanatory first | A literal-leaning scene, or a simple diagram-like composition of recognisable objects and shapes. No metaphor that only works once the title explains it |
| One focal idea | One thing happens or one contrast is shown |
| Few, large objects | 2 to 5; each nameable at thumbnail size |
| Plain background, strong contrast | No texture, clutter or background blur |

Showing a concept without text:

| To show | Use |
| :--- | :--- |
| Flow or cause | Arrows, left to right |
| Kinds or groups | Colour coding, plus a difference in shape |
| More and less | Size contrast, or one big piece against many small ones |
| Before and after, two choices | Two halves, or a fork |
| Writing, pages, messages | Thick solid bars in place of lines |
| Yes, no, private | Plain icons without letters: check mark, cross, lock |
| A limit | A container that the contents overflow |

## Style per kind

The default art style follows the post's [content kind](content.md#content-kinds) (`imageStyle` in [`../content-kinds.json`](../content-kinds.json)):

| Kind | Preset | Looks like |
| :--- | :--- | :--- |
| Engineering | `explanatory-illustration` | Clean flat or slightly isometric vector explainer: devices, blocks, pipelines, roads, charts without numbers |
| Life | `warm-illustration` | A warm, friendly scene of one story moment, told with places and objects |

Life art has no people, not even silhouettes: vision QA rejects them. Use another preset only when it fits the idea better (`image-plan --style <name>`, or `style` in a hand-written plan).

## Size catalogue

Exact pixels. Nano Banana cannot produce exact sizes: ask for the aspect, then `cli.mjs images <post> --import` crops and resizes.

| Image | File under `_assets/` | Width × height | Ask for aspect | Themes |
| :--- | :--- | :--- | :--- | :--- |
| Cover, desktop | `cover.desktop.{light,dark}.jpg` | 1600×900 | 16:9 | light + dark |
| Cover, mobile | `cover.mobile.{light,dark}.jpg` | 1080×1080 | 1:1 | light + dark |
| Thumbnail | `thumbnail.{light,dark}.jpg` | 800×450 | 16:9 | light + dark |
| Open Graph (`og:image`, X card, LinkedIn link) | `social/og.jpg` | 1200×630 | 16:9, cropped | one |
| Social portrait (LinkedIn, Instagram feed) | `social/portrait.jpg` | 1080×1350 | 4:5 | one |
| Social square | `social/square.jpg` | 1080×1080 | 1:1 | one |
| Social landscape (X photo post) | `social/landscape.jpg` | 1600×900 | 16:9 | one |
| Story (optional) | `social/story.jpg` | 1080×1920 | 9:16 | one |
| Figure art, desktop | `<name>.desktop.{light,dark}.<ext>` | 1600×900 | 16:9 | light + dark |
| Figure art, mobile | `<name>.mobile.{light,dark}.<ext>` | 1080×1350 | 4:5 | light + dark |
| Figure diagram, desktop | `<name>.desktop.{light,dark}.png` | 1600 × content, ≤ 1200 | rendered, not prompted | light + dark |
| Figure diagram, mobile | `<name>.mobile.{light,dark}.png` | 1080 × content, ≤ 1920 | rendered, not prompted | light + dark |
| Series cover | `series-cover.{desktop,mobile}.{light,dark}.jpg` | 1600×900, 1080×1080 | 16:9, 1:1 | light + dark |
| Series social | `social/{og,portrait,square,landscape}.jpg` in the group | as above | as above | one |

Keep social files under 5 MB.

## Light and dark

- Same scene and composition in both. Only lighting and palette change. The pipeline renders them from one seed and re-renders the whole set if one fails QA.
- Light = daylight, airy. Dark = night, low-key.
- Social images are theme-less: pick the treatment with the best contrast.

## Figures blend, covers are framed

| | Figures | Covers, thumbnails, series covers |
| :--- | :--- | :--- |
| Edges | Backdrop is exactly the page colour: light `#FAFAFA`, dark `#1E1E1E` (`_site/theme.json`) | The site frames them with rounded corners; no edge matching |
| Text colour | Light `#1E1E1E`, dark `#ECECEC` | n/a |
| Transparency | None | None |

A figure with a visible box, seam or gradient backdrop fails review.

**On the site:** commit PNG or JPG at full size. The build serves AVIF and WebP, and readers can enlarge figures and post covers to the original's pixel size ([site.md](site.md#image-viewer)).

## Social text

| Part | Rule |
| :--- | :--- |
| Title | ≤ 8 words. May be shorter than the post title; same claim |
| Highlight | 1 or 2 keywords from the title, in the accent colour |
| Kicker | Optional, e.g. the series part ("PART 03") |
| Footer | Series line or `sujeet.pro` |
| Safe area | Text inside the central 80% (≥ 10% margin on every side) of that file's canvas |
| Story safe area | Text between 14% and 65% of the height, ≥ 6% side margins |
| Accuracy | No number or claim that is not in the post |
| Proofread | Read every rendered word. One typo means re-render or use the overlay template |

Each ratio is its own file, so never rely on a platform cropping one into another.

The overlay template (`templates/images/social.html`) gives text and art separate zones, so text is never set on the art:

| Size | Text | Art |
| :--- | :--- | :--- |
| `og`, `landscape` | Left column, up to 51% of the width; footer at its foot | Right 48%, fading in from the left |
| `square` | Title in the top 47%; footer bottom left | Bottom right |
| `portrait` | Title in the top 44%; footer in a clear band at the bottom | Between the two |
| `story` | Title and footer together, between 14% and 45% | Everything below the footer |

Nano Banana cards follow the same rule: ask for the text on a calm area away from the subject.

## Series style bible

`<group>/.gen/series-style.json`, reused by every cover and social image in the series. The reference for the feel is <https://harshakatkam.dev/series/agent-series>.

```json
{
  "name": "Agent Series",
  "setting": "A cosy desk by a window at night",
  "motif": "A small round robot with one amber eye",
  "palette": { "light": "warm white, sand, cobalt accent", "dark": "deep navy, charcoal, amber accent" },
  "accent": "#7DB2FF",
  "typography": "Heavy geometric sans, top-left title, highlighted keywords in the accent colour",
  "titleTreatment": { "kicker": "PART {n}", "footer": "Agent Series · sujeet.pro" },
  "referenceImages": ["../_assets/social/og.jpg"]
}
```

The pipeline adds `setting`, `motif` (or `mascot`) and the theme's `palette` to every prompt, uses `accent` for title highlights, and fills kicker and footer from the group `kicker` and `titleTreatment`. `referenceImages` are relative to `.gen/`; pass them to Nano Banana for every later post so the motif stays the same.

## Figures

The reader is a Staff engineer, Director or VP who gives the figure 10 seconds.

| Rule | Detail |
| :--- | :--- |
| Elements | 3 to 7 boxes, cards or objects |
| Labels | Plain language, 1 to 4 words |
| Ideas | One per figure. Two ideas means two figures |
| Detail | No class names, config keys, endpoints or code |
| Flow | Desktop left-to-right or grid; mobile vertical with larger labels |
| Colour | Never the only carrier of meaning; add a label or shape |

| Bad | Good |
| :--- | :--- |
| 14-node architecture with every queue and retry | 4 boxes: Request → Gateway → Cache → Database |
| `Intl.Segmenter({granularity:'grapheme'})` as a node | "Count what people see" |
| Sequence diagram of every cursor call | Before/after card: "Cut by code unit" vs "Cut by visible character" |
| A stock photo of a server rack | No figure, or a concept card that states the trade-off |

### Which generator

| Content | Use |
| :--- | :--- |
| Flow, hierarchy, sequence | Mermaid: `.gen/diagrams/<name>.mmd`, optional `<name>.mobile.mmd` (else derived by switching `LR` to `TB` with larger text) |
| 2×2, before/after, 3 steps, comparison | HTML template: `concept-2x2`, `flow-3step`, `compare` |
| A scene or explanatory picture that is the content | ComfyUI or Nano Banana |

## Alt, caption, description

Figures and covers carry all three. The Markdown form and when a description is required: [content.md](content.md#figures).

| Text | Where | Rule |
| :--- | :--- | :--- |
| Alt | Markdown alt; `alt` in frontmatter for cover and social | One sentence, what is shown. No "image of". No duplicate of the caption |
| Caption | Markdown image title; `media.cover.caption` for a cover | The takeaway, one line |
| Description | The **Image description** note under the image; `media.cover.description` for a cover | Required for diagrams, charts, text figures and screenshots. Every label, relationship and direction, in reading order, as plain prose or a list. Recommended for a cover: the objects in the picture |

Example for `request-flow`:

- Alt: `Request passes through gateway, cache, then database`
- Caption: `A cache hit never reaches the database`
- Description: `Four steps, left to right. 1. A request arrives at the gateway. 2. The gateway asks the cache. 3. On a hit the cache answers and the flow ends. 4. On a miss the database answers and the cache stores the result.`

## Subjects that work

For cover, thumbnail and social art draw the things the post is about: devices, blocks, pipes, funnels, roads, doors, tools, rooms, food, places. No people, faces, hands or emoji. No words, letters or numbers, and nothing that invites them (signs, labels, books, keyboards, clocks, ruler markings, screens that show anything): image models add pseudo-text or faces there and QA rejects them. A blank screen or a sheet with thick solid bars is fine.

## Revising an image

Ask in chat ("cover of article X: warmer light, door open"). The agent edits the plan entry and makes several candidates; nothing published changes until one is picked ([pipeline.md](pipeline.md#image-candidates)).

## Prompt rules

### Nano Banana (Antigravity `generate_image`)

- Natural sentences: subject, composition, camera, setting, style, lighting, palette.
- State the aspect ratio with the `aspect_ratio` argument, not only in prose.
- Text: quote it exactly (`the title "Length Is Not Characters" in heavy sans, top left`), say where it goes, and say "no other text".
- Text-free images: say "no text, no letters, no logos".
- Reference images (`image_paths`, up to 3): the series style sample, or the approved light variant when rendering the dark one. Say what to keep ("same composition and objects; change only the lighting to night").
- Figures: name the exact background hex from `_site/theme.json`.

### ComfyUI (Krea2 turbo, local)

- 3 to 5 prose sentences per scene.
- Colours as words ("pale warm grey"), never hex codes.
- No tag lists, weights, quality keywords or negative prompts. Only the prompt is sent.
- When text-free, say "no people and no text".
- No text on images: use the overlay template for social images.

## Review before linking

| Check | |
| :--- | :--- |
| Guess the topic: cover and thumbnail at 400 px, title hidden, say what the post is about | If not, change the scene. `vision.about` in `.gen/images/qa.json` is a hint only: the model also sees the intended scene |
| Right size and file name | `cli.mjs check <post>` |
| Figure backdrop equals the page colour; no seams | Look at it on both themes |
| Light and dark share composition | |
| No stray text, people (unless planned) or artifacts | |
| Every word on social images spelled correctly | |
| Mobile variant readable at 390 px wide | |
| Alt, caption and description present and accurate | |
