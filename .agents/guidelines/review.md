# Review: rubric and checklist

Write the result to `<post>/.gen/review.md`. The kind decides who reads and what is checked ([content.md](content.md#content-kinds)).

| Kind | Review as |
| :--- | :--- |
| Engineering | A sceptical Director who has ten minutes and will forward the post only if it holds up |
| Life | A friend of Sujeet's who likes a good story, plus a careful family member who checks what it gives away |

## Rubric

Score 1 (fails) to 5 (ship it). Publish needs every other row ≥ 4, and the kind's must-be-5 rows at 5.

### Both kinds

| Dimension | A 5 means |
| :--- | :--- |
| Coherence | Passes the [outline test](#coherence-outline-test) |
| Readability | Short paragraphs, plain words, concrete examples, active voice; no banned words ([writing.md](writing.md#banned-filler)) |
| Accessibility | Every figure has alt, caption and, where [required](content.md#figures), an **Image description** note directly under it, all accurate; headings do not skip levels; link text meaningful |

### Engineering

Must be 5: **Accuracy**.

| Dimension | A 5 means |
| :--- | :--- |
| Accuracy | Full fact re-check passed: every claim, number and quote is sourced or labelled `ASSUMPTION:`; links open and say what we say they say |
| Audience fit | A Staff engineer learns something; a VP can follow without implementing anything |
| Length | 5–10 minutes, about 1,100–2,200 words (`ASSUMPTION:` ~220 wpm) |
| Structure | Point on the first screen, one idea per section, trade-offs named, ends with an action |
| Voice | Professional and direct, not corporate; wit never gets in the way ([writing-engineering.md](writing-engineering.md#tone)) |
| Figure simplicity | 3–7 elements, one idea each, understood in 10 seconds |

### Life

Must be 5: **Privacy** and **Truth**.

| Dimension | A 5 means |
| :--- | :--- |
| Privacy | Every [privacy rule](writing-life.md#privacy-rules) holds, in text, images, alt text, captions and file metadata |
| Truth | Nothing invented; checkable facts are right; advice on health, money or safety is cited; no medical or legal advice framing |
| Story | Scene, tension, turn, takeaway; one moment the reader can picture |
| Voice | Friendly, informal, sounds like a person; humour never at someone else's expense |
| Length | 4–8 minutes, about 900–1,800 words |

## Coherence outline test

1. Write the post's one point in one sentence.
2. For each `##` section, write one sentence: the point it makes. Take it from the section's first sentence.
3. Read the list alone. It must read as an argument (Engineering) or a story (Life), and the ending must return to the opening.
4. A section whose sentence cannot be written, repeats another or does not follow is a `major` finding.

Put the outline in `review.md`.

## Engineering fact re-check

1. List every number, limit, price, quote, version and factual claim in the post, including title, `description`, `tldr`, takeaways, figures and descriptions.
2. Re-open each source now; do not trust `.gen/research.md` alone. Check quotes verbatim.
3. Re-run any snippet whose output the post states.
4. Mark each claim confirmed, changed or unverifiable. Unverifiable: remove or label `ASSUMPTION:`.

## Checklist

| Area | Check |
| :--- | :--- |
| Facts | Engineering: [fact re-check](#engineering-fact-re-check) done. Life: checkable facts and advice checked |
| Facts | As-of dates on limits, prices and versions |
| Privacy | Life: every [privacy rule](writing-life.md#privacy-rules) |
| Text | Read the title, `description`, `tldr` and takeaways alone: do they agree with the body? |
| Text | Every term explained on first use |
| Text | Cut any section the argument survives without |
| Figures | Referenced as `desktop.dark`; alt, caption and **Image description** note present ([content.md](content.md#figures)); labels match the text. Not rendered yet: review `.gen/images/figures.md` and the `.mmd` files, and say so |
| Text | Every sentence that summarises a table or list holds for every row |
| Frontmatter | Schema keys only; every `notes` URL resolves; `status: draft` unless the owner approved publishing |
| Notes panel | Present when `notes` is set, before the first `##`. Every `notes` URL is linked in it, and every note it links is in `notes` |
| Notes panel | Specific to this post and true of the notes' content, not reusable on another post; thin notes described as thin; link text names the topic ([writing.md](writing.md#the-sujeets-notes-panel)) |
| Images | Guess the topic: the cover and thumbnail alone say what the post is about ([images.md](images.md#explain-it-in-one-picture)); then [images.md](images.md#review-before-linking) |
| Audio | Script claims match the post; listening checklist in [monologue-script.md](monologue-script.md#qa) |

## `.gen/review.md` format

```markdown
# Review: <title> (YYYY-MM-DD)

Kind: engineering | life

## Outline

Point: …
1. <section point>

| Dimension | Score | Why |
| :--- | :--- | :--- |

## Findings

| # | Severity | Location | Problem | Fix | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |

## Open for the owner
```

After a fix, write the score as `before → after`.

Severity: `blocker` (wrong or unsourced), `major` (reader misunderstands), `minor` (polish). Fix blockers and majors, then rescore. Record a lesson in [lessons.md](lessons.md) only if it applies to future posts.
