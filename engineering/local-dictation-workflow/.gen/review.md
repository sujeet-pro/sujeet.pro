# Review: Speech-to-Text Gets Close. Post-Processing Gets It Right (2027-01-02)

Self-review by the drafting agent. Figures were reviewed as specs; none is rendered.

| Dimension | Score | Why |
| :--- | :--- | :--- |
| Accuracy | 3 → 5 | Overstated summaries fixed; measurements match the notes; the one unproven cause is labelled `ASSUMPTION:` |
| Audience fit | 3 → 4 | "Thinking" and "OpenAI-compatible" explained; model names remain |
| Length | 5 → 5 | 1,317 body words by the review word-count command |
| Structure | 4 → 5 | Problem, workflow, failure, post-processing, limits, action |
| Voice | 4 → 5 | No banned words; first person, owner's experience only |
| Figure simplicity | 4 → 4 | 3–5 elements each; judge again once rendered |
| Accessibility | 5 → 5 | Alt, caption and description for both; no skipped headings |

## Findings

| # | Severity | Location | Problem | Fix | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | blocker | Why one model failed | "Each time I cut the list, recognition improved" is false: 101 → 40 changed nothing | "The shorter lists did better" | Fixed |
| 2 | major | Post-processing | "It never answers it" states a prompt rule as a guarantee | Says the prompt tells it, and why | Fixed |
| 3 | major | Why one model failed | Unsupported claim that the speech model only has the sound | Narrowed to hint words vs written rules | Fixed |
| 4 | major | What I measured | "Thinking" undefined | Defined in place | Fixed |
| 5 | minor | Practicality | "OpenAI-compatible" jargon | Plain wording | Fixed |
| 6 | minor | Team advice | Hosted tools "use none of your memory" | "Spares your laptop's memory" | Fixed |
| 7 | minor | Closing | Pointed at the notes without a link | Linked | Fixed |

## Open for the owner

- The post is in your first person. Check that every "I" sentence is yours.
- Confirm or cut the `ASSUMPTION:` about why long hint lists hurt.
- The ArgoCD example is the prompt's own example. Replace it with a logged before/after if you have one.
- Recommendations in "If your team wants this" (for example ten test messages) are advice, not measurements.
- Handy issue 2578 is closed as completed; newer versions may treat custom words differently from 0.10.3.
