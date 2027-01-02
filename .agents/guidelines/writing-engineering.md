# Writing: Engineering

For posts in `engineering/`, `leadership/` and `tom/`. Read [writing.md](writing.md) first: voice, coherence, banned filler and the notes panel are there.

**In one line:** professional, every fact and number checked and cited, and still a pleasure to read. Not corporate, not chatty.

## Audience and length

| Topic | Rule |
| :--- | :--- |
| Audience | Staff and Principal engineers, Directors, VPs. They decide; they may not implement |
| Length | A 5 to 10 minute read, about 1,100 to 2,200 words. `ASSUMPTION:` ~220 words per minute |
| Content | Core ideas: the problem, why it matters, the model to hold, the decision, the trade-off, what to ask a team for |
| Out | Implementation detail: code beyond a few illustrative lines, configuration, step-by-step setup, exhaustive edge cases, benchmark dumps |
| Figures | 2 to 4 simplified visuals ([images.md](images.md#figures)) |
| Cover art | Explains the core idea at a glance ([images.md](images.md#explain-it-in-one-picture)) |
| Depth | Goes to research notes, not into a longer post |

## Shape

1. Open with the tension, decision or number. No warm-up.
2. Say the point in the first screen.
3. One idea per `##` section.
4. Name the trade-offs and failure modes, and what would change the decision.
5. End with what to do or ask for, tied back to the opening.

## Tone

| Do | Example from the site |
| :--- | :--- |
| Open on a concrete scene or number | "A user types one family emoji… JavaScript says its length is 11." |
| Lead with the decision or the number, then the reasoning | "Decide the unit per limit, write it down…" |
| Use tables, lists and figures where they carry the argument better than paragraphs | One table for five counts |
| Say where the advice stops applying | "When it matters, and when it does not" |
| Write like a senior engineer briefing peers: direct, no hand-holding on fundamentals | |

- Explain a term the first time in plain words; a VP should not need a search engine.
- A post about the owner's own build is first person.
- Wit is light and rare ([writing.md](writing.md#puns-and-light-wit)); never in incident or failure stories.
- No hype words ("revolutionary", "game-changing") and no claims of certainty the sources do not give.

## Fact checking

Every number, limit, price, quote, version and factual claim is verified against a **primary source** before it is published.

1. Record it in `<post>/.gen/research.md`, the claim table, with the URL and the date checked.
2. Anything unverifiable: remove it, or label it `ASSUMPTION:` in the text.
3. A notes page, a blog or a search snippet is a lead, not a source. Check the claims you carry over.
4. Run every code snippet whose output the post states.
5. Before publishing, re-open the sources and re-check ([review.md](review.md#engineering)).

## Citations

| Claim | Requirement |
| :--- | :--- |
| Quotas, limits, latencies, prices | Official documentation or pricing page, linked inline, with an as-of date where values change |
| The owner's own measurements | The notes page is the source: state hardware, sample size and date, and say it is not a benchmark |
| Algorithms, standards, math | Primary paper, specification or textbook |
| Quotes | The primary source, checked verbatim |
