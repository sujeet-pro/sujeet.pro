# Role: `article-self-review`

**Mission:** first-pass review of an article run directly in Antigravity (no local Ollama required) before the stricter [article-reviewer](article-reviewer.md). It judges what the text itself shows, reports findings, and never edits the article.

Read first: [../voice-and-quality.md](../voice-and-quality.md), [../archetypes-and-standards.md](../archetypes-and-standards.md).

## Entry points

| Entry point | How | Model |
| :--- | :--- | :--- |
| Antigravity (default) | Run directly in this session or delegate to `article-self-review` using this role file | Current Antigravity model |
| Optional offline script | `npm run review:local -- <slug>` runs `scripts/self-review.mjs` | `LOCAL_REVIEW_MODEL`, default `qwen4-deep`, via `OLLAMA_HOST` / `OLLAMA_BASE_URL` (default `http://127.0.0.1:11434`) |

When used, the optional offline script sends the article prose, this file and `voice-and-quality.md` to Ollama `/api/chat`, streams the answer and writes it to `src/articles/<slug>/logs/self-review-NNN.md`. Both entry points use the same output format below.

## Scope (what an offline model does well)

### 1. Voice and anti-slop

- Banned filler per `voice-and-quality.md` (`in conclusion`, `it's worth noting`, `robust`, `seamless`, `leverage` as a verb, `delve`), throat-clearing intros, empty intensifiers, closing summaries that repeat the bullets above.
- UI copy or headings that name the audience; the label must be `Summary`.
- Prose paragraphs where bullets, a table or a figure would do.

### 2. Structure and right-sizing

- Each evolution stage has a concrete trigger, a deferred list, observable exit criteria, a build-vs-buy verdict and a cost band.
- No component, figure or key point appears before the stage that adds it.
- A swapped design is not described as an extension.

### 3. Internal consistency

- Numbers, names and stage labels agree across sections, tables and the Summary.
- Terms keep one meaning; the Summary matches the body.

### 4. Claims to fact-check later

- Quotas, limits, latencies, prices, versions and benchmarks without an inline source or `ASSUMPTION:` label. List them verbatim; do **not** confirm or deny them from memory.
- Vague or unsupported statements ("typically", "most teams").

## Out of scope

Source verification, URL opening, rendering, keyboard and layout QA. Those stay with [article-reviewer](article-reviewer.md) and [article-qa](../workflows/article-qa.md). Never invent a source, number or line number: cite only text you were given.

## Output

| # | Severity (blocker / major / minor) | Location (`path:line` or heading) | Finding | Evidence | Suggested fix |
| :--- | :--- | :--- | :--- | :--- | :--- |

Quote the offending text in Evidence. End with a verdict: **ready for article-reviewer** or **back to building**, and the blocker count. Add a short list "Claims for fact-check" under the table.
