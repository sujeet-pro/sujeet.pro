# Plan: responsive themed images, accessibility, image strategy, voice, Antigravity workflow

Status: approved by owner 2027-01-02. Implemented by parallel agents. This file is the **contract**: if code and this file disagree, fix the code or update this file deliberately.

## 0. Review of the current state (what exists, what is wrong)

| Area | State | Problems to fix |
| :--- | :--- | :--- |
| Site (`_site/`) | Astro 7, posts from `<section>/<1–3 folders>/index.md`, media only when linked, drafts noindex, 32 e2e tests pass | Inline images are plain `<img>` pairs (`x.light.png` + auto `.dark`), not optimized, no mobile variants, no caption/description. No series. `noteSource` is shown only as a small link. No systematic accessibility audit (no axe, no keyboard-walk tests) |
| Pipeline (`.agents/pipeline/`) | prep → diagrams → llms → image-prompts → monologue → images (ComfyUI + vision QA + retries) → audio (mlx-audio clone) → pdf → link; idempotent via `.gen/lock.json` | Only cover/thumbnail; studio-only art style; vision QA (cydonia) passed images with visible backdrop edges; no social images, no figures other than Mermaid, no mobile variants, no Nano Banana route. Audio lands at −17.5 LUFS (target −16), no transcript QA, no ElevenLabs export, no pronunciation dictionary |
| Skills/guidelines | 6 thin wrappers + `.agents/guidelines/*` | Not tuned for Antigravity (descriptions not third-person with negative triggers, no decision trees, no `references/`, no rules with triggers). No research/write/review/PR workflow. No image-size catalogue in the skills |
| Content | `engineering/the-default-heuristic` (published) | Uses legacy `x.light.png` naming; frontmatter `noteSource` |

## 1. Image file contract (post and group `_assets/`)

### 1.1 Inline figures

- Files: `_assets/<name>.<layout>.<theme>.<ext>`, `layout ∈ {desktop, mobile}`, `theme ∈ {dark, light}`, `ext ∈ {png, jpg, webp}`. `<name>` is lowercase kebab-case.
- **Markdown references the desktop dark variant**, always:

  ```markdown
  ![Short alt text that states what the image shows](./_assets/request-flow.desktop.dark.png "Caption shown under the figure")
  ```

- Required: `desktop.dark`. Expected: all four. Fallbacks when a variant is missing: `mobile → desktop` (same theme), then `light → dark`. `check` warns for a missing light or mobile variant on figures and errors on a missing `desktop.dark`.
- **Caption** = the Markdown image title (optional but recommended). **Alt** = the Markdown alt (required, non-empty, no "image of").
- **Long description** = sidecar `_assets/<name>.md` (plain Markdown, no frontmatter). Optional for photos and art, **required for diagrams and text-bearing figures** (`check` errors if missing). It must convey everything the figure conveys, for screen-reader users.
- Figures are opaque and **blend**: their backdrop is the exact page colour from `_site/theme.json` (light `#FAFAFA`, dark `#1E1E1E`), foreground/text colours from the same file.
- Sizes (pixels, exact for raster art; width exact and height content-fit for diagrams):

  | Variant | Width | Height | Displayed at |
  | :--- | :--- | :--- | :--- |
  | desktop | 1600 | content-fit, ≤ 1200 (art: 1600×900) | ≤ 800 CSS px, 2× |
  | mobile | 1080 | content-fit, ≤ 1920 (art: 1080×1350) | ≤ 540 CSS px, 2× |

- Legacy `<name>.light.<ext>` / `<name>.dark.<ext>` naming is removed. `check` errors on it. Migrate `engineering/the-default-heuristic`.

### 1.2 Post images

