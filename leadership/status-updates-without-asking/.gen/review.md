# Review: The Best Status Update Is the One Nobody Asked For (2027-01-02)

Kind: engineering

## Outline

Point: The best status update is the one nobody had to ask for, because it answers the reader's next questions in advance and states clearly what you need from them.

1. Asking for status feels free to the person sending the message, because they are already operating in short coordination blocks (and it fractures the maker's half-day block).
2. Most "just checking in" messages are not micromanagement; they are a symptom of missing information about commitment drift, hidden risk, or unclear ownership.
3. A proactive update treats the reader's attention as scarce by putting status and date, what changed, what is at risk, and what is needed at the top.
4. Every update should end with a concrete ask and owner, or explicitly state that no action is needed.
5. Update cadence should track uncertainty and blast radius, not org-chart habit, and stop before reporting turns into status theatre.
6. Start on Monday with one fixed day and channel, the four-part frame, and a two-week bug-report log of every reactive ping.

| Dimension | Score | Why |
| :--- | :--- | :--- |
| Accuracy | 5 | All 4 primary sources re-opened and verified (`paulgraham.com`, `chi08-mark.pdf`, `CHI2005.pdf`, `handbook.gitlab.com`); hypothetical examples clearly framed as illustrations. |
| Coherence | 5 | Outline flows as a tight 6-step argument from problem to cause, structure, ask, trade-offs, and action. |
| Readability | 5 | 1,284 words (~5.8 min), short paragraphs, active voice, zero banned words, two compact tables. |
| Craft | 5 | Opens on a concrete Tuesday scene, includes light wit ("almost there" road trip analogy), no bold lead sentences, plain meaningful links. |
| Accessibility | 5 | Headings do not skip levels; tables have clear headers; 2 figure specs in `.gen/images/figures.md` include alt, caption, and Image description notes (not yet rendered or linked in `index.md`). |
| Audience fit | 5 | Directly actionable for Staff+ engineers, EMs, Directors, and VPs; no padding or tool prescriptions. |
| Length | 5 | 1,284 body words (within 1,100–2,200 target). |
| Structure | 5 | Point on the first screen, one idea per `##` section, trade-offs ("status theatre", two-way contract) named, ends with concrete Monday steps. |
| Voice | 5 | Direct, peer-to-peer, non-corporate, first-person thesis with hypothetical illustrations. |
| Figure simplicity | 5 | 2 planned template figures (`compare` and `flow-3step`), 3 elements per column/step, plain 1–4 word labels. |

## Findings

No `blocker` or `major` findings.

- `node .agents/pipeline/cli.mjs check leadership/status-updates-without-asking` passed (`ok`).
- All 4 external URLs returned HTTP `200` and were checked against primary text.
- Figures are specified in `.gen/images/figures.md` and intentionally omitted from `index.md` until rendered.

## Open for the owner

- Review the hypothetical examples (`@alex-ops`, `@sara-product`, Friday Jan 16) and swap in any personal examples if you prefer.
- When ready to generate images, voice, social copy, and a PR, run the remaining stages (`post-images`, `post-voice`, `post-crosspost`, `post-pr`).
