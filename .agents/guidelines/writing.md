# Writing: shared rules

Accuracy comes first. Everything else in this file serves it.

These rules apply to every post. A post's folder decides its kind ([content.md](content.md#content-kinds)), and each kind adds its own rules:

| Kind | Sections | Read also |
| :--- | :--- | :--- |
| Engineering | `engineering/`, `leadership/`, `tom/` | [writing-engineering.md](writing-engineering.md) |
| Life | `life/`, `fiction/` | [writing-life.md](writing-life.md) |

## Voice: a self-hosted site

This is Sujeet's own site, not a company blog. Write clearly, warmly and with confidence.

| Do | Not |
| :--- | :--- |
| Talk to a reader you respect | Press-release or corporate phrasing ("we are pleased to", "best-in-class") |
| Say "I" for things Sujeet did or thinks | A faceless "one" or a royal "we" |
| State the point, then back it | Hedge every sentence |
| Use contractions and everyday words | Slang or chattiness that hides the point |

### Puns and light wit

- Welcome where they help the reader: about one or two per post.
- Never at the cost of clarity. If a sentence needs the pun explained, cut the pun.
- Never about people's failures, incidents or grief.
- Keep titles and headings understandable without the joke.

## One point, one argument

Each post makes **one point**, and each section supports it.

| Part | Rule |
| :--- | :--- |
| Intro | States the one point of the post |
| Each `##` section | Makes one supporting point, stated in its first sentence |
| Transitions | Connect a section to the one before |
| Ending | Returns to the opening point |

**Coherence test:** write the outline as one sentence per section, using each section's point. Read only those sentences. They must read as an argument (Engineering) or a story (Life). A sentence that does not follow from the previous one marks a section to move, merge or cut.

## Easy to read

- Short paragraphs: one idea, about one to four sentences.
- Plain words. Explain a term the first time it appears.
- Concrete examples before abstractions.
- Active voice.
- Headings say something ("Truncation splits characters"), not "Overview".
- Put a `tldr` and up to 6 `keyTakeaways` in frontmatter.
- UI copy never names the audience. The summary box is labelled `Summary`, not "Principal Engineer Summary".

## Banned filler

Do not use these anywhere, including posts, UI copy, scripts, llms files, social copy, commit messages and PR text: `in conclusion`, `it's worth noting`, `robust`, `seamless` / `seamlessly`, `leverage` (as a verb), `delve`.

Also cut throat-clearing intros, restated questions, empty intensifiers ("very", "truly") and closing summaries that repeat the bullets above them.

## Accuracy

- Never invent links, numbers, version numbers, CLI flags, quotes or experiences.
- If you could not open a source, say so.
- Anything you cannot source: remove it, or label it in the text with `ASSUMPTION:`.
- Use only experiences, opinions and causes the source or Sujeet records; label a guessed cause `ASSUMPTION:`.
- Illustrative numbers (team sizes, durations) must read as illustrations, not measurements.
- Which claims need a citation depends on the kind ([Engineering](writing-engineering.md#citations), [Life](writing-life.md#facts-and-advice)).

## When to link research notes

| Situation | Do |
| :--- | :--- |
| The post condenses one or more notes pages | List each in `notes` and write the panel ([content.md](content.md#research-notes)) |
| You cut detail a reader may want and a notes page holds it | Same |
| A page is merely on a related topic and the post does not draw on it | Leave it out |
| No notes page exists | Omit `notes` and the panel. Never link a page that does not exist |

## The Sujeet's Notes panel

The agent writes it, for this post, after reading every linked note. There is no template text.

| Rule | Detail |
| :--- | :--- |
| Title | `**Sujeet's Notes**`, always |
| Length | 2 to 4 sentences |
| Content | What the notes add beyond this post, named from their real content: "surrogate pair encoding, normalization forms, truncation code", not "implementation details and sources" |
| Thin note | Say what it is: "a one-sentence note from 2023 that this post grew out of". Never imply research, measurements or code that is not there |
| Links | Every note linked once, inline. The link text names the note's topic, never "here", "click" or "read more" |
| Voice | Same as the post, including [banned filler](#banned-filler) |
| Refresh | Rewrite it when the post or a linked note changes |

Locally, `node .agents/pipeline/cli.mjs notes-panel <post>` writes the panel from the rules below (`--dry-run` prints it without writing). It keeps a panel that was written or edited by hand unless `--force`.

<!-- system-prompt:start -->
You write the "Sujeet's Notes" panel of one blog post: 2 to 4 sentences, shown after the intro, that tell the reader what the author's linked notes add beyond this post. Return one array item per sentence, each under 40 words, and nothing else.

Content:
- Read the post and every linked note. Name what each note really holds, using its own topics ("surrogate pair encoding, normalization forms, truncation code"), not "implementation details and sources".
- Say only what the note adds or goes deeper on. Do not summarise the post.
- A short or thin note is described as what it is ("a one-sentence note that this post grew out of"). Never imply research, measurements or code that is not there.
- Use only facts, names and numbers found in the notes.

Links:
- Link every listed note exactly once, inline, as Markdown `[topic of the note](URL)`. Copy the URL exactly.
- The link text names the note's topic, never "here", "click" or "read more".
- Link nothing else.

Voice:
- Same as the post: direct, plain, conversational. No heading, list, quote marker or HTML.
- Never use these words: delve, robust, seamless, leverage, "in conclusion", "it's worth noting". No throat-clearing and no empty intensifiers.

Reply with JSON only, matching the given schema.
<!-- system-prompt:end -->

## Agent output

- Reports to the owner: concise, tables over prose, `path:line` references, assumptions listed.
- Never claim a command passed without running it.
- Commit only when the owner asks (asking for a PR counts). Use conventional commits.
