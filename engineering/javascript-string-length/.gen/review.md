# Review: Your Character Limit Is Counting the Wrong Thing (2027-01-02)

Self-review by the drafting agent. Figures were reviewed as specs; none is rendered.

| Dimension | Score | Why |
| :--- | :--- | :--- |
| Accuracy | 4 → 5 | Sources opened and linked; counts and `slice` outputs run in Node; three imprecise statements fixed |
| Audience fit | 4 → 4 | Plain-language layers, no code; NFC and UTF-16 are still jargon a VP will skim |
| Length | 5 → 5 | 1,233 body words by the review word-count command |
| Structure | 5 → 5 | Point on the first screen, ends with a policy and a one-minute test |
| Voice | 5 → 5 | No banned words |
| Figure simplicity | 4 → 4 | 3–4 elements each; judge again once rendered |
| Accessibility | 5 → 5 | Alt, caption and description for all three; no skipped headings |

## Findings

| # | Severity | Location | Problem | Fix | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | major | When it matters | "Compare whole strings" listed as safe, contradicting the two forms of é | Now "without cutting, counting or matching" | Fixed |
| 2 | major | Policy item 4 | "Size storage from byte and character caps" gave no usable rule | Size columns from the byte cap, with the reason | Fixed |
| 3 | minor | Cursors | "11 positions" (11 units have 12 offsets) | "Spans 11 storage units" | Fixed |
| 4 | minor | Database columns | "The UI accepts them" assumed the UI's unit | "A UI that counts what people see" | Fixed |
| 5 | minor | When it matters | ASCII unexplained | Explained on first use | Fixed |

## Open for the owner

- The notes' truncation comment is wrong (see research.md).
- X's weighting and Unicode segmentation rules change; recheck before publishing.
- The database "character = code point" count was derived from documentation, not run.
