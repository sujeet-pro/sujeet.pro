# Plan: image candidates (chat-driven image revisions) and the `notes-panel` step

Status: approved by owner 2027-01-02. Extends [2027-01-02-media-a11y-workflow.md](2027-01-02-media-a11y-workflow.md).

## 1. Image candidates

Owner's intent: "If we want to update the cover, thumbnail or another image, I want to just say it in chat, e.g. 'article X's cover: make some changes', and it changes it. It should generate several options and keep them in `.gen/` so I can look at them and decide. Later I remove the others."

### 1.1 Flow

1. **Ask.** The owner says, in Antigravity or OpenCode: "the-default-heuristic cover: warmer light, show the door open, fewer stones". The `post-images` skill (revise branch) resolves the post and the plan image id (`cover`, `thumbnail`, `social`, a figure name).
2. **Revise the plan entry.** The agent rewrites the entry's `scene` (or `text` for social, `data`/Mermaid for figures) to apply the feedback, keeps the previous version in the candidate's record, and deletes `prompts` so they are recomposed (see `pipeline.md`). It never touches `_assets/` at this point.
3. **Generate candidates.** `node .agents/pipeline/cli.mjs images <post> --ids cover --candidates 4 [--note "warmer light, door open"]` renders N options. Nothing in `_assets/` changes.
   - Art (ComfyUI): each candidate = one seed; renders the **desktop light + desktop dark** pair (same seed) so the owner judges both themes. Mobile variants are rendered only after picking, with the same seed and prompt.
   - Social/template: each candidate = one art seed composed with the template at `og` size (other sizes after picking).
   - Figures (Mermaid/template): candidates only when the owner asks for alternatives; usually a single re-render.
   - Antigravity route: `generate_image` with the revised prompt and the current image as a reference (`image_paths`), saved to `.gen/images/candidates/<id>/incoming/<n>.<theme>.png`, then `images <post> --ids <id> --import-candidates` finalizes them into the same structure.
4. **Review.** Candidates live in `.gen/images/candidates/<id>/<candidate-id>/` (`<candidate-id>` = `c<NNN>` incrementing, never reused) with `desktop.light.jpg`, `desktop.dark.jpg`, `candidate.json` (scene, prompts, seed, renderer, note, QA results, created-at, the plan entry snapshot). A contact sheet `.gen/images/candidates/index.html` (self-contained, relative image paths, light/dark side by side, candidate id, note, QA score, current image for comparison) is regenerated after every run. `status <post>` lists pending candidates. In Antigravity the agent also shows the images in chat.
5. **Pick.** `images <post> --pick cover@c003` copies the candidate's scene/prompts/seed into `plan.json` (entry gets `seed` pinned and `pickedFrom: "c003"`), renders the remaining variants (mobile, social sizes) with that seed, runs QA, writes `_assets/`, records the lock. Then run `link`.
6. **Prune.** `images <post> --prune cover` deletes all candidates for `cover` except the picked one's `candidate.json` (kept as history, no images); `--prune` without an id prunes every image of the post. `--prune --all-candidates` removes the folder entirely.

### 1.2 Rules

- Candidates are committed on the PR branch so the owner can view them from the PR or the Cloudflare preview file browser; `post-pr` checklist: prune before merge. `check` warns when candidates exist and errors when the post is `published` and candidates remain unpruned on `main` (`check --strict`, used in CI).
- The site never serves `.gen/` (already true).
- `plan.json` may pin `seed` per entry; a pinned seed is used for attempt 1 of every variant (retries still change it).
- Candidate generation never modifies `_assets/`, frontmatter or the lock of the published image.

## 2. `notes-panel` step

The Markdown convention (GFM alert titled `**Sujeet's Notes**` after the intro, frontmatter `notes: [{url, title}]`) is defined in `.agents/guidelines/content.md` and `writing.md`.

- `node .agents/pipeline/cli.mjs notes-panel <post>`: reads frontmatter `notes`, loads each note from the local notes clone (`NOTES_DIR`, default `/Users/sujeet/workspace/notes`; URL path → `<path>.md`, `<path>/index.md` or `<path>/README.md`; fallback: fetch the URL), asks the text model (system prompt from a `<!-- system-prompt -->` block in `.agents/guidelines/writing.md` or a new `notes-panel` section) to write the 2–4 sentence panel for this post, then inserts or replaces the alert block (identified by `> [!NOTE]` followed by `> **Sujeet's Notes**`) right after the intro. Idempotent via the lock (input: post body minus the panel, notes contents, prompt, model). Honours `locked` via a frontmatter-free rule: if the panel was hand-edited after the last generation (hash mismatch with the lock's recorded output), skip with a warning unless `--force`.
- `check`: errors when `notes` is set but no panel exists, when a frontmatter note URL is not linked in the panel, or when the panel links a notes.sujeet.pro URL that is not in frontmatter.
- `run` order: after `prep`, before `llms`.

## 3. Fixes found while rendering (2027-01-02)

- **Pair QA.** Light and dark (and desktop/mobile) variants of one image must share the composition. Today a variant that fails QA is retried alone with a new seed, so a passing dark image can end up paired with a differently composed light image. Change: QA per *pair* (all variants rendered from one seed); if any variant fails, re-render the whole set with the next seed, up to `IMAGE_MAX_ATTEMPTS`. Vision QA runs on every variant of the set; the set passes only if all pass.
- **Concepts that cannot pass.** The plan AI proposed a family-emoji cover: emoji faces count as people and ruler markings as text, so it failed every attempt. `image-plan`'s system prompt (in `.agents/guidelines/image-plan.md`) must steer cover/thumbnail/social art away from human figures, faces, emoji, screens, signage, numbers and any surface that invites lettering; use objects, materials and spaces. Add a deterministic pre-check in `image-plan` that flags scenes mentioning people/faces/emoji/numbers/text/labels/signs and asks the model to revise once.
- **Vision QA noise.** The vision model lists cosmetic nits (slight blur, minor banding) as issues even when the score passes; only the hard checks (text, people, theme, scene match) and the score threshold should decide. Keep the nits in `qa.json` as notes.
