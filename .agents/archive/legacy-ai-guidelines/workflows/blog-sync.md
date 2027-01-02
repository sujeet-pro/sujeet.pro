# Workflow: `blog-sync` — keep companion artifacts in sync

Run whenever an entry under `engineering/<slug>/index.md` (or `index.mdx`) is created or edited. The goal is zero silent drift across metadata, reading scripts, cross-posts, diagrams, and optional binaries.

## Dependency checklist

| What changed in `index.md` | What to check / update | Where |
| :--- | :--- | :--- |
| Prose, structure, claims, or numbers | Update `updatedAt`, bump `version` for substantive edits, adjust `readingMinutes`, verify `tldr` and `keyTakeaways` still match the body | Cloud (Antigravity Web, same PR) |
| Any narrative or factual edit (when `monologue.md` or `audio/script.json` exists) | Rewrite affected spoken sections so the monologue matches current claims, examples, and tone (never copy raw Markdown tables) | Cloud (same PR) |
| Extra non-obvious context changed (when `llms-notes.md` exists) | Update `llms-notes.md` (`/engineering/<slug>/llms-full.txt` rebuilds automatically) | Cloud (same PR) |
| Published article updated (when `social.md` / `social/linkedin.md` exists) | Refresh key hooks and confirm canonical URLs point to `https://sujeet.pro/engineering/<slug>/` | Cloud (same PR) |
| Inline ` ```mermaid ` or `diagrams/*.mmd` changed | Re-check diagram syntax and layout; re-render light/dark static images if committed (otherwise draft browser preview updates live) | Cloud (same PR) |
| Title, subtitle, or core metaphor changed | Update `social/cover-prompts.json` and ask the owner before overwriting an approved `cover.png` / `thumbnail.png` | Cloud / optional local |
| PDF binary exists (`exports/<slug>.pdf`) | Mark stale in the PR summary (or regenerate via CI / local `npm run pdf`). Prefer clean browser print CSS when no static PDF is needed | CI / optional local |
| Audio binary exists (`audio/episode.mp3` or `.mp4`) | **Never delete or overwrite silently.** Warn clearly in the PR summary that audio predates the current `version` and needs a local weekly re-run | Local (optional) |
| `noteSource` linked | Check `notes.sujeet.pro/<path>` matches the note's published path and claims stay verified | Cloud (same PR) |

## Cross-post canonical URLs (Hashnode & Dev.to)

Always keep **`https://sujeet.pro/engineering/<slug>/`** as the canonical home:

- **Hashnode (`sujeet-pro.hashnode.dev`):** set **Canonical URL** to `https://sujeet.pro/engineering/<slug>/` (do not map a custom subdomain to Hashnode).
- **Dev.to (`dev.to/sujeetpro`):** set `canonical_url: https://sujeet.pro/engineering/<slug>/` in frontmatter.

## Output summary

End every `blog-sync` run with a short table listing each companion checked (`updated`, `already in sync`, `not present`, or `needs local re-render`).
