---
name: engineering-research
description: >-
  Gathers and verifies primary sources for an Engineering post on sujeet.pro and records a claim table with URLs and
  as-of dates in .gen/research.md, starting from a notes.sujeet.pro page when one exists. Covers fact-checking,
  finding official documentation, verifying numbers, quotes, limits and prices. Don't use for drafting the article
  (use engineering-write), scoring a finished draft (use engineering-review) or interviewing for a personal story
  (use life-post).
---

# engineering-research

## Decide

```text
Is there a notes page?
├─ Yes, local clone present (/Users/sujeet/workspace/notes) → read the .md file there
├─ Yes, no clone → fetch https://notes.sujeet.pro/<path>/ (repo sujeet-pro/notes)
└─ No → search; primary sources first; do not set `notes` later
```

## Steps

1. Write one sentence: the one point the post makes for a Staff engineer, Director or VP.
2. Collect the claims that point needs: 5 to 15, not everything the notes say.
3. Open a primary source for each. Official docs, specifications, papers. A notes page or a search snippet is a lead, not a source.
4. Run any code snippet whose output the post will state.
5. Record each claim in `<post>/.gen/research.md` (create the folder).
6. Anything unverified: drop it or mark `ASSUMPTION:`.

## Output: `.gen/research.md`

```markdown
# Research: <working title> (as of YYYY-MM-DD)

Point: …
Notes: <URL and title, or "none">

| # | Claim | Source (URL) | Checked | Confidence |
| :--- | :--- | :--- | :--- | :--- |

## Core ideas (3–5)
## Left for the notes (detail the post will not carry)
## Figure ideas (2–4, one idea each)
## Open questions
```

## Rules

- Never invent links, numbers, version numbers or flags. If a page did not open, say so.
- Dates on anything that changes.
- Where a source contradicts the notes, the primary source wins; list it under open questions so the owner can fix the notes.

Rules: [writing-engineering.md](../../guidelines/writing-engineering.md#fact-checking). For a large sweep, delegate to the `engineering-researcher` agent.