| Kind | Files | Size (px) | Themes | Text on image | Use |
| :--- | :--- | :--- | :--- | :--- | :--- |
| cover | `cover.desktop.{light,dark}.jpg`, `cover.mobile.{light,dark}.jpg` | 1600×900, 1080×1080 | light + dark | no | Post hero (framed: rounded corners, no edge-matching) |
| thumbnail | `thumbnail.{light,dark}.jpg` | 800×450 | light + dark | no | Lists and cards |
| social | `social/og.jpg` | 1200×630 | none | yes | `og:image`, `twitter:image`, LinkedIn link preview, SEO |
| social | `social/portrait.jpg` | 1080×1350 | none | yes | LinkedIn and Instagram feed posts |
| social | `social/square.jpg` | 1080×1080 | none | yes | Instagram / LinkedIn square |
| social | `social/landscape.jpg` | 1600×900 | none | yes | X posts, YouTube-style previews |
| social | `social/story.jpg` (optional) | 1080×1920 | none | yes | Instagram / LinkedIn stories |

Platform sizes must be verified against official docs (task C2) and the sources recorded in `.agents/pipeline/presets/image.json` (`targets.*.sources`). If a source disagrees, the source wins and this table is updated.

### 1.3 Series (group) images

A group folder becomes a **series** when its `README.md` has frontmatter `series: true` (see 2.2). Series images live in `<group>/_assets/`:

| Files | Size | Notes |
| :--- | :--- | :--- |
| `series-cover.desktop.{light,dark}.jpg`, `series-cover.mobile.{light,dark}.jpg` | 1600×900, 1080×1080 | Series page hero |
| `social/og.jpg`, `social/portrait.jpg`, `social/square.jpg`, `social/landscape.jpg` | as 1.2 | Series sharing |

A series has a **style bible** (`<group>/.gen/series-style.json`): recurring setting, motif or mascot, palette, typography for text, title treatment (e.g. kicker pill "PART 03", two-tone highlighted keywords, series line). Every post cover/social image in the series reuses it, like the reference <https://harshakatkam.dev/series/agent-series> (cozy night desk, recurring robot, holographic labelled diagrams, bold top-left title with highlighted words and a series line).

## 2. Frontmatter contract

### 2.1 Post `index.md` (strict schema in `_site/src/content.config.ts`)

```yaml
title: string                      # required
description: string                # required
subtitle: string?
status: draft | published          # default draft
date: YYYY-MM-DD                   # required when published
updated: YYYY-MM-DD?
tags: string[]
tldr: string?
keyTakeaways: string[]?            # ≤ 6
notes:                             # replaces noteSource. Metadata only (llms.txt, pipeline, checks)
  - url: https://notes.sujeet.pro/…  # 1..n entries
    title: string                    # title of the notes page
series:                            # optional, normally omitted (derived from the folder); explicit order override only
  order: number?
media:                             # written by `cli.mjs link`; every path starts with ./_assets/
  cover:
    desktop: { light: path, dark: path }
    mobile:  { light: path, dark: path }?
    alt: string
  thumbnail: { light: path, dark: path, alt: string }
  social:
    og: path                       # required inside social
    portrait: path?
    square: path?
    landscape: path?
    story: path?
    alt: string
  audio: { src: path, chapters: path, durationSec: number }
  pdf: path
  llms: path
```

- SEO image precedence: `media.social.og` → series `social/og.jpg` → `media.cover.desktop.light` → site default.
- `noteSource` is removed (migrate).

### 2.2 Group `README.md` (optional frontmatter; GitHub shows it as a table)

```yaml
title: string?          # else the first `# heading`
description: string?    # else the first paragraph
series: boolean?        # true → series page + series navigation on posts
order: string[]?        # post folder names in reading order; else by date, then title
kicker: string?         # label pattern for social images, e.g. "PART {n}"
media:                  # written by `cli.mjs link` for the group; paths start with ./_assets/
  cover: { desktop: { light, dark }, mobile: { light, dark }?, alt }
  social: { og, portrait?, square?, landscape?, story?, alt }
