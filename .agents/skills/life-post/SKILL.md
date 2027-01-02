---
name: life-post
description: >-
  Orchestrates a Life post on sujeet.pro end to end (life and fiction sections): interview or notes, story outline,
  writing, review, images, voice, social copy and pull request. Handles requests such as "write about our weekend
  trip", "turn these notes into a personal story", "a post about my cooking experiment", "a short story". Don't use
  for technical, leadership or work-opinion posts (use engineering-post), when the kind is unclear (use post), or for
  a single stage on an existing post (use life-write, life-review, post-images, post-voice, post-crosspost or
  post-pr).
---

# life-post

Friendly, informal, story-shaped, 4–8 minutes. Rules: [writing.md](../../guidelines/writing.md) and [writing-life.md](../../guidelines/writing-life.md), including the [privacy rules](../../guidelines/writing-life.md#privacy-rules).

## Decide

```text
What is there to start from?
├─ Notes or a rough draft → read them, then ask only for what is missing
├─ A topic only           → interview (step 1)
└─ Fiction                → ask for premise, point of view and length; skip facts, keep privacy
Draft only (no PR or media asked) → stages 0–4
```

## 1. Interview

Ask in one message, and wait for the answer. Never invent what is not answered.

```text
1. What happened? One moment you still picture.
2. What made it tricky, funny or surprising?
3. What changed, or what did you try?
4. What did you take from it, in one sentence?
5. Who is in it, and may I name them? (Default: by role. No children's full names, schools or exact places.)
6. Any photos to use? Any detail to keep out?
```

Record the answers in `<post>/.gen/story.md`.

## 2. Story outline

Add to `story.md`, show the owner, and wait for a yes:

```markdown
Point: <one sentence>

| Beat | What happens |
| :--- | :--- |
| Scene | |
| Tension | |
| Turn | |
| What I took from it | |

Facts to check: …
Keep out: …
```

## Stages

| # | Skill | Done when |
| :--- | :--- | :--- |
| 0 | — | Read [lessons.md](../../guidelines/lessons.md) and [workflow.md](../../guidelines/workflow.md#life) |
| 1–2 | this skill | `.gen/story.md` has answers and an approved outline |
| 3 | `life-write` | `<post>/index.md` with `status: draft` |
| 4 | `life-review` | `<post>/.gen/review.md` passes; privacy and truth 5 |
| 5 | `post-images` | Cover, thumbnail and social; figures only if the story needs them |
| 6 | `post-voice` | `.gen/audio/script.md` |
| 7 | `post-crosspost` | `.gen/social/` agent-written copy, marked as draft |
| 8 | `post-pr` | Pull request with pending local work listed |

`<post>` = `<section>/<0–2 groups>/<post-slug>/`, section `life` or `fiction`. `.gen/story.md` is committed with the post, so it holds nothing the privacy rules forbid.
