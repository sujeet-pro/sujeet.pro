# Plan: end-to-end iterations with Antigravity and OpenCode

Status: approved by owner 2027-01-02.

## Goal

Prove the setup works the way the owner uses it: short chat prompts, the agent picks the skills, and the agent does the generation (text, images, voice, cross-posts). At least 10 iterations. After each iteration the orchestrator reviews the output, improves skills, guidelines or the pipeline, and runs again. Near the end, generated files are deleted and everything is redone from scratch.

## Drivers

| Driver | Command | Notes |
| :--- | :--- | :--- |
| Antigravity CLI | `agy -p "<prompt>" --dangerously-skip-permissions --output-format json` | Reads `.agents/skills/` natively; follow-ups with `--conversation <id>`; images through its native `generate_image` |
| OpenCode + Kimi | `opencode run -m valar/moonshotai/Kimi-K3.1-Pro-fast --format json "<prompt>"` | Reads `.agents/skills/` natively; follow-ups with `--session <id>` |

A simulation guard (Antigravity hook `.agents/hooks.json`, excluded from git; OpenCode permission config) blocks commits, pushes and PRs.

## Posts

| # | Section / kind | Start | Scenario |
| :--- | :--- | :--- | :--- |
| P1 | engineering | notes page (JavaScript string length) | new post from notes, then chat edits |
| P2 | engineering | notes page (local dictation) | new post from notes, then chat edits |
| P3 | engineering or leadership | 1–2 sentences only (the default-heuristic seed), scratch slug | new post from an idea |
| P4 | life | owner's long prompt (snapshots of people, love as a decision) | agent decides one post vs two, drafts both options |
| P5 | tom or leadership | a short idea | new post, short form |

The owner may add posts to the list.

## Each iteration

1. Prompt like the owner: short, no skill names, no file paths unless natural.
2. Review text (accuracy, tone per kind, coherence, length), images (explains the topic, sizes, light/dark, alt/caption/description), voice (script, pace, QA), cross-posts (tone per piece, limits, previews), and `check`/build.
3. Record findings below; change skills, guidelines or pipeline; validate.
4. Next iteration mixes new-post and edit-via-chat prompts and alternates drivers.

## Log

| Iteration | Driver | Prompts | Findings | Changes |
| :--- | :--- | :--- | :--- | :--- |
