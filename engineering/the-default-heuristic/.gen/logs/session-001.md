# Session 001 — 2027-01-02

Transition: `ai-draft` → `in-review` (owner chose `in-review`; owner flips to `ready`/`published` after manual review).

## Review findings fixed

| Severity | Finding | Fix |
| :--- | :--- | :--- |
| blocker | Bezos 2015 letter link (`aboutamazon.com/news/company-news/2015-letter-to-shareholders`) returned 404 | Replaced with the primary source: SEC Form 8-K Exhibit 99.1 (filed 2016-04-05); quotes checked verbatim against it |
| blocker | Raw ```` ```mermaid ```` fence would render as a code block once listed (the Mermaid preview only runs on drafts) | Rendered `diagrams/default-heuristic-matrix-{light,dark}.png` (2x) from the `.mmd` source; referenced with `#gh-*-mode-only` |
| major | Diagram had 3 outcomes while the text and table described 4 quadrants (low-info/high-consequence collapsed into "invest deeply") | Diagram now has 4 leaves that match the table |
| major | "Consequence of deviating" was defined as the downside of *picking* the default, the inverse of the source note | Redefined as how much the outcome changes if you deviate, plus reversibility |
| major | "REST pagination style" was given as a low-consequence example, contradicting "external API contracts are one-way doors" | Replaced with internal-only examples |
| major | Key takeaway called databases "low-consequence", contradicting the one-way-door section | Reworded: take the *standard* datastore for a v1 service |
| minor | Unsupported generalizations ("Most architecture reviews…", "Most teams…", "days instead of quarters", "debates disappear quickly") | Reframed as a pattern or intended effect, or backed by the Bezos quote |
| minor | Summary/subtitle named the audience ("for engineering leaders", "principal cycles") | Removed (UI copy rule) |
| minor | "HTTPS-only cookies" is imprecise | `Secure` and `HttpOnly` flags |
| minor | Empty intensifiers ("truly", "genuinely") | Removed |
| minor | AI section ignored that AI lowers information cost | Added: cheaper spikes move decisions to "quick check", not to "build custom" |

## Publish-gate companions added

- `llms-notes.md`
- `tests/article.e2e.ts` (SEO, headings, source link, light/dark diagram swap); `playwright.config.ts` now matches `engineering/*/tests/*.e2e.ts`

## Open for owner

- `cover.png` is 1.4 MB and is served as-is as the hero image; consider a compressed re-export before publishing.
