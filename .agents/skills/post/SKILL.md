---
name: post
description: >-
  Routes a sujeet.pro post request to the right kind of workflow: decides Engineering or Life from the section folder
  (or asks), then hands off to engineering-post or life-post. Handles requests that do not state the kind, such as
  "create a PR for a post about X", "turn this notes.sujeet.pro page into a blog post", "write a new article",
  "publish this draft". Don't use when the request already names the kind (use engineering-post or life-post), for a
  single stage on an existing post (use engineering-research, engineering-write, engineering-review, life-write,
  life-review, post-images, post-voice, post-crosspost or post-pr), series setup (use series), running the local
  pipeline only (use post-media) or site code (use site-qa).
---

# post

## 1. Decide the kind

The section folder decides it ([content-kinds.json](../../content-kinds.json)).

| Section | Kind |
| :--- | :--- |
| `engineering/`, `leadership/`, `tom/` | Engineering |
| `life/`, `fiction/` | Life |

```text
Existing post or path given      → its first folder decides
Topic only
├─ software, architecture, teams, decisions, tools      → Engineering
├─ family, cooking, travel, personal story, fiction     → Life
└─ could be either (e.g. "how I manage my energy")      → ask one question: which section?
```

State the kind and folder you chose.

## 2. Hand off

```text
What was asked?
├─ New post, or a PR for one     → engineering-post | life-post
├─ Existing post, one thing to change
│   ├─ facts or sources          → engineering-research (Life: life-review)
│   ├─ text                      → engineering-write | life-write, then the matching review
│   ├─ "is this ready?"          → engineering-review | life-review
│   ├─ images                    → post-images
│   ├─ audio                     → post-voice
│   └─ social copy, cross-posts  → post-crosspost
├─ Several posts that belong together → series first, then per post
└─ "publish it"                  → Publish below, then post-pr
```

## Publish

Only when the owner says so: set `status: published`, `date`, `updated`; run `node .agents/pipeline/cli.mjs link <post>` and `check <post>`; build the site. Then `post-crosspost` ([workflow.md](../../guidelines/workflow.md#publishing)).