```

Series UI: the group page becomes the series page (cover, description, ordered list "Part n"); each post in a series shows "Part n of m · <series title>" in its header and previous/next links at the end (plain links, no React, `sp-` classes, keyboard reachable).

## 3. Site rendering contract (`_site/`)

- **Figures:** a rehype/remark step turns each Markdown image into

  ```html
  <figure class="sp-figure" id="fig-<name>">
    <picture data-sp-themed>
      <source type="image/avif|webp" media="(max-width: 640px)" data-sp-theme="dark"  srcset="…mobile.dark… 540w, … 1080w" sizes="100vw">
      <source … media="(max-width: 640px)" data-sp-theme="light" …>
      <source … data-sp-theme="dark"  srcset="…desktop.dark… 800w, … 1600w" sizes="(max-width: 860px) 100vw, 800px">
      <source … data-sp-theme="light" …>
      <img src="…desktop.dark (optimized)…" width="1600" height="…" alt="…" loading="lazy" decoding="async" aria-describedby="fig-<name>-desc-text">
    </picture>
    <figcaption>Caption</figcaption>
    <details class="sp-figure-desc" id="fig-<name>-desc"><summary>Image description</summary>…</details>
    <div id="fig-<name>-desc-text" hidden>…plain-text description…</div>
  </figure>
  ```

  - One `<img>`, one alt, one download for the active theme and width. Theme switching: the pre-paint/theme script rewrites each source's `media` so only sources for the active scheme can match (`(max-width: 640px)` + scheme → kept; other scheme → `not all`). Without JS, sources carry `prefers-color-scheme` media so the OS scheme still works.
  - Build-time optimization: generate AVIF + WebP at the listed widths with sharp (cache under `_site/node_modules/.cache/` or Astro's cache), emit into `dist/<post>/_assets/_opt/…`. Originals stay available at `/<post>/_assets/…` (GitHub-relative links keep working).
  - Intrinsic `width`/`height` on `<img>` for zero CLS. `aria-describedby` only when a description exists, pointing at a `hidden` plain-text copy (a closed `<details>` computes to just its summary in Chrome; verified in task D). `aria-labelledby` points at the figcaption when there is one.
- **Cover/thumbnail/series cover** use the same `<picture>` component (framed; `alt` from frontmatter; cover `fetchpriority="high"`, not lazy).
- **Custom alert titles:** GFM alerts render as `<aside class="sp-alert sp-alert-<type>" role="note" aria-labelledby=…>`. A first paragraph that is only one bold phrase, followed by a body, replaces the default title.
- **Sujeet's Notes panel:** authored in the post body as a `> [!NOTE]` alert with the custom title **Sujeet's Notes**, after the intro and before the first `##`: 2–4 sentences written for that post about what the linked notes add, each note linked by topic. The site adds no panel of its own. `notes` frontmatter is listed (title + URL) in the per-post `llms.txt` and `/llms.txt`.
- **Series:** group page as series page; series navigation on posts; series in breadcrumbs (already folder-based); series OG image.
- **OG/Twitter meta:** `og:image` + `og:image:width/height/alt`, `twitter:card=summary_large_image`, `twitter:image:alt`, per the precedence in 2.1.

## 4. Accessibility contract (target WCAG 2.2 AA)

