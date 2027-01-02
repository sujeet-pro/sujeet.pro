# Guidelines

Single source of truth for agents working in this repo. Skills in `.agents/skills/` hold the procedure and point here; rules in `.agents/rules/` hold short invariants. Which kind a section belongs to, with its voice profile and image style, is in [`../content-kinds.json`](../content-kinds.json). Pipeline system prompts are the `<!-- system-prompt -->` blocks inside these files.

| File | Covers |
| :--- | :--- |
| [workflow.md](workflow.md) | The Engineering and Life workflows, what runs where, artifact paths |
| [content.md](content.md) | Sections, nesting (max 3 levels), post folder, plain GFM, figures, frontmatter, research notes, series, drafts |
| [writing.md](writing.md) | Shared writing rules: voice, puns, coherence, readability, banned filler, accuracy, notes panel (system prompt) |
| [writing-engineering.md](writing-engineering.md) | Engineering kind (`engineering/`, `leadership/`, `tom/`): audience, shape, fact checking, citations |
| [writing-life.md](writing-life.md) | Life kind (`life/`, `fiction/`): story shape, tone, facts and advice, privacy |
| [review.md](review.md) | Review rubric, checklist, `.gen/review.md` format |
| [lessons.md](lessons.md) | Lessons log |
| [images.md](images.md) | Image kinds, exact sizes, themes, social text, series style, figures, alt text, prompt rules |
| [image-plan.md](image-plan.md) | `plan.json` schema and example (system prompt) |
| [monologue-script.md](monologue-script.md) | Audio script (system prompt), pronunciations, ElevenLabs, local voice clone |
| [llms-file.md](llms-file.md) | Per-post llms file for agents (system prompt) |
| [pipeline.md](pipeline.md) | Pipeline steps, flags, configuration, presets |
| [crosspost.md](crosspost.md) | Social copy, image mapping, platform limits, exact copies for Hashnode, Dev.to and Medium |
| [site.md](site.md) | Working on `_site/` |

Run `node .agents/pipeline/cli.mjs validate-agents` after editing anything in `.agents/`.
