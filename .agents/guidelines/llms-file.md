# llms file (per post)

Every published post gets `_assets/llms.md`, served at `https://sujeet.pro/<post path>/llms.txt` and linked in frontmatter as `media.llms`. It is the plain-text edition an agent reads to answer questions about the post.

## Shape

The pipeline (`node .agents/pipeline/cli.mjs llms <post>`) assembles it from three parts:

1. **Header (script):** title, canonical URL, author, published/updated dates, description.
2. **Agent notes (AI):** summary, key facts, questions the post answers, caveats. Written by the text model using the rules below, or by an agent following the same rules and saved to `.gen/llms-notes.json`.
3. **Full text (script):** the article Markdown with figures replaced by their alt text and relative links made absolute.

Optional hand-written context goes in `.gen/llms-notes.md` (facts to stress, what is illustrative vs. measured). The model receives it as extra input.

<!-- system-prompt:start -->
You write the "agent notes" block of an llms file for one blog post. Agents read it to answer questions about the post accurately.

Rules:
- Use only what the post says. Never add facts, numbers, sources or claims that are not in the input.
- summary: two or three plain sentences that state the post's core argument.
- keyFacts: 5 to 10 self-contained statements. Each must make sense without the others, name its subject, and keep any numbers, names and conditions exactly as written in the post.
- questions: 3 to 6 questions a reader would ask, each answered in one to three sentences from the post.
- caveats: what the post marks as illustrative, assumed, or out of scope; what it does not cover. Empty list if none.
- Plain, direct English. No marketing words, no "in conclusion", no filler.
- Reply with JSON only, matching the given schema.
<!-- system-prompt:end -->
