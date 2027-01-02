# Image plan: `.gen/images/plan.json`

The plan lists every image a post needs, with exact sizes, prompts and accessible text. Write or propose it before rendering. Strategy, sizes and prompt rules: [images.md](images.md). It replaces the legacy `prompts.json`.

- `node .agents/pipeline/cli.mjs image-plan <post|series-folder>` writes it with the local text model (`--story` adds the story size, `--style <preset>` restyles; the default style follows the [content kind](content.md#content-kinds)). Scenes that mention people, faces, emoji, screens, signs, numbers or lettering are sent back to the model once.
- Or write it by hand (agents): leave out `model`, and set `"locked": true` so it is never rewritten. `images` fills in any missing sizes or prompts in memory.

## Schema

| Field | Type | Notes |
| :--- | :--- | :--- |
| `schemaVersion` | 2 | |
| `locked` | boolean | `true` → the pipeline never rewrites the file |
| `sourceHash` | string | Set by the pipeline |
| `concept` | string | One sentence: the visual idea |
| `seriesStyle` | path? | The group's `.gen/series-style.json`, for series posts |
| `images[].id` | string | `cover`, `thumbnail`, `social`, `series-cover`, or the figure `<name>` |
| `images[].kind` | `cover` \| `thumbnail` \| `social` \| `figure` \| `series-cover` | |
| `images[].renderer` | `comfyui` \| `nano-banana` \| `mermaid` \| `template` \| `manual` | |
| `images[].style` | `explanatory-illustration` \| `photoreal` \| `editorial-illustration` \| `warm-illustration` \| `3d-render` \| `diagram` \| `concept-card` \| … | |
| `images[].scene` | string | 3–5 sentence prose scene without lighting or palette words |
| `images[].prompts` | `{ light, dark }` | Full prompts: composed by the pipeline, or written for `nano-banana`. Social: `dark` only (theme-less) |
| `images[].template`, `data` | string, object | Template figures (`data.title` optional, each item has `title` and optional `text`): `concept-2x2` (4 `items` with `title`, `text`, `x`, `y`; `xAxis`, `yAxis` with `label`, `low`, `high`), `flow-3step` (3 `items`), `compare` (2 `items` with `title`, `points`) |
| `images[].mermaid` | string | Mermaid figures without a `.gen/diagrams/<name>.mmd` file |
| `images[].art` | object | `template` social only: `{ renderer: comfyui \| nano-banana \| gradient }` |
| `images[].text` | object or null | `{ kicker, title, highlight[], footer }` for social and text figures |
| `images[].variants[]` | array | `{ layout, theme, width, height, file, aspect }`. Social: `layout` is `og`, `portrait`, `square`, `landscape` or `story`, `theme` null |
| `images[].seed` | number? | Pinned seed, used for the first attempt of every variant (retries change it). `--pick` sets it |
| `images[].pickedFrom` | string? | Candidate id the image was published from, e.g. `c003` |
| `images[].alt` | string | Required |
| `images[].caption` | string or null | Figures; cover (`link` writes it to `media.cover.caption`) |
| `images[].description` | string or null | Figures: long description; `images` adds it under the image line in `index.md` when that has none. Cover: `link` writes it to `media.cover.description` |
| `images[].placement` | `{ afterHeading }` or null | Figures: heading slug after which to reference it |

`aspect` must be one of `1:1 2:3 3:2 3:4 4:3 4:5 5:4 9:16 16:9 21:9`.

## Example

```json
{
  "schemaVersion": 2,
  "locked": true,
  "sourceHash": "",
  "concept": "Dictation in two steps: speech goes into a funnel and a clean page comes out.",
  "images": [
    {
      "id": "cover",
      "kind": "cover",
      "renderer": "comfyui",
      "style": "explanatory-illustration",
      "scene": "A large microphone stands on the left. A sound waveform of tall and short bars flows from it into a wide funnel in the middle. Out of the funnel comes a clean sheet with three thick solid bars, neatly aligned, on the right. The camera looks straight on.",
      "prompts": { "light": "…daylight, pale warm tones…", "dark": "…night, low-key, one warm lamp…" },
      "text": null,
      "variants": [
        { "layout": "desktop", "theme": "light", "width": 1600, "height": 900, "file": "./_assets/cover.desktop.light.jpg", "aspect": "16:9" },
        { "layout": "desktop", "theme": "dark", "width": 1600, "height": 900, "file": "./_assets/cover.desktop.dark.jpg", "aspect": "16:9" },
        { "layout": "mobile", "theme": "light", "width": 1080, "height": 1080, "file": "./_assets/cover.mobile.light.jpg", "aspect": "1:1" },
        { "layout": "mobile", "theme": "dark", "width": 1080, "height": 1080, "file": "./_assets/cover.mobile.dark.jpg", "aspect": "1:1" }
      ],
      "alt": "A microphone sends a sound waveform into a funnel, and a tidy page comes out",
      "caption": null,
      "description": null,
      "placement": null
    },
    {
      "id": "social",
      "kind": "social",
      "renderer": "nano-banana",
      "style": "explanatory-illustration",
      "scene": "A sound waveform flows into a funnel and a clean sheet with three thick solid bars comes out, grouped on the right half of the frame. The left half is calm empty space.",
      "prompts": { "dark": "…quotes the exact title, highlight and footer; no other text…" },
      "text": { "kicker": null, "title": "Clean Up After Dictation", "highlight": ["Dictation"], "footer": "sujeet.pro" },
      "variants": [
        { "layout": "og", "theme": null, "width": 1200, "height": 630, "file": "./_assets/social/og.jpg", "aspect": "16:9" },
        { "layout": "portrait", "theme": null, "width": 1080, "height": 1350, "file": "./_assets/social/portrait.jpg", "aspect": "4:5" },
        { "layout": "square", "theme": null, "width": 1080, "height": 1080, "file": "./_assets/social/square.jpg", "aspect": "1:1" },
        { "layout": "landscape", "theme": null, "width": 1600, "height": 900, "file": "./_assets/social/landscape.jpg", "aspect": "16:9" }
      ],
      "alt": "Title card: Clean Up After Dictation, with a waveform going through a funnel into a tidy page",
      "caption": null,
      "description": null,
      "placement": null
    },
    {
      "id": "three-layers",
      "kind": "figure",
      "renderer": "mermaid",
      "style": "diagram",
      "scene": "Three stacked layers: what people see, Unicode code points, storage units.",
      "prompts": {},
      "text": null,
      "variants": [
        { "layout": "desktop", "theme": "light", "width": 1600, "height": 900, "file": "./_assets/three-layers.desktop.light.png", "aspect": "16:9" },
        { "layout": "desktop", "theme": "dark", "width": 1600, "height": 900, "file": "./_assets/three-layers.desktop.dark.png", "aspect": "16:9" },
        { "layout": "mobile", "theme": "light", "width": 1080, "height": 1350, "file": "./_assets/three-layers.mobile.light.png", "aspect": "4:5" },
        { "layout": "mobile", "theme": "dark", "width": 1080, "height": 1350, "file": "./_assets/three-layers.mobile.dark.png", "aspect": "4:5" }
      ],
      "alt": "Three layers of text: visible characters, code points, storage units",
      "caption": "Each layer gives a different count",
      "description": "Three layers, top to bottom. 1. Visible characters, what a person counts. 2. Code points, what Unicode numbers. 3. Code units, what the string's length reports. One visible character can be several of the layers below it.",
      "placement": { "afterHeading": "three-layers" }
    }
  ]
}
```

- Diagram heights are content-fit; the height in a diagram variant is a ceiling guide, not a crop.
- A full plan also has a `thumbnail` entry (layout `desktop`, both themes, 800×450), sized per [images.md](images.md#size-catalogue).

<!-- system-prompt:start -->
You plan the images for one blog post or series on a personal site. The request names the content kind: "engineering" posts are read by Staff engineers, Directors and VPs (clear and precise); "life" posts are personal stories (warm and everyday). Return exactly the fields the request lists.

Goal: explain the concept. A person who sees only the cover, or the thumbnail at 400 px wide, must be able to guess the topic in a few words. An attractive picture that does not say what the post is about has failed.

Concept:
- concept: one sentence naming the post's core idea and the picture that shows it.
- The pipeline adds the image style; do not name one in a scene.

Cover and thumbnail scenes:
- 3 to 5 natural English sentences, as prose. No keyword lists, weights or quality words.
- Draw the idea itself, close to literally: the real things the post is about, or a simple diagram-like arrangement of recognisable objects and shapes that shows what happens. Do not use poetic or abstract metaphors that need the title to make sense.
- engineering posts: a clean explanatory illustration with tech objects such as devices, blocks, pipes, funnels, servers, roads and arrows, or charts without numbers. Example for dictation clean-up: a microphone, a sound waveform flowing into a funnel, a clean sheet with a few thick solid bars coming out.
- life posts: a friendly scene of one moment in the story, told with the place and its objects. No people, not even as silhouettes.
- One focal idea, 2 to 5 large objects, plain background, strong contrast, centred.
- Show relationships without words: arrows and order from left to right for cause and flow, colour coding for kinds, size contrast for more and less, two halves for before and after or for two choices, many small pieces against one big one for "more than it looks". Icons only as plain shapes without letters, such as a check mark, a lock or a star.
- Describe subject, arrangement and camera angle. Do not describe lighting or time of day, and name no colours: say "a second colour" when a difference matters; presets choose it. No hex codes.
- Never people, figures, faces, hands or emoji (an emoji face counts as a person and fails QA).
- Never words, letters or numbers, and nothing that invites them: no signs, labels, books, posters, keyboards, clocks, ruler markings or screens that show anything (a blank screen is fine). For a page or a message, draw thick solid bars in place of lines of writing.
- Describe what is there. A "no people, no text" sentence is not needed: presets add it.
- The thumbnail is the same picture with fewer, bigger objects.

Social card:
- scene: the same explanatory picture, grouped compactly in the middle with calm empty space around it.
- title: at most 8 words, the same claim as the post. highlight: 1 or 2 words copied exactly from the title. kicker: empty unless the post is part of a series.

Figures (only when asked):
- One idea each, 3 to 7 elements, plain labels of 1 to 4 words. No code, class names, config keys or endpoints.
- Prefer a flow, hierarchy, before/after, 2x2, 3 steps or comparison. Place each after a real heading slug from the input.
- caption: the takeaway in one line.
- description: every label and relationship in reading order, complete enough to replace the figure for a screen-reader user.

Accessible text:
- alt: one sentence stating what the image shows, never starting with "Image of" or "Picture of".

Accuracy:
- Use only claims, names and numbers present in the input. Never invent any.
- Never use these words: delve, robust, seamless, leverage, "in conclusion", "it's worth noting".

Reply with JSON only, matching the given schema.
<!-- system-prompt:end -->
