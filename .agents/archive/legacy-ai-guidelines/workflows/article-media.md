# Workflow: `article-media` — visuals, audio, PDF, lock hashes

Use when an article needs generated visuals, optional thumbnails/LinkedIn card, podcast audio, or branded PDF. All of it runs **locally**; CI never runs media pipelines. Read first: [../architecture.md](../architecture.md) (visibility tiers), [../commands.md](../commands.md).

**Optional local media (auto-detected):** audio (`audio/episode.mp3` or `audio/episode.mp4` + `audio/chapters.json`), PDF (`exports/<slug>.pdf`), and covers/thumbnails (`social/ai-cover*`, `social/ai-thumbnail*`, `social/thumbnail*`) are optional resources. Whenever the generated file exists on disk, the site automatically renders the corresponding player, download button, OG image, or card thumbnail; when absent, nothing is shown. You can generate audio and extra images on a weekly local batch without toggling `article.json` flags.

## Pipelines

| Pipeline | Command | When allowed | Outputs (inside `src/articles/<slug>/`) |
| :--- | :--- | :--- | :--- |
| Diagrams only | `npm run diagrams -- --slug <slug>` | **In progress or published** (evolution articles) | `diagrams/<name>-{light,dark}.webp` (no thumbnails, no social card) |
| Visuals + social cards | `npm run visuals -- --slug <slug>` | **Post-publish opt-in** (`features.thumbnails: true`) | `diagrams/<name>-{light,dark}.webp`, `social/thumbnail-{light,dark}.webp` (800×450), `social/thumbnail.png`, `social/linkedin-card.png` (1200×628, < 5 MB) |
| Standard thumbnails | `node scripts/render-standard-thumbnails.mjs --slug <slug>` | **Post-publish opt-in** (`features.thumbnails: true`; refuses drafts unless `--allow-draft` / `--force-thumbnails`) | `social/thumbnail-{light,dark}.webp`, `social/thumbnail.png`, `social/linkedin-card.png` |
| Audio | `npm run audio -- --slug <slug>` | **Post-publish opt-in** (`features.audio: true`; refuses drafts unless `--allow-draft`) | `audio/episode.mp3`, `audio/chapters.json` |
| PDF | `npm run pdf -- --slug <slug>` | **Post-publish opt-in** (`features.pdf: true`) | `exports/<slug>.pdf` |

`visuals`, `audio`, and `pdf` write `generated.lock.json` (`GeneratedLockSchema`): per artifact `pipeline`, `inputHash`, `outputHash`, `toolVersion`, `generatedAt`. Re-runs with unchanged inputs are no-ops, so `git status` stays clean (P19).

## When to run

| Change | Run |
| :--- | :--- |
| In-progress evolution diagram data changed | `npm run diagrams -- --slug <slug>` |
| Published article with `features.thumbnails: true` changed | `npm run visuals -- --slug <slug>` (evolution) or `node scripts/render-standard-thumbnails.mjs --slug <slug>` (standard) |
| Published article with `features.audio: true` and `audio/script.json` changed | `npm run audio -- --slug <slug>` |
| Published article with `features.pdf: true` and content changed | `npm run pdf -- --slug <slug>` |

Set `features.audio`, `features.pdf`, or `features.thumbnails` to `true` in `article.json` **only after** the article is published and you want to generate and commit that artifact.

## Audio

First-time machine setup: [../setup/local-audio.md](../setup/local-audio.md) (`bash scripts/setup-audio.sh`).

1. Author `audio/script.json` (`AudioScriptSchema`): podcast order, one host, `{ text, spoken? }` paragraphs, a `lexicon` for acronyms (e.g. `DynamoDB`, `P99`, `KeyValueStore`), chapters with `targetSectionId` (`evolution-ladder`, `stage-l<n>`) and optional `targetVisualId`.
2. `npm run audio -- --slug <slug>`.
3. Check the run log: `synthesizer calls`, `loudnorm pass 1 I=…`, `lock updated|unchanged`.
4. Acceptance: a second run prints `up to date … skipping` with zero synthesis calls; `ffmpeg -i audio/episode.mp3 -af ebur128 -f null - 2>&1 | rg 'I:'` reports −16 ± 1 LUFS.

**Never run `--force` casually.** Kokoro synthesis is not deterministic: forcing a re-render on a fresh clone replaces the committed MP3 with a different one. The lock skip is what protects normal runs.

## Per-stage visuals (evolution articles)

- One `diagrams/<visual>-{light,dark}.webp` per `figures[]` entry; flagship convention `stage-l<n>`.
- Render with the same SVG drawing code as `SystemTopology` `stage` mode, so static and interactive views cannot drift. Output aspect = `topology.viewBox`, matching the `ExplainerFigure` frame (CLS 0).
- The LinkedIn card for evolution articles renders the Evolution Ladder (levels, mode badges, cost bands) with title and `sujeet.pro` branding.

## Two-step Mermaid diagrams (light/dark, GitHub-compatible)

For general essays and deep-dive articles, keep architecture/flow diagrams version-controlled and crisp:

1. **Author & verify `.mmd` source:** write `diagrams/<name>.mmd` (keep node labels short; prefer clear `flowchart LR` / `TB` / `sequenceDiagram` subgraphs).
2. **Draft preview in browser:** while `phase !== 'published'`, ` ```mermaid ` fences render live in the browser (`ArticleLayout.astro` draft-only script, zero JS on published pages) matching the active light/dark theme — useful in Cloudflare Pages PR previews.
3. **Render light & dark images:** render deterministic `diagrams/<name>-light.{svg,png,webp}` and `diagrams/<name>-dark.{svg,png,webp}` locally, then **vision-check** both outputs for clipped text, overlapping edges, illegible contrast, or cramped boxes. If anything looks wrong, adjust the `.mmd` layout/direction and re-render (never rely on a photorealistic image model like Krea to draw labeled box-and-arrow diagrams).
4. **Optional editorial pass (hero / black-box graphics only):** for simplified non-text conceptual art, optionally recreate/restyle via an illustration model and run vision QA on both light and dark outputs.
5. **Reference with GitHub-compatible relative Markdown:**

```markdown
![Request flow](../diagrams/request-flow-light.png#gh-light-mode-only)
![Request flow](../diagrams/request-flow-dark.png#gh-dark-mode-only)
```

GitHub renders the matching variant natively, and Astro 7's Sätteri plugin (`src/lib/integrations/satteri-themed-media.ts`) strips the `#gh-*-mode-only` fragment so Vite optimizes the relative image and switches variants via `data-sp-scheme`. `validate.mjs` warns if a published article leaves a raw ` ```mermaid ` fence behind.

## Size budgets

| Artifact | Budget |
| :--- | :--- |
| `episode.mp3` | 64 kbps mono, 24 kHz (≈ 0.48 MB per minute) |
| `linkedin-card.png` | < 5 MB (validator error) |
| Thumbnails | 800×450 WebP light/dark + PNG fallback |

## Guardrails

- `audio/script.json`, `audio/.cache/`, `diagrams/.cache.json`, `/print-export/` are local-only; they must never reach `dist/`.
- Commit binaries + `generated.lock.json` only when the owner asks.
- Do not hand-tune chapter times to compensate for MP3 encoder priming (P21).
