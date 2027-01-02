# Content pipeline

After a post is written, `.agents/pipeline/` produces everything around it. The site only consumes what the pipeline links into frontmatter.

```text
node .agents/pipeline/cli.mjs status                 # what each post has / needs
node .agents/pipeline/cli.mjs run <post>             # all steps in order, skipping anything up to date
node .agents/pipeline/cli.mjs <step> <post> [--force] [--dry-run]
node .agents/pipeline/cli.mjs --help                 # authoritative list of commands and flags
```

`<post>` is a folder path, a repo id (`engineering/the-default-heuristic`) or a unique folder name. Run `cd .agents/pipeline && npm install` once.

## Steps

| Kind | Step | Reads | Writes |
| :--- | :--- | :--- | :--- |
| script | `prep` | `index.md` | `.gen/source.json` |
| AI text | `notes-panel` | post body + frontmatter `notes` + the notes (local clone, else URL) + [writing.md](writing.md#the-sujeets-notes-panel) | the **Sujeet's Notes** alert in `index.md` |
| script | `diagrams` | `.gen/diagrams/*.mmd`, `_site/theme.json` | `_assets/<name>.{desktop,mobile}.{light,dark}.png` |
| AI text | `llms` | source + `.gen/llms-notes.md` + [llms-file.md](llms-file.md) | `.gen/llms-notes.json` → `_assets/llms.md` |
| AI text | `image-plan` | source + [image-plan.md](image-plan.md) + `presets/image.json` | `.gen/images/plan.json` |
| AI text | `monologue` | source + [monologue-script.md](monologue-script.md) + `presets/tts.json` | `.gen/audio/script.md` |
| render | `images` | `plan.json` | ComfyUI, template, Mermaid or `--import` → exact size → QA → `_assets/`, missing **Image description** notes in `index.md` |
| render | `audio` | `script.md`, `pronunciations.json` | mlx-audio clone, best of N takes per sentence → levelling, pace, pauses → master → `_assets/audio/episode.mp3` + `chapters.json` |
| export | `voice-export` | `script.md`, `pronunciations.json` | `.gen/audio/elevenlabs/` |
| sample | `audio-sample` | `script.md` | `.gen/audio/samples/<engine>-<profile>.mp3` + `samples.json` (A/B) |
| render | `pdf` | `index.md`, light images, light cover | `_assets/<post>.pdf` |
| link | `link` | `_assets/` | frontmatter `media:` for posts and series groups |
| export | `crosspost` | published `index.md` | `.gen/social/{hashnode,devto,medium}.md`, `log.md` if missing ([crosspost.md](crosspost.md#exact-copies)); not part of `run`; `--allow-draft` for tests |
| check | `check` | post folders | naming, required variants, figure descriptions, transparency, page colours, linked files, notes panel, leftover candidates (`--fix` flattens; `--strict` fails a published post with candidates) |

- The post's section decides its [content kind](content.md#content-kinds). `image-plan` uses the kind's `imageStyle` unless `--style` is given or a plan entry already names one.
- Each step records its input hash in `.gen/lock.json` and is skipped when nothing changed. `--force` redoes it.
- `plan.json` and `script.md` accept hand edits. Set `locked: true` to stop regeneration; render steps do not care who wrote them.
- To change an art image by hand, edit its `scene` in `plan.json` and delete its `prompts` (social: `art.prompt`). `image-plan` recomposes the missing prompts from the presets without an AI call, even in a locked plan. A plan without a `model` field counts as authored: its variants and prompts are kept.
- `image-plan --style <name>` re-styles every art entry from `presets/image.json`; `--story` adds the 1080×1920 social story size.
- `SP_REPO_ROOT=<dir>` points the pipeline at another checkout (used to test on a copy).
- `run` does text work first (`prep`, then `notes-panel`), then unloads Ollama models before ComfyUI renders.
- All ComfyUI variants of one image (desktop, mobile, light, dark) are one set from one seed. If any variant fails QA, the whole set is re-rendered with a new seed, up to `IMAGE_MAX_ATTEMPTS`, and nothing is published unless all pass. `--themes` therefore does not apply to ComfyUI art.
- Only hard checks (text, people, theme, scene match, backdrop edge) and the vision score decide; other remarks are kept as `notes` in `.gen/images/qa.json`.
- Vision QA also answers what the image is about in up to 6 words (`vision.about` in `qa.json`, `about` in `candidate.json` and on the contact sheet). It is informational: compare it with the post's topic. The model also sees the intended scene, so it does not replace the [guess the topic](images.md#explain-it-in-one-picture) check.
- `plan.json` may pin `seed` per image: it is used for the first attempt; retries and `--reroll` use a new one.

## Notes panel

- `notes-panel <post>` writes 2 to 4 sentences from the post and every note in frontmatter `notes`, and inserts or replaces the alert after the intro. `--dry-run` prints the proposal and writes nothing (inside `run --dry-run` the model is not called).
- It is skipped when the post, notes, prompt and model are unchanged.
- A panel that differs from what the step last wrote (written or edited by hand) is kept with a warning; `--force` replaces it.

## `images` flags

| Flag | Effect |
| :--- | :--- |
| `--import` | Take files from `.gen/images/incoming/`, crop and resize to the exact sizes, run deterministic QA, write `_assets/`, record the lock |
| `--print-prompts` | Print every file, size, aspect, prompt and incoming name; renders nothing |
| `--ids a,b` | Limit to these plan image ids (`--targets` also accepts kinds, e.g. `figure,social`) |
| `--themes light,dark` | Limit themes (not ComfyUI art: its variants are rendered together) |
| `--reroll` | New seed (use with `--force` to replace a passing image) |
| `--no-qa` | Skip vision QA; also publishes imports that fail deterministic checks |
| `--revise` | Save the `--ids` plan entries before editing them (restored by `--prune` if nothing is picked) |
| `--candidates <n>` | Render n options for `--ids` into `.gen/images/candidates/`; `_assets/`, frontmatter, plan and lock stay untouched |
| `--note <text>` | Stored with the candidates |
| `--import-candidates` | Turn `.gen/images/candidates/<id>/incoming/<n>.<theme>.png` into candidates |
| `--pick <id>@c003` | Publish that candidate, copy its scene, prompts and seed into `plan.json` (which is locked) |
| `--prune [id,…]` | Delete candidate images; the picked `candidate.json` stays. `--all-candidates` deletes that too |

## Image candidates

```text
.gen/images/candidates/
  index.html                     contact sheet: current image next to every candidate
  <id>/previous.json             plan entry and diagram sources before --revise (until a pick or prune)
  <id>/incoming/<n>.<theme>.png  Antigravity files for --import-candidates
  <id>/c001/                     desktop.light.jpg  desktop.dark.jpg  candidate.json
.gen/images/candidate-ids.json   last number used per image: ids are never reused
```

| Image | One candidate is | `--pick` also renders |
| :--- | :--- | :--- |
| Cover, thumbnail, art figure (ComfyUI) | One seed, desktop light + dark | Mobile variants, same seed and prompt (their own set if they need a retry) |
| Social template | One art seed composed at `og` size (`og.jpg`, `art.png`) | The other social sizes |
| Template or Mermaid figure | One deterministic render of the current data or source | All four variants |
| Imported (Nano Banana) | The finalized desktop images and their sources | Other layouts, cropped from the picked image |

- `candidate.json` holds the scene, prompts, seed, renderer, note, QA results, time and the plan entry. A candidate that fails QA after all attempts is kept and marked; the owner decides.
- While an image is revised (`--revise`) or has undecided candidates, `diagrams`, `images` and `run` do not re-render it (`--force` does), and `link` keeps the published alt text, caption and description.
- Picking another candidate later works until `--prune`. Then run `link`.
- Candidates are committed on the PR branch and pruned before merge.

Incoming file names (`png`, `jpg`, `webp`) in `.gen/images/incoming/`:

| Image | Name |
| :--- | :--- |
| Cover, thumbnail, figure | `<id>.<layout>.<theme>.png` (thumbnail layout is `desktop`) |
| Social, one per size | `social.<og\|portrait\|square\|landscape\|story>.png` |
| Social, one source cropped to every size | `social.png` |

Series: `image-plan`, `images`, `link` and `check` also accept a group folder.

## Voice

```text
node .agents/pipeline/cli.mjs audio <post> [--engine voxcpm2|qwen3-tts|chatterbox] [--profile engineering|life]
node .agents/pipeline/cli.mjs audio-sample <post> [--engine a,b] [--profile a,b]
```

- The kind's `voiceProfile` picks the profile in `presets/tts.json`: style text or model settings, pace band, pauses, takes.
- Engine: `--engine`, else `TTS_ENGINE`, else the profile's `engine`, else `defaultEngine`.
- Takes are cached in `.gen/cache/audio/`: a changed sentence is the only one re-synthesized.
- Changing the engine, profile or reference clip makes `audio` (and `run`) voice the post again and replace `episode.mp3`.
- One TTS worker per run; the STT model is loaded beside it (about 13 GB with VoxCPM2). Unload Ollama models and let ComfyUI finish first.
- Processing and QA: [monologue-script.md](monologue-script.md#processing).

## Configuration

`.agents/pipeline/config.mjs` holds the defaults. `.agents/pipeline/.env` overrides them; it is gitignored, and `.env.example` lists every key.

| Key | Default | Use |
| :--- | :--- | :--- |
| `COMFYUI_URL` | `http://127.0.0.1:8188` | ComfyUI API |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Ollama HTTP API |
| `TEXT_MODEL` | `qwen4-deep:latest` | Text steps |
| `VISION_MODEL` | `cydonia-vision:latest` | Image QA |
| `NOTES_DIR` | `~/workspace/notes` | Local notes clone for `notes-panel` |
| `IMAGE_MAX_ATTEMPTS` | `3` | First render + retries per image |
| `TTS_ENGINE` | unset (`defaultEngine`: `voxcpm2`) | Engine in `presets/tts.json` |
| `MLX_AUDIO_PYTHON` | `~/installations/mlx-audio/.venv/bin/python` | Runs the TTS worker |
| `TTS_REF_AUDIO`, `TTS_REF_TEXT` | `~/ai-gen/voice/sujeet-ref-clean.wav`, `sujeet-ref.txt` | Reference clip + exact transcript |
| `STT_MODEL` | `mlx-community/whisper-large-v3-turbo-asr-fp16` | Transcript QA |
| `WER_MAX` | `0.15` | A take above this word error rate fails |

## Presets

- `presets/image.json`: output targets with their source links, style presets, ComfyUI model and sampling, QA thresholds. The ComfyUI graph takes only prompt, size and seed: no LoRAs, planner or negative prompt.
- `../content-kinds.json`: sections, voice profile and default image style per content kind (`lib/kinds.mjs`).
- `presets/tts.json`: engines, per-kind voice profiles, pacing, processing, mastering, take scoring, script budgets.
- Raw renders are cached in `.gen/cache/`, so changing finishing or QA does not re-render.

## After the pipeline

1. `node .agents/pipeline/cli.mjs check <post>`
2. `cd _site && npm run build`
3. Look at every image on both themes and listen to the audio. QA catches obvious failures, not taste.

Media steps run locally, never in CI.
