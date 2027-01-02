---
name: post-media
description: >-
  Runs the local content pipeline (node .agents/pipeline/cli.mjs) for a post: diagrams, llms file, image renders,
  audio, PDF, linking media into frontmatter and checks. Covers "render the pending artifacts", "finish this PR
  locally", pipeline status and pipeline errors. Don't use for writing image plans or prompts (use post-images),
  writing or exporting the monologue (use post-voice) or changing site code (use site-qa).
---

# post-media

## Decide

```text
node --version works and .agents/pipeline/node_modules exists (else: npm install there)?
├─ No  → stop; list the commands as pending
└─ Yes → status first
Need ComfyUI, Ollama or mlx-audio (images, image-plan, monologue, llms, audio)?
├─ Owner's Mac → run
└─ Elsewhere   → only images --import, link, check (diagrams and pdf need a Playwright browser)
```

## Session

```text
node .agents/pipeline/cli.mjs status <post>
node .agents/pipeline/cli.mjs images <post> --import     # only if .gen/images/incoming/ has files
node .agents/pipeline/cli.mjs run <post>
node .agents/pipeline/cli.mjs check <post>
(cd _site && npm run build)
```

| Need | Command |
| :--- | :--- |
| Some steps only | `run <post> --only diagrams,link` |
| Redo a step | `<step> <post> --force` |
| Replace one image (new seed, whole set) | `images <post> --ids cover --reroll --force` |
| Options to choose from | `images <post> --ids cover --candidates 4`, then `--pick cover@c002`, then `--prune cover` |
| Write the Sujeet's Notes panel | `notes-panel <post> [--dry-run]` |
| All commands and flags | `node .agents/pipeline/cli.mjs --help` |

## Rules

- `locked: true` in `plan.json` or `script.md` means hand-written: do not force over it.
- Changes the owner asks for in words go through `post-images` (revise from chat).
- Downloading a model needs the owner's consent.
- After rendering, look at the images on both themes and say whether anyone listened to the audio.

Steps, flags and configuration: [pipeline.md](../../guidelines/pipeline.md).
