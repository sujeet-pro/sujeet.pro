---
name: life-review
description: >-
  Reviews a Life draft on sujeet.pro (life and fiction sections) for privacy, truth, story shape, coherence, tone,
  length and a light fact check; writes .gen/review.md, applies fixes and records lessons. Covers proofreading,
  critique and "is this ready to publish" for personal stories and fiction. Don't use for engineering, leadership or
  tom posts (use engineering-review), writing a new story (use life-write or life-post) or site code review (use
  site-qa).
---

# life-review

## Decide

```text
Asked to…
├─ review and fix        → all steps
├─ review only           → stop after step 5
└─ second opinion needed → delegate to the draft-reviewer agent, then apply findings yourself
```

## Steps

1. Read [review.md](../../guidelines/review.md), [writing-life.md](../../guidelines/writing-life.md) and [lessons.md](../../guidelines/lessons.md).
2. Privacy pass first, over text, title, description, alt, captions, images and `.gen/story.md`.
3. Truth pass: compare with `.gen/story.md`; anything not in it is a question for the owner. Check checkable facts; require a source for health, money or safety advice.
4. Story pass: scene, tension, turn, takeaway; [coherence outline test](../../guidelines/review.md#coherence-outline-test); does it sound like a person talking?
5. Write `<post>/.gen/review.md`: outline, rubric scores, findings table.
6. Fix every `blocker` and `major`. Rescore. Keep the owner's phrasing; this is their story.
7. If a finding would recur in other posts, add one row to `lessons.md`.

## Pass bar

Privacy 5 and truth 5; every other dimension ≥ 4. A privacy breach is always a `blocker`.

## Quick checks

```text
grep -rniE "in conclusion|it's worth noting|robust|seamless|leverage|delve" <post>/index.md   # banned words
awk 'f>=2; /^---$/{f++}' <post>/index.md | tr -d '|' | wc -w   # body words, target 900–1,800
node .agents/pipeline/cli.mjs check <post>     # if Node is available
```

Never report a check as passed without running it.
