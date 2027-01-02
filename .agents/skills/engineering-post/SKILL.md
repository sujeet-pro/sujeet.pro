---
name: engineering-post
description: >-
  Orchestrates an Engineering post on sujeet.pro end to end (engineering, leadership and tom sections): research,
  writing, fact-check review, images, voice, social copy and pull request. Handles requests such as "write an
  engineering post about X", "turn this notes page into a technical article", "draft a leadership post". Don't use for
  personal stories or fiction (use life-post), when the kind is unclear (use post), or for a single stage on an
  existing post (use engineering-research, engineering-write, engineering-review, post-images, post-voice,
  post-crosspost or post-pr).
---

# engineering-post

Professional, fact-checked, 5–10 minutes, for Staff+, Director and VP readers. Rules: [writing.md](../../guidelines/writing.md) and [writing-engineering.md](../../guidelines/writing-engineering.md).

## Decide

```text
What was asked?
├─ "PR for a post" / new post from a topic or notes page → all stages, in order
├─ "Draft a post" (no PR or media asked)                 → stages 0–3
└─ Resume                                                → first stage whose artifact is missing
```

## Stages

| # | Skill | Done when |
| :--- | :--- | :--- |
| 0 | — | Read [lessons.md](../../guidelines/lessons.md) and [workflow.md](../../guidelines/workflow.md#engineering) |
| 1 | `engineering-research` | `<post>/.gen/research.md` has a sourced claim table |
| 2 | `engineering-write` | `<post>/index.md` with `status: draft`, 2–4 figures specified in `.gen/images/figures.md` |
| 3 | `engineering-review` | `<post>/.gen/review.md` passes the rubric, accuracy 5 |
| 4 | `post-images` | `.gen/images/plan.json` plus every image this environment can render |
| 5 | `post-voice` | `.gen/audio/script.md` and `pronunciations.json` |
| 6 | `post-crosspost` | `.gen/social/` agent-written copy, marked as draft |
| 7 | `post-pr` | Pull request with pending local work listed |

`<post>` = `<section>/<0–2 groups>/<post-slug>/`, section `engineering`, `leadership` or `tom`.

Ask only if the section or the source is ambiguous; otherwise choose, and state the choice in the PR.

## Where things run

[workflow.md](../../guidelines/workflow.md#where-things-run). In a web or remote session, ComfyUI, mlx-audio and local-model steps are left for the Mac. Never claim a render, check or build ran unless it did.
