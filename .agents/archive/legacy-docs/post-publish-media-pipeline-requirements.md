# Post-publish media pipelines — requirements

Status: requirements only. Nothing here is implemented by this document. The owner will set the pipelines up after the local LLM setup is fixed.

## 1. Goal and scope

Authoring (Junie or OpenCode on a local model) produces text only: the article, the cover and thumbnail prompts, and the monologue script. After the article is marked published, three local pipelines turn those text artifacts into binaries:

| Pipeline | Reads | Produces |
| :--- | :--- | :--- |
| Images | stored cover and thumbnail prompts | final cover and thumbnail |
| Audio | monologue script | narration MP3 and chapters |
| PDF | the published article | branded PDF |

### Non-goals

- No implementation in this change: no script, `package.json`, `sp.config.ts`, feature-flag or article edits.
- No CI execution. Media pipelines never run in CI (`AGENTS.md`).
- No cloud services. Generation is local only.
- No change to the existing token-rendered thumbnails or the LinkedIn card.

## 2. Lifecycle and gating

| ID | Requirement | Acceptance check |
| :--- | :--- | :--- |
| GATE-1 | Any `phase` before `published` produces text artifacts only: article, `social/cover-prompts.json`, monologue script. | A run of any pipeline on an unpublished article writes no binary. |
| GATE-2 | "Marked published" means `article.json` has `phase: "published"`. The schema then also requires `publishedAt` (ISO date). `status` is derived from `phase` (`deriveStatus`). | Pipelines read `phase` from `article.json`; no other marker is used. |
| GATE-3 | Every pipeline refuses an unpublished article with: `<slug>: phase is "<phase>" (<pipeline> is post-publish only)` and exit code 1. | Run against a `review` article; message and exit code match. |
| GATE-4 | One override flag, `--allow-draft`, for local experiments. Outputs are written but must not be committed. | With the flag, the run prints a warning that outputs are not committable. `validate.mjs` already warns on post-publish files in unpublished articles. |
| GATE-5 | Feature flags stay as they are: `features.audio`, `features.pdf`, `features.thumbnails` default to `false`; the owner opts in per article after publish. `validate.mjs` errors if a flag is true while unpublished. | Unchanged validator behaviour. |
| GATE-6 | Prompts and the monologue script may be authored before publish. | See gap G3: the validator currently warns on `audio/script.json` in drafts. |

## 3. Images pipeline

| ID | Requirement | Acceptance check |
| :--- | :--- | :--- |
| IMG-1 | Input: `src/articles/<slug>/social/cover-prompts.json` (`cover` 1200x628, `thumbnail` 800x450; each with `prompt`, `size`, `seed`, `file`). Prompts are written during authoring. | Prompt generation succeeds for any phase. |
| IMG-2 | Outputs: `social/ai-cover.png` (1200x628) and `social/ai-thumbnail.png` (800x450). Formats beyond PNG (WebP variants) are an open question. | Files exist with the stated pixel sizes. |
| IMG-3 | Render through `ai-image "<prompt>" --raw --no-lora --size WxH --seed N --chat blog-<slug> --out <file> --json`. | Command line matches `cover.mjs`. |
| IMG-4 | Determinism: the seed returned in the `--json` recipe is stored back into `cover-prompts.json`. Re-runs reuse it. `--new-seed` or `--seed N` requests a different picture. | Two runs with the same prompt and seed give the same image (not verified for the image backend). |
| IMG-5 | Idempotency: record `inputHash` (prompt, size, seed, `ai-image` identity) and `outputHash` in `generated.lock.json`. Unchanged input and a matching output file mean no render. `--force` re-renders. | Second run prints `up to date` and calls `ai-image` zero times. |
| IMG-6 | Failure: a missing `ai-image`, a non-zero exit, a missing output file or no seed in the recipe exits non-zero. A failed render leaves the previous image and lock entry untouched. | Simulate each failure. |
| IMG-7 | Prompts must say no text, letters or logos. A person checks each image by eye; the pipeline cannot verify this. | The render step rejects prompts lacking "no text". |
| IMG-8 | Text and image steps run sequentially, never in parallel (memory limit, section 8). | The orchestrator runs steps one at a time. |
| IMG-9 | Site use: extend the asset allow-list in `src/lib/integrations/article-assets.ts`, point the OG and thumbnail lookup at the `ai-*` files, and gate on a feature flag. The flag name is an open question. | A built page references the image and `dist/` contains it. |
| IMG-10 | Runtime dependencies: Ollama (prompt step), `ai-image` and ComfyUI (render step), Node 24 via mise. | Missing dependency produces a clear message. |

