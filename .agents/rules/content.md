---
trigger: glob
globs: "engineering/**/*.md, leadership/**/*.md, life/**/*.md, fiction/**/*.md, tom/**/*.md"
description: "Invariants for post and group Markdown in the content section folders."
---

# Content rules

- Content only: no site code, scripts or config in section folders.
- Plain GFM: no MDX, HTML or custom syntax.
- Posts: `<section>/<1–3 folders>/index.md`, kebab-case.
- Figures reference `./_assets/<name>.desktop.dark.<ext>`; alt and caption (the image title) required; diagrams, charts, text figures and screenshots need a `> [!NOTE]` titled `**Image description**` directly under the image (never a sidecar `.md`).
- Never hand-edit `media:`; never add unknown frontmatter keys.
- New posts are `status: draft`. Publish only when the owner says so.
- The section decides the kind: `engineering`, `leadership`, `tom` are Engineering (checked and cited); `life`, `fiction` are Life (story shape, privacy rules).
- Source every claim or label it `ASSUMPTION:`. Never invent links or numbers.
- Banned: `in conclusion`, `it's worth noting`, `robust`, `seamless`, `leverage` (verb), `delve`.

Details: [content.md](../guidelines/content.md), [writing.md](../guidelines/writing.md), [writing-engineering.md](../guidelines/writing-engineering.md), [writing-life.md](../guidelines/writing-life.md), [images.md](../guidelines/images.md).
