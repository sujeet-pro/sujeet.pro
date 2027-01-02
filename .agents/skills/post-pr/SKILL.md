---
name: post-pr
description: >-
  Commits a sujeet.pro post and its artifacts to a post/<slug> branch and opens a GitHub pull request with
  conventional commits, a checklist of generated and pending artifacts, and the Cloudflare preview. Covers
  "create a PR for this post", "raise a PR", "ship the draft for review". Don't use for writing or reviewing the
  content (use post, engineering-write, life-write, engineering-review or life-review) or for site-only changes (use site-qa).
---

# post-pr

## Decide

```text
Is there a finished, reviewed post on disk?
├─ No  → run the post skill first
└─ Yes → steps below
Already on a post/<slug> branch with an open PR?
├─ Yes → commit, push, update the PR body
└─ No  → create both
```

## Steps

1. `git status`: stage only this post's folder (plus `lessons.md` or series files you changed). Leave unrelated changes alone.
2. Checks, where Node is available:

   ```text
   node .agents/pipeline/cli.mjs check <post>
   (cd _site && npm run build && npm run validate:dist)
   ```

3. Branch from `main`: `git switch -c post/<slug>`.
4. Conventional commits, for example:

   ```text
   content(<slug>): add draft post
   content(<slug>): add images and audio script
   ```

5. `git push -u origin post/<slug>`, then `gh pr create --base main` (or the environment's PR tool).
6. Report the PR URL.

**Never push to `main`, never force-push, never merge.** Asking for a PR is the permission to commit and push this branch only.

Keep `status: draft` unless the owner asked to publish. Never commit `.env` or `.gen/cache/`. Do commit `.gen/images/incoming/` files that still need `--import`.

## PR body

Title: `content(<slug>): <post title>`.

```markdown
## Summary
<2–4 lines: what the post argues, for whom, word count, source notes page>

## Artifacts generated
| Artifact | Path |
| :--- | :--- |

## Pending local render
| Artifact | Command |
| :--- | :--- |
| Nano Banana import | `node .agents/pipeline/cli.mjs images <post> --import` |
| Diagrams, ComfyUI and template images | `node .agents/pipeline/cli.mjs diagrams <post>` then `images <post>` |
| Audio | `node .agents/pipeline/cli.mjs audio <post>` |
| Hashnode, Dev.to, Medium copies (after publishing) | `node .agents/pipeline/cli.mjs crosspost <post>` |
| llms file, PDF, links | `node .agents/pipeline/cli.mjs run <post> --only llms,pdf,link` |

## Figures to add after rendering
<Markdown lines and the heading each goes under, or "none">

## Checklist
- [ ] `.gen/review.md` passes for the post's kind
- [ ] Engineering: facts sourced or labelled `ASSUMPTION:`, 5–10 minute read
- [ ] Life: privacy rules hold, 4–8 minute read
- [ ] Figures have alt, caption and description
- [ ] Social images proofread
- [ ] Image candidates pruned before merge (`images <post> --prune`), or listed here for the owner to choose
- [ ] `check` and site build: <passed | not run, why>
- [ ] Status: draft | published

## Preview
Cloudflare Pages preview: see the deployment check on this PR. Post path `/<post path>/`, drafts list `/drafts/`.

## Open questions
```

Delete rows that do not apply. Do not guess the preview URL. State plainly what was not run.
