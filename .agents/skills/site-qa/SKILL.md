---
name: site-qa
description: >-
  Changes and tests the Astro site in _site/: build, astro check, dist validation, Playwright e2e, accessibility
  (WCAG 2.2 AA, axe, keyboard), themes, responsive figures, series pages, drafts not leaked, Cloudflare Pages.
  Don't use for post text (use engineering-write or life-write) or for generating media (use post-images, post-voice or post-media).
---

# site-qa

## Decide

```text
├─ Code change          → read site.md, edit, full QA chain
├─ Pre-merge check only → QA chain
└─ Accessibility issue  → reproduce with keyboard and axe test, fix, add a test
```

Read [site.md](../../guidelines/site.md).

## QA chain (in `_site/`)

```text
npx astro check && npm run build && npm run validate:dist && npm run test:e2e
```

Dev server only in the background: `npx astro dev --background`, stop it with `npx astro dev stop`.

## By hand, in a real browser

| Area | Check |
| :--- | :--- |
| Themes | Light, dark, system; figures and covers switch with no double download |
| Mobile | 390 px viewport; mobile figure variants load |
| Keyboard | Tab through: visible focus, logical order, not hidden by header or audio bar; palette, shortcuts, audio player; Escape closes overlays |
| Screen reader | One `h1`, alt text, figure captions numbered, "Image description" button (hover, focus, click, Esc) and viewer zoom, labelled controls |
| Content | Sujeet's Notes alert, series "Part n of m", drafts `noindex` and absent from nav, search, sitemap, RSS, `llms.txt` |
| Media | Audio, transcript, PDF links on a post that has them |

Report what you ran and what you did not.