- Landmarks: one `main`, labelled `nav`s, `header`/`footer`; skip link first; `lang="en"`; unique page titles.
- Headings: one `h1`, no skipped levels in generated UI; heading anchors are keyboard-reachable links with accessible names ("Link to section: …").
- Keyboard: every interactive element reachable and operable by keyboard in a logical order; visible focus (≥ 3:1 contrast, not obscured by the sticky header or audio bar: `scroll-padding-top/bottom`, WCAG 2.4.11); no traps; dialogs (palette, shortcuts) trap focus while open and restore it; single-key shortcuts can be turned off (2.1.4, exists); Escape closes overlays.
- Screen readers: figures as in §3; tables get `scope` on header cells and a caption when the Markdown table is preceded by a title; code blocks get `role="region"` + `aria-label="Code: <lang>"` + `tabindex="0"` when they scroll; alerts keep `role="note"` with a visible title; audio player has labelled buttons, `aria-valuetext` on the seek slider ("2 minutes 5 seconds of 8 minutes 38 seconds"), chapter list as a list of buttons, transcript as a region; live region for "Copied" and theme changes (polite).
- Motion: honour `prefers-reduced-motion` (disable view transitions and smooth scroll).
- Contrast: text ≥ 4.5:1, large text and UI ≥ 3:1 in both themes and high-contrast mode; verify tokens.
- Targets ≥ 24×24 CSS px (2.5.8).
- Links: external links announce "(opens external site)" only if they open new tabs (they should not); link text meaningful; "Read the research notes" etc.
- Tests: `@axe-core/playwright` scan of home, section, group/series, post (with figures, audio, Sujeet's Notes alert), drafts, about, 404 in light + dark, desktop + mobile, zero violations (serious/critical fail; moderate fail too unless justified in the test); a keyboard-walk test tabs through each page and asserts every focusable element has a visible focus indicator and an accessible name; palette/shortcuts/audio player operable with keyboard only.

## 5. Image strategy (what images a post needs)

| Kind | Style | Generator | Notes |
| :--- | :--- | :--- | :--- |
| cover / thumbnail | **Artistic or photoreal representation of the post's idea** (metaphor, scene, still life, editorial illustration). Not limited to studio renders | ComfyUI (local, Krea2 turbo) or Nano Banana (Antigravity) | No text. Light and dark variants share composition; light = daylight/airy palette, dark = night/low-key palette. Framed, not edge-matched |
| social | **Says what the post is at a glance** on LinkedIn/Instagram/X: bold title with 1–2 highlighted keywords, optional kicker (series part), series line or `sujeet.pro`, plus an illustration of the concept (labelled, simplified diagram elements in the art are welcome) | Nano Banana (art + text in one) **or** ComfyUI art + HTML/Playwright text overlay (exact typography) | Theme-less. Safe margins: keep text inside the central 80% (crop-safe for 1:1 and 4:5) |
| figure | **Simplified, high-level visuals a Staff/Principal/Director/VP grasps in 10 seconds.** 3–7 elements, plain-language labels, one idea per figure; no implementation detail (that belongs in the notes) | Mermaid (diagrams, exact page colours), HTML template (labelled concept cards, comparisons, 2×2s), ComfyUI/Nano Banana (art or photoreal when it represents the content; text only if it explains) | Desktop + mobile layouts (mobile: vertical flow, larger labels), light + dark, alt + caption + description |
| series cover / series social | Series style bible applied | same as cover/social | One per group |

A post gets an **image plan** before anything is rendered.

### 5.1 Image plan: `.gen/images/plan.json` (replaces `prompts.json`)

```jsonc
{
  "schemaVersion": 2,
  "locked": false,                 // true → pipeline never rewrites it
  "sourceHash": "…",
  "concept": "one sentence: the visual idea for this post",
  "seriesStyle": "../.gen/series-style.json",   // optional
  "images": [
    {
      "id": "cover",                // file stem; figures use their <name>
      "kind": "cover",              // cover | thumbnail | social | figure | series-cover
      "renderer": "comfyui",        // comfyui | nano-banana | mermaid | template | manual
      "style": "photoreal",         // photoreal | editorial-illustration | 3d-render | diagram | concept-card | …
      "scene": "3–5 sentence prose scene, no lighting/palette words",
      "prompts": { "light": "full prompt", "dark": "full prompt" },   // composed by the pipeline, or written for nano-banana
      "text": null,                 // social/text figures: { "kicker": "PART 03", "title": "…", "highlight": ["…"], "footer": "sujeet.pro" }
      "variants": [                 // ALWAYS explicit sizes
        { "layout": "desktop", "theme": "light", "width": 1600, "height": 900, "file": "./_assets/cover.desktop.light.jpg", "aspect": "16:9" },
        { "layout": "desktop", "theme": "dark",  "width": 1600, "height": 900, "file": "./_assets/cover.desktop.dark.jpg",  "aspect": "16:9" },
        { "layout": "mobile",  "theme": "light", "width": 1080, "height": 1080, "file": "./_assets/cover.mobile.light.jpg", "aspect": "1:1" },
        { "layout": "mobile",  "theme": "dark",  "width": 1080, "height": 1080, "file": "./_assets/cover.mobile.dark.jpg",  "aspect": "1:1" }
      ],
      "alt": "…",
      "caption": null,              // figures
      "description": null,          // figures: long description → written to _assets/<name>.md
      "placement": null             // figures: { "afterHeading": "<slug>" } — where the author should reference it
    }
  ]
}
```

- `aspect` is what Nano Banana is asked for (supported: 1:1, 2:3, 3:2, 3:4, 4:3, 4:5, 5:4, 9:16, 16:9, 21:9); the pipeline then finalizes to the exact `width × height`.
- **Nano Banana route (Antigravity):** the agent calls `generate_image` with `prompts.<theme>` (+ up to 3 reference images, e.g. the series style sample), aspect from the variant, and saves to `.gen/images/incoming/<id>.<layout>.<theme>.png` (social: `.gen/images/incoming/<id>.png`). `node .agents/pipeline/cli.mjs images <post> --import` crops/resizes to the exact size, runs deterministic QA, writes `_assets/`, records the lock. If Node is unavailable, commit the incoming files and the owner runs `--import` locally.
- **ComfyUI route (local):** unchanged API use (no LoRAs, prompt only), plus per-variant sizes, raw-render cache, vision QA, up to 3 attempts. Stronger deterministic QA: edge-uniformity check for backdrop seams (std-dev of luminance across the border band, per side) for styles that claim a plain backdrop.
- **Template route:** HTML templates in `.agents/pipeline/templates/images/` rendered by Playwright at exact sizes: social overlay (art + title/kicker/highlight/footer), concept cards (2×2, before/after, 3-step flow, comparison). Colours from `_site/theme.json`.
- **Mermaid route:** `.gen/diagrams/<name>.mmd` (desktop) and optional `<name>.mobile.mmd`; if absent, derive mobile by switching `LR`→`TB` and using larger font sizes. Exact page colours. Output 4 variants at the widths above.

## 6. Voice contract

- Script: `.gen/audio/script.md` (format unchanged). ElevenLabs-ready: Eleven v3 audio tags (verify the current tag guidance and character limits from ElevenLabs docs, task C2), no SSML, chapters ≤ 4,500 characters.
- Pronunciations: `.gen/audio/pronunciations.json` (`{ "Karpenter": "Carpenter", "kubectl": "cube control", … }`) → local TTS substitutes before synthesis; `voice-export` writes a PLS lexicon for ElevenLabs (`alias` entries).
- `voice-export` step (new): `.gen/audio/elevenlabs/` with `chapter-NN.txt` (tags kept), `request.json` per chapter (`model_id`, `voice_settings`, `pronunciation_dictionary_locators` placeholder), `pronunciations.pls`, `README.md` (how to paste/send).
- Local synthesis (mlx-audio 0.6.13, `mlx-community/Qwen3-TTS-12Hz-1.7B-Base-bf16`, reference clip + transcript): tags stripped; audio tags may map to pacing (e.g. `[thoughtful]` → +250 ms lead pause). Reference clip configurable; produce an A/B sample with `~/ai-gen/voice/sujeet-ref.wav` vs `~/ai-gen/voice/sujeet-ref-clean.wav` for the owner (`cli.mjs audio-sample`).
- QA: transcribe each synthesized chunk with mlx-audio STT (`mlx-community/whisper-large-v3-turbo-asr-fp16`, download if missing with owner consent: `hf download …`), compute word error rate against the chunk text (normalized), re-synthesize chunks above `WER_MAX` (default 0.15) with a new seed/temperature, max 3 attempts, log to `.gen/audio/qa.json`. Loudness: two-pass `loudnorm` to −16 LUFS ±0.5, true peak ≤ −1.5 dBTP; verify and record.

## 7. Post workflow (skills, Antigravity-first)

Antigravity reads `.agents/skills/<name>/SKILL.md` (description = trigger; third person; negative triggers; decision tree; `references/` for long material; `scripts/` as black boxes) and `.agents/rules/*.md` (frontmatter `trigger: always_on | model_decision | glob | manual`). Markdown workflows are deprecated: use skills. OpenCode reads the same `.agents/skills`.

| Skill | Purpose |
| :--- | :--- |
| `post` | Orchestrator and decision tree: new post from a topic or a notes page → research → write → review → images → voice → social → PR. Knows what can run in Antigravity web (text, prompts, Nano Banana images, PR) vs locally (ComfyUI, mlx-audio, pipeline renders) |
| `post-research` | Gather and verify sources into `.gen/research.md` (claims table with URLs and as-of dates); when a notes page exists, start from it |
| `post-write` | Medium-length post: 5–10 min read (≈ 1,100–2,200 words, `ASSUMPTION:` ~220 wpm), core ideas only, no implementation detail; audience Staff+/Director/VP; `notes` frontmatter + Sujeet's Notes alert when based on notes; 2–4 simplified figures planned |
| `post-review` | Adversarial self-review with a rubric (accuracy, clarity for the audience, length, structure, voice/banned words, figure simplicity, accessibility of figures); writes `.gen/review.md`; applies fixes; records generalizable lessons in `.agents/guidelines/lessons.md` |
| `post-images` | Writes `.gen/images/plan.json` for all kinds with exact sizes; prompt rules per kind/style; Nano Banana route (Antigravity) and ComfyUI route (local); figure simplification rules; alt/caption/description rules |
| `post-voice` | ElevenLabs-ready monologue script + pronunciations; local mlx-audio voice-clone setup, commands, QA; ElevenLabs export |
| `post-social` | LinkedIn/X/Instagram copy and which social image goes where |
| `post-pr` | Antigravity web: branch naming, commit (conventional), PR body checklist (what was generated, what must run locally, preview URL) |
| `series` | Create/manage a series: README frontmatter, order, style bible, series images |
| `post-media` | Run the local pipeline (`cli.mjs`) |
| `site-qa` | Site work and QA including the accessibility checks |

Rules: `.agents/rules/content.md` (`trigger: glob`, content `index.md`/`README.md`), `.agents/rules/site.md` (glob `_site/**`), `.agents/rules/pipeline.md` (glob `.agents/pipeline/**`). `validate-agents` checks skill frontmatter (`description` present, third person, contains a "Don't use" clause when siblings overlap), rule `trigger` values, links, and system-prompt blocks.

## 8. Work breakdown

| Task | Owner | Scope (files it may edit) | Depends on |
| :--- | :--- | :--- | :--- |
| A | agent | `_site/**`, `engineering/the-default-heuristic/index.md` + its `_assets/` renames (migration to §1/§2) | — |
| B | agent | `.agents/pipeline/**` except `lib/validate-agents.mjs`; tests in a temp repo copy (`SP_REPO_ROOT` override) | — |
| C | agent | `.agents/skills/**`, `.agents/guidelines/**`, `.agents/rules/**`, `.agents/agents/**`, `AGENTS.md`, `README.md`, `.agents/pipeline/lib/validate-agents.mjs`; research for platform sizes and ElevenLabs facts (report in `.agents/plans/research-2027-01-02.md`) | — |
| D | agent | `_site/**` accessibility audit + fixes + axe/keyboard tests | A |
| E | agent | two draft posts + self-review + lessons; may edit `.agents/guidelines/lessons.md` and skill wording it finds lacking | C |
| F | orchestrator | run pipeline on drafts (diagrams, figures, images, audio), build, e2e, final review | A–E |

Draft posts (task E), both `status: draft`, 5–10 min read, with `notes`:
1. `engineering/javascript-string-length/` — simplified version of <https://notes.sujeet.pro/computer-science/design-patterns/javascript-string-length/> (source `/Users/sujeet/workspace/notes/computer-science/design-patterns/javascript-string-length.md`): why `length` counts the wrong thing, the three layers in plain words, what breaks in products (truncation, limits, cursors, databases), the one safe pattern to ask teams for.
2. `engineering/local-dictation-workflow/` — simplified version of <https://notes.sujeet.pro/ai-and-tools/local-ai/private-local-dictation-mac/> (source `/Users/sujeet/workspace/notes/ai-and-tools/local-ai/private-local-dictation-mac.md`): the problem (cloud dictation, privacy, jargon), the workflow (speech model gets close, a local LLM post-processes), why post-processing is the point (company acronyms and jargon, phonetic near-misses, context-aware words such as "carpenter" vs "Karpenter", Hinglish), why the app (Handy) made the workflow practical, results and limits.
