---
trigger: glob
globs: ".agents/pipeline/**"
description: "Invariants for the content pipeline code."
---

# Pipeline rules

- Steps are idempotent: record input hashes in `.gen/lock.json` and skip when unchanged.
- Never overwrite a file marked `locked: true`.
- Write only inside the post or group folder being processed.
- Authoring rules and system prompts live in `.agents/guidelines/`, not in code.
- Local only: no media steps in CI; no model download without the owner's consent.
- Page colours come from `_site/theme.json`.

Details: [pipeline.md](../guidelines/pipeline.md).