## 4. Audio pipeline

| ID | Requirement | Acceptance check |
| :--- | :--- | :--- |
| AUD-1 | Input: `audio/script.json` (`AudioScriptSchema`: title, voice, speed, lexicon, chapters with paragraphs `{ text, spoken? }`). This is the monologue script. | `validate.mjs` parses it. |
| AUD-2 | Outputs: `audio/episode.mp3` (64 kbps mono, 24 kHz) and `audio/chapters.json`. | Loudness -16 +/- 1 LUFS, per `article-media.md`. |
| AUD-3 | Script budget: at most 4,350 spoken words (20-30 min at 145 WPM, an `ASSUMPTION:` in the config). | `validate.mjs` warns above the cap. |
| AUD-4 | Idempotency via the lock (`pipeline: audio`). A second run makes zero synthesis calls. `--force` is the only way to re-render. | Run log shows `up to date ... skipping`. |
| AUD-5 | Determinism: Kokoro synthesis is not deterministic (`ai-guidelines/setup/local-audio.md`). The MP3 encode is byte-deterministic for the same WAV. `--force` replaces the committed MP3 with a different one, so the orchestrator never forces audio implicitly. | Documented in the orchestrator help. |
| AUD-6 | Failure: a missing script, a synthesis error or an FFmpeg error exits non-zero and leaves the existing MP3 and lock untouched. | Not verified for partial-failure rollback. |
| AUD-7 | Runtime dependencies: Apple Silicon, MLX, Kokoro (`mlx-community/Kokoro-82M-bf16`), FFmpeg; setup in `scripts/setup-audio.sh`. Voice is `am_michael` in `sp.config.ts`. | `setup/local-audio.md` steps pass. |
| AUD-8 | Site use: `features.audio: true`; allow-list serves `audio/episode.mp3` and `audio/chapters.json`. `audio/script.json` and `audio/.cache/` stay local-only. | `validate-dist.mjs` finds neither under `dist/`. |

## 5. PDF pipeline

| ID | Requirement | Acceptance check |
| :--- | :--- | :--- |
| PDF-1 | Input: the article folder, rendered through the local-only `/print-export/<slug>` route (registered only with `SP_PDF_RENDER=1` in `astro dev`). | The route is absent from `dist/`. |
| PDF-2 | Output: `exports/<slug>.pdf`, A4, header and footer, deterministic metadata (dates from `updatedAt`, no XMP, no trailer ID). | Two renders of the same input are byte-identical. |
| PDF-3 | Idempotency via the lock (`pipeline: pdf`); `--force` re-renders. | Second run skips. |
| PDF-4 | Failure: a busy port or a Chromium error exits non-zero and leaves the previous PDF untouched. | Busy-port run prints `port ... is busy`. |
| PDF-5 | Runtime dependencies: Playwright Chromium, `pdf-lib`, Astro dev server on port 4329. | Run succeeds on a clean checkout with browsers installed. |
| PDF-6 | Site use: `features.pdf: true`; the allow-list serves `exports/<slug>.pdf` as `/<slug>.pdf`. | The link appears on the article page. |

## 6. Orchestrating entry point

| ID | Requirement | Acceptance check |
| :--- | :--- | :--- |
| ORCH-1 | One command, for example `npm run media -- --slug <slug>` or `--all`. It runs the three pipelines in order images, audio, PDF, one at a time. | A run for one slug invokes each pipeline once. |
| ORCH-2 | `--all` selects published articles whose media is missing or stale (lock mismatch or missing output). | A fresh article is selected; an up-to-date one is not. |
| ORCH-3 | `--only images\|audio\|pdf` limits the run. | Only the named pipeline runs. |
| ORCH-4 | `--dry-run` lists what would render and why, and changes nothing. | No file or lock changes; output lists slug, pipeline, reason. |
| ORCH-5 | GATE-3 and GATE-4 apply to every step. One failing step does not skip the others for that slug. The exit code is non-zero if any step failed. | Summary table at the end. |
| ORCH-6 | Wrapper workflow `ai-guidelines/workflows/article-media-publish.md` (name open) plus `.junie/skills/<name>/SKILL.md`, listed in `ai-guidelines/README.md`. Junie or OpenCode invokes it after the owner publishes. Not created now. | `npm run validate:junie` passes once added. |
| ORCH-7 | In a non-interactive shell, commands run as `mise exec -- npm run ...`. | Documented in the workflow. |

