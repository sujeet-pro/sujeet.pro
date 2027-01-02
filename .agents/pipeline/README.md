# Content pipeline

Generates everything around a post (image plan, cover, thumbnail, social cards, figures, llms file, monologue audio, PDF, cross-post copies) inside the post's own folder, then links the results into its frontmatter. Usage and rules: [../guidelines/pipeline.md](../guidelines/pipeline.md), images: [../guidelines/images.md](../guidelines/images.md).

```text
npm install                                   # once, in this folder
node cli.mjs --help
node cli.mjs status
node cli.mjs run engineering/the-default-heuristic
```

## Layout

| Path | What |
| :--- | :--- |
| `cli.mjs` | Entry point, flags and step order |
| `config.mjs`, `.env.example` | Endpoints, models and paths (`.env` overrides, gitignored) |
| `presets/image.json` | Sizes per image kind with their sources, styles, social card settings, ComfyUI model and sampling, QA thresholds |
| `../content-kinds.json` | Content kinds: sections, voice profile, default image style (read by `lib/kinds.mjs`) |
| `presets/tts.json` | Engines, per-kind voice profiles, pauses, processing, mastering, take scoring, ElevenLabs settings, script budgets |
| `prompts/` | Pipeline-only prompts (vision QA). Authoring rules live in `../guidelines/` |
| `steps/` | One module per command |
| `lib/` | Plan, renderers, ComfyUI and Ollama clients, speech, post and frontmatter I/O, lock, status |
| `templates/images/` | HTML templates: `social`, `concept-2x2`, `flow-3step`, `compare` |
| `templates/pdf.css` | PDF print styles |
| `test/` | `npm test`: voice scoring, take selection and signal helpers, no models |
| `python/` | mlx-audio workers (`tts_mlx.py`, `stt_mlx.py`), run with the mlx-audio virtualenv |

Local services: ComfyUI on `:8188`, Ollama on `:11434`, mlx-audio in `~/installations/mlx-audio/.venv`, and ffmpeg.

## Images

`image-plan` writes `.gen/images/plan.json`; `images` renders each entry by its `renderer`.

| Renderer | How |
| :--- | :--- |
| `comfyui` | Rendered near 1 MP at the target aspect, cropped to the exact size, deterministic and vision QA. One seed for all variants of an image; any failure re-renders the set (up to 3 attempts) |
| `nano-banana` | `images --print-prompts` lists prompts and file names; `images --import` finalizes `.gen/images/incoming/` |
| `template` | Social cards (art + exact text) and figure cards, rendered with Playwright |
| `mermaid` | `.gen/diagrams/<name>.mmd` (+ `<name>.mobile.mmd`) to 4 variants |
| `manual` | Only reported when files are missing |

`images --candidates` renders options into `.gen/images/candidates/` without touching `_assets/`; `--pick` publishes one and `--prune` removes the rest.

- A plan with no `model` field was written by an agent or by hand: its variants and prompts are kept and it is never regenerated.
- Template data: `concept-2x2` takes 4 `items` (`title`, `text`, `x`, `y` = `low`/`high`) plus `xAxis` and `yAxis` (`label`, `low`, `high`); `flow-3step` takes 3–5 `items` (`title`, `text`); `compare` takes 2 `items` (`title`, `text` or `points`). All accept `data.title`.
- A series is planned and rendered on its group folder: `image-plan <group>`, `images <group>`, `link <group>`.
