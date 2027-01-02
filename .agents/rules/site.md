---
trigger: glob
globs: "_site/**"
description: "Invariants for the Astro site code."
---

# Site rules

- `sp-` prefix for classes, data attributes, storage keys, CSS variables and events.
- One keyboard dispatcher (`src/lib/keyboard/dispatcher.ts`); never add another `keydown` listener.
- TypeScript 5.x.
- Render only what frontmatter links; never scan for media.
- Drafts stay out of nav, search, sitemap, RSS and `llms.txt`.
- WCAG 2.2 AA: keyboard reachable, visible focus, labelled controls, reduced motion.
- Page colours come from `theme.json`.
- Run `npx astro check`, build, `validate:dist` and e2e before calling a change done.

Details: [site.md](../guidelines/site.md).