## 7. Current state vs. gap

| Area | Exists today | Gap |
| :--- | :--- | :--- |
| Prompts | `npm run cover:prompts` (`scripts/cover.mjs`) writes `social/cover-prompts.json` via Ollama; keeps existing files without `--force`. | G1: allows only `review` or `published` unless `--allow-draft`; requirement wants prompts during authoring. |
| Image render | `npm run cover:render`; stores seed back; `--only`, `--seed`, `--new-seed`. | G2: no phase check, so it renders unpublished articles. No lock entry and no skip: it re-renders every run. `GeneratedLockSchema.pipeline` enum has no cover value. |
| Image on site | `social/ai-cover.png`, `ai-thumbnail.png` written. | G4: not in the `article-assets.ts` allow-list; no page, OG tag or flag uses them (confirmed by search in `src/` and `scripts/validate*.mjs`). |
| Monologue script | `audio/script.json`; read by `render-audio.mjs`. | G3: `validate.mjs` warns when it exists while unpublished. No tool generates it from the article. |
| Audio | `npm run audio`; lock skip; `--force`; refuses unpublished unless `--allow-draft`. | Without `--slug` it selects only published articles with `features.audio`. |
| PDF | `npm run pdf`; lock skip; `--force`. | G5: no phase check. With `--slug` it renders whatever `features.pdf` says. |
| Visuals | `npm run visuals`, `render-standard-thumbnails.mjs` (token-rendered thumbnails). | `render-visuals.mjs` has no phase check; selects every article with `data/evolution.json`. Thumbnail script does check phase and flag. |
| Orchestrator | None. | ORCH-1 to ORCH-7 missing. Override flag differs per script (`--allow-draft`, `--force-thumbnails`, none). |
| Validators | `validate.mjs` publish-first checks on flags and post-publish files. | Does not know `cover-prompts.json` or `ai-*` images. |

Most important gaps: G1 prompts blocked in early phases, G2 cover render ungated and unlocked, G3 monologue warning in drafts, G4 AI images not served, G5 PDF and visuals ungated.

## 8. Local toolchain

- Text models: Ollama at `http://127.0.0.1:11434`, OpenAI-compatible API under `/v1`. Model `qwen4-deep` for code and review, `qwen-daily` for light work. Junie CLI: `junie --model custom:qwen4-deep`.
- Images: the `ai-image` command (`~/installations/ai-cmd/ai-image`, resolved from env `AI_IMAGE_BIN`, else `PATH`) drives ComfyUI at `http://127.0.0.1:8188`:
  `ai-image "<prompt>" --raw --no-lora --size WxH --seed N --chat <series> --out <file> --json`.
  `--json` prints the recipe including the seed.
- Archive outside the repo: `~/ai-gen/chats/<series>/full/*.png`, `thumbs/*.webp`, `meta/*.json` (prompt, seed, size, timings); flat view in `~/ai-gen/gallery/`.
- Timing: a 1200x628 cover takes about 75 s; an 800x450 thumbnail about 25-35 s.
- The image model cannot render reliable text. Prompts ask for no text, letters or logos; a person checks covers by eye.
- `ai-ctl code` switches to the code model and stops the image backend; `ai-image` starts the backend again on demand. The 21 GB code model and the 19 GB image model together make the machine swap, so text and image steps run one after the other.
- Node 24 comes from mise (`mise.toml`). Non-interactive: `mise exec -- npm run ...`.

## 9. Open questions for the owner

1. Does the AI cover replace the token-rendered thumbnail or sit beside it?
2. Are generated binaries committed to git, or stored elsewhere (for example under `~/ai-gen` only)? Today `article-media.md` says commit only when the owner asks.
3. Which TTS voice? `sp.config.ts` has `am_michael`; keep it?
4. Which feature flag gates the AI images, and do they also need WebP variants?
5. Who writes the monologue script during authoring, and may it live at `audio/script.json` (needs the G3 validator change) or at a new draft path?
