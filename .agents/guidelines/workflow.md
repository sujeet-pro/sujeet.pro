# Post workflow

A post's folder decides its kind ([content.md](content.md#content-kinds)), and each kind has its own workflow. The `post` skill routes to `engineering-post` or `life-post`.

## Engineering

research → write → fact-check review → images → voice → cross-post → PR

| # | Stage | Skill | Artifacts |
| :--- | :--- | :--- | :--- |
| 1 | Research | `engineering-research` | `<post>/.gen/research.md` |
| 2 | Write | `engineering-write` | `<post>/index.md`, `.gen/diagrams/*.mmd`, `.gen/images/figures.md` |
| 3 | Review | `engineering-review` | `<post>/.gen/review.md`, [lessons.md](lessons.md) |
| 4 | Images | `post-images` | `.gen/images/plan.json`, `_assets/` images and descriptions, figure lines in `index.md` |
| 5 | Voice | `post-voice` | `.gen/audio/script.md`, `pronunciations.json`, `elevenlabs/`, `_assets/audio/` |
| 6 | Cross-post | `post-crosspost` | `.gen/social/` |
| 7 | PR | `post-pr` | branch `post/<slug>`, pull request |

## Life

interview or notes → story outline → write → review → images → voice → cross-post → PR

| # | Stage | Skill | Artifacts |
| :--- | :--- | :--- | :--- |
| 1 | Interview or notes | `life-post` | `<post>/.gen/story.md` (answers, facts, privacy decisions) |
| 2 | Story outline | `life-post` | `.gen/story.md` outline, approved by the owner |
| 3 | Write | `life-write` | `<post>/index.md` |
| 4 | Review | `life-review` | `<post>/.gen/review.md`, [lessons.md](lessons.md) |
| 5 | Images | `post-images` | as above |
| 6 | Voice | `post-voice` | as above |
| 7 | Cross-post | `post-crosspost` | `.gen/social/` |
| 8 | PR | `post-pr` | branch `post/<slug>`, pull request |

Series work (`series`) happens before the images stage so the style bible exists.

Cross-posting works on a finalized post. The stage above prepares agent-written copy for the PR, marked as a draft; after publishing, refresh it and run the exact copies ([Publishing](#publishing)).

## Where things run

| Task | Antigravity web / remote agent | Owner's Mac |
| :--- | :--- | :--- |
| Research, write, review, image plan, scripts, social copy | Yes | Yes |
| `crosspost` exact copies | Only if Node and the installed dependencies are available | Yes |
| Nano Banana images (`generate_image`) | Yes | Yes, in Antigravity |
| `images --import`, `link`, `check`, site build | Only if Node and the installed dependencies are available | Yes |
| Mermaid diagrams, HTML template images, PDF | Only if a Playwright browser is available | Yes |
| ComfyUI renders | No | Yes |
| mlx-audio voice clone and STT QA | No | Yes |
| `image-plan`, `monologue`, `llms` with the local model (Ollama) | No; the agent writes the files itself | Yes |
| ElevenLabs generation | Owner, in their account | Owner |

In a web session, try `node --version` before planning on pipeline commands. Anything that did not run goes into the PR as "pending local render" with the exact command.

## Finishing on the Mac

```text
node .agents/pipeline/cli.mjs status <post>
node .agents/pipeline/cli.mjs images <post> --import     # if incoming Nano Banana files were committed
node .agents/pipeline/cli.mjs run <post>
node .agents/pipeline/cli.mjs check <post>
cd _site && npm run build && npm run validate:dist
```

## Publishing

1. The owner approves the draft.
2. Set `status: published`, `date`, `updated`.
3. Run `link`, `check`, and the site build.
4. Refresh the social copy (`post-crosspost`) and run `node .agents/pipeline/cli.mjs crosspost <post>`.
5. The owner posts, never an agent, once the post is live.
