---
name: engineering-write
description: >-
  Writes or rewrites the body and frontmatter of an Engineering post (engineering/, leadership/ and tom/ index.md
  files): a professional, sourced, 5 to 10 minute article for Staff, Principal, Director and VP readers in plain
  GitHub Flavored Markdown, with figures, the notes panel, section folders and drafts. Don't use for life or fiction
  posts (use life-write), source gathering (use engineering-research), critique of a finished draft (use
  engineering-review), rendering images (use post-images) or group and series README files (use series).
---

# engineering-write

Read first: [writing.md](../../guidelines/writing.md), [writing-engineering.md](../../guidelines/writing-engineering.md), [content.md](../../guidelines/content.md), [lessons.md](../../guidelines/lessons.md).

## Decide

```text
Source?
├─ .gen/research.md exists → write from it
├─ Notes pages             → run engineering-research first, then condense; set `notes`, write the panel
└─ Only a topic            → run engineering-research first
Change size?
├─ Fix or small edit → edit in place, set `updated`; new claims go into research.md
└─ New or restructure → full steps
```

## Steps

1. Pick the folder: `<section>/<0–2 groups>/<kebab-slug>/` (max 3 levels including the post).
2. Outline first: the one point, then one sentence per `##` section. It must read as an argument ([writing.md](../../guidelines/writing.md#one-point-one-argument)).
3. Write `index.md`: [frontmatter](../../guidelines/content.md#post-frontmatter) with `status: draft` and no `media:`, then `# <title>`, then the body. Each section's first sentence states its point.
4. Keep it 1,100–2,200 words. Core ideas only; no implementation detail.
5. Link sources inline for every number, limit, quote and price.
6. Plan 2–4 simplified figures ([Figures](#figures)).
7. If the post drew on notes pages, write or refresh the **Sujeet's Notes** panel ([Notes panel](#notes-panel)).
8. Count body words, then run `engineering-review`: `awk 'f>=2; /^---$/{f++}' <post>/index.md | tr -d '|' | wc -w`

## Notes panel

A `> [!NOTE]` alert titled **Sujeet's Notes**, after the intro and before the first `##` ([format](../../guidelines/content.md#research-notes), [rules](../../guidelines/writing.md#the-sujeets-notes-panel)). Read each note in full first. Link every `notes` entry, and list every linked note in `notes`.

Locally, `node .agents/pipeline/cli.mjs notes-panel <post>` writes it (`--dry-run` to preview). Review what it wrote against the notes.

## Figures

```markdown
![Request passes through gateway, cache, then database](./_assets/request-flow.desktop.dark.png "A cache hit never reaches the database")
```

- File names, alt, caption, description: [content.md](../../guidelines/content.md#figures). Simplification: [images.md](../../guidelines/images.md#figures).
- Under each image line, add the **Image description** note ([content.md](../../guidelines/content.md#figures)).
- The build fails on a missing image, so add the Markdown line only once its `desktop.dark` file exists. Until then keep it in `.gen/images/figures.md`, one `## <name>` section per figure: renderer, the exact Markdown line, placement (heading), alt, caption, description, and `data` for template figures ([schema](../../guidelines/image-plan.md#schema)).
- Diagrams: `.gen/diagrams/<name>.mmd` (and `<name>.mobile.mmd` if the automatic top-down version would not read well). No Mermaid fences in `index.md`.
