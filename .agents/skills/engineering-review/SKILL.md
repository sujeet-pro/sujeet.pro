---
name: engineering-review
description: >-
  Runs an adversarial review of an Engineering draft on sujeet.pro: a full fact re-check against sources, the
  coherence outline test, audience fit, length, tone, banned words, figure simplicity and accessibility; writes
  .gen/review.md, applies fixes and records lessons. Covers proofreading, critique, fact re-check and "is this ready
  to publish" for engineering, leadership and tom posts. Don't use for life or fiction posts (use life-review),
  writing a new post (use engineering-write), first-pass source gathering (use engineering-research) or site code
  review (use site-qa).
---

# engineering-review

## Decide

```text
Asked to…
├─ review and fix        → all steps
├─ review only           → stop after step 5
└─ second opinion needed → delegate to the draft-reviewer agent, then apply findings yourself
```

## Steps

1. Read [review.md](../../guidelines/review.md), [writing-engineering.md](../../guidelines/writing-engineering.md) and [lessons.md](../../guidelines/lessons.md).
2. Read the post once as a sceptical Director, then line by line.
3. [Fact re-check](../../guidelines/review.md#engineering-fact-re-check): every claim, re-opened at its source. Not a sample.
4. [Coherence outline test](../../guidelines/review.md#coherence-outline-test). If `notes` is set, open each note and check the **Sujeet's Notes** panel against it.
5. Write `<post>/.gen/review.md`: outline, rubric scores, findings table.
6. Fix every `blocker` and `major` in `index.md` (including the **Image description** notes and cover texts) and diagrams. Rescore.
7. If a finding would recur in other posts, add one row to `lessons.md`.

## Pass bar

Accuracy 5; every other dimension ≥ 4.

## Quick checks

```text
grep -rniE "in conclusion|it's worth noting|robust|seamless|leverage|delve" <post>/index.md <post>/_assets <post>/.gen/images   # skip paths that do not exist
awk 'f>=2; /^---$/{f++}' <post>/index.md | tr -d '|' | wc -w   # body words, target 1,100–2,200
grep -oE "\]\(https?://[^)]+\)" <post>/index.md | sed -E 's/^\]\(|\)$//g' | sort -u | xargs -n1 curl -sL -o /dev/null -w '%{http_code} %{url_effective}\n'   # links open
node .agents/pipeline/cli.mjs check <post>     # if Node is available
```

A link that opens is not a claim that is confirmed. Never report a check as passed without running it.
