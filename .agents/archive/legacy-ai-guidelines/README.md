# AI Guidelines — single source of truth

Every Antigravity session (local or cloud/web) reads the same instructions from this folder. The `.agents/skills/` wrappers are thin pointers here; never put rules in a wrapper.

```mermaid
flowchart LR
  A[AGENTS.md<br/>repo overview + hard rules] --> R[ai-guidelines/README.md]
  AS[.agents/skills/*/SKILL.md] --> W[ai-guidelines/workflows/*.md]
  R --> RULES[architecture / voice / ux / archetypes]
  W --> RULES
  RO[roles/*.md] --> RULES
```

## Rule files (read before changing the matching area)

| File | Read when | Covers |
| :--- | :--- | :--- |
| [architecture.md](architecture.md) | Touching `src/`, `scripts/`, routes, data files | Folder map, single-folder articles, `sp-` namespacing, visibility tiers and leak rules, graph invariants, pitfalls P1–P27 |
| [voice-and-quality.md](voice-and-quality.md) | Writing any prose, UI copy, commit or PR text | Register, banned filler, citation gate, `ASSUMPTION:` labels, UI copy rules |
| [interactive-ux.md](interactive-ux.md) | Touching layouts, components, keyboard, CSS | Uniform container, `hybrid` stage layout, one keyboard dispatcher, dialogs, WCAG 2.1.4, print guard, CWV budgets |
| [archetypes-and-standards.md](archetypes-and-standards.md) | Planning or reviewing article content | Four archetypes, evolution-first thesis, "right-size each level", E1–E10, AI-era economics, Generic ↔ AWS |
| [article-authoring.md](article-authoring.md) | Drafting, outlining or reviewing articles | Staff+ audience, self-contained scope, Northloom as a proposed fictional example, evidence boundaries, phased delivery and interactive lab quality |
| [commands.md](commands.md) | Running anything | npm scripts, which exist today, dev-server rule, verify chains |
| [setup/local-audio.md](setup/local-audio.md) | Generating podcast audio | Apple-Silicon MLX + Kokoro setup, `scripts/setup-audio.sh`, troubleshooting |

## Workflows (skills)

Each workflow is exposed as an Antigravity skill in `.agents/skills/<name>/SKILL.md`.

| Skill | Workflow file | Use for |
| :--- | :--- | :--- |
| `article` | [workflows/article.md](workflows/article.md) | Starting or advancing an article through `idea → … → published`; consult the shared authoring contract and editorial queue |
| `article-prototype` | [workflows/article-prototype.md](workflows/article-prototype.md) | Standalone `prototypes/vN.html` previews, multi-variant layout switchers |
| `article-media` | [workflows/article-media.md](workflows/article-media.md) | Visuals, per-stage WebPs, audio, PDF, lock hashes |
| `article-social` | [workflows/article-social.md](workflows/article-social.md) | LinkedIn copy + `linkedin.json`, `llms-notes.md` |
| `blog-sync` | [workflows/blog-sync.md](workflows/blog-sync.md) | Check & refresh companion files (frontmatter, monologue, cross-posts, diagrams, stale PDF/audio flags) after editing an article |
| `article-qa` | [workflows/article-qa.md](workflows/article-qa.md) | Real-Chromium QA pass before review/publish |
| `article-cover` | [workflows/article-cover.md](workflows/article-cover.md) | Local AI cover (1200×628) + thumbnail (800×450): `cover-prompts.json`, `ai-image` renders, not wired into the site |

## Roles (subagents)

Each role is documented below for Antigravity subagent delegation.

| Agent | Role file | Scope |
| :--- | :--- | :--- |
| `article-researcher` | [roles/article-researcher.md](roles/article-researcher.md) | Read-only + web; primary sources only; returns a cited fact table |
| `article-builder` | [roles/article-builder.md](roles/article-builder.md) | Implements MDX, React islands, data files, media runs |
| `article-reviewer` | [roles/article-reviewer.md](roles/article-reviewer.md) | Adversarial fact-check, anti-slop, right-size-each-level checklist, QA audit |
| `article-self-review` | [roles/article-self-review.md](roles/article-self-review.md) | First-pass review in Antigravity (optional offline fallback: `npm run review:local`): voice, structure, consistency, claims to fact-check; reports only |

## Deeper references (not duplicated here)

| Doc | Purpose |
| :--- | :--- |
| `docs/implementation-plan.md` | Canonical build plan: status tracker (§1), decisions (§2), contracts (§4), file map (§5), pitfalls (§6), stages (§8), publish gate (§11) |
| `docs/post-publish-media-pipeline-requirements.md` | Requirements (not built yet) for the post-publish images, audio and PDF pipelines and their orchestrator |
| `docs/preview-guide.md` | How to open and smoke-test `prototypes/v1.html` and `v2.html` |
| `docs/plans/interactive-articles-platform.md` | Master product plan (requirements, editorial thesis, key decisions) |
| `sp.config.ts` | Runtime config: shortcuts, audio, PDF, `layout` (owner pick `hybrid`) |

## Maintaining this setup

- Edit content **here**, never in `.agents/skills/` wrappers.
- Adding a workflow: create `workflows/<name>.md`, add its wrapper (`.agents/skills/<name>/SKILL.md`) pointing at it, add a row above.
- Adding a role: create `roles/<name>.md`, add a row above.
- Run `npm run validate:agents` after any change; CI runs it too.
