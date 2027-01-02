# Workflow: `article-cover` — AI cover image and thumbnail (local, opt-in)

Generates a photographic-concept cover (1200×628) and thumbnail (800×450), single or light/dark pairs, with an image model. This is separate from the site's token-rendered thumbnails ([article-media.md](article-media.md)); `article-assets.ts`, `ArticleLayout.astro`, `ArticleCard.astro`, and `validate.mjs` recognize and serve these `ai-*` files. Read first: [../voice-and-quality.md](../voice-and-quality.md).

## Preconditions

- Article `phase` is `review` or `published` (drafts need `--allow-draft`; keep the output local until publish).
- Write `social/cover-prompts.json` directly in Antigravity (no local Ollama required). `npm run cover:prompts` stays available only as an optional local fallback when Ollama is running (`LOCAL_COVER_MODEL`, default `skyfall-story`; `OLLAMA_HOST` / `OLLAMA_BASE_URL`, default `http://127.0.0.1:11434`).
- All blog cover and thumbnail prompts now flow through the unified `image-gen` pre-processor (`--pipeline blog`) with **Vision QA (3 retries default)** and optional **`--count N`** to generate multiple candidates to pick from.
- Technical blogs auto-classify to **`modest`** (futuristic / software / semi-realistic anime abstract, zero humans); lifestyle/personal blogs auto-classify to **`casual`** or **`glamour`** (warm editorial imagination). Override anytime with `--rating modest|casual|glamour`.
- `ai-image` is resolved from `AI_IMAGE_BIN`, else `PATH`, else `~/installations/ai-cmd/ai-image`. Never modify it.

## Steps

1. Write `social/cover-prompts.json` directly in Antigravity with entries `cover` and `thumbnail` (`prompt`, `size`, `seed: null`) sharing one style line (or optionally run `npm run cover:prompts -- <slug>` locally if using Ollama). Keep existing files unless asked to regenerate.
2. Edit `social/cover-prompts.json` by hand if the metaphor is off. Every prompt must say there is no text, no letters, no logos.
3. `npm run cover:render -- <slug> [--only cover|thumbnail] [--count N] [--retries N] [--rating modest|casual|glamour] [--seed N] [--new-seed] [--no-qa]` — renders through the unified `ai-image --pipeline blog` flow (pre-processor + Vision QA + optional multi-candidate generation), writes the images, and stores the winning seed back. When `--count N` > 1, all candidates stay in `~/ai-gen/chats/blog-<slug>/thumbs/`; lock your pick with `--seed <SEED>`.
4. Open the images and judge them. The thumbnail must read at small size: one bold subject, simple background.

## Files

| File | Notes |
| :--- | :--- |
| `social/cover-prompts.json` | Author-editable prompts, sizes, seeds (never served under `dist/`) |
| `social/ai-cover.png` (or `ai-cover-{light,dark}.png`) | 1200×628 (`.png`, `.webp`, or `.jpg`), used for OG / LinkedIn preview |
| `social/ai-thumbnail.png` (or `ai-thumbnail-{light,dark}.png`) | 800×450 (`.png`, `.webp`, or `.jpg`), used on home and series cards |

The `ai-` names avoid every file that `render-visuals.mjs` and `render-standard-thumbnails.mjs` generate. When `features.thumbnails` is `true`, `validate.mjs` accepts either the token-rendered trio or an `ai-thumbnail*` image/pair.

## Model choice for tech blogs (Krea vs editorial/illustration)

- **Photorealistic checkpoints (like Krea)** work well for cinematic/lifestyle covers, but tend to produce noisy or overly literal scenes for abstract software topics — and must **never** be used to render box-and-arrow diagrams with technical text (labels get misspelled and topology drifts).
- For **tech covers & thumbnails**, prompt for minimalist studio 3D / matte architectural geometry / flat editorial vector metaphors with zero text, zero letters, and zero logos (or use an illustration-capable model such as Nano Banana in Antigravity or a general local model).
- **Cloud / Antigravity draft covers:** when the writing environment supports image generation, generate an initial draft cover/thumbnail right in the PR so the Cloudflare preview shows it. Keep it if it fits, or re-run `npm run cover:render -- <slug> --count 4` locally to pick a better seed later.
