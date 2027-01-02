---
title: Sample series, first part
description: Test-only post with a table, code, alerts, links and figures with and without a long description.
status: published
date: 2026-12-01
tags:
  - fixture
tldr: A fixture that exercises every Markdown construct the site styles.
keyTakeaways:
  - Tables get column and row scopes.
---

# Sample series, first part

Intro with an [external link](https://example.com/) and `inline code`.

## Wide table

**Latency budget by tier**

| Tier | Requests per second at the ninety ninth percentile | Latency budget in milliseconds | Failure behaviour when the budget is exceeded |
| :--- | ---: | ---: | :--- |
| Interactive | 12000 | 100 | `serve-the-cached-response-and-record-a-miss` |
| Batch | 400 | 5000 | `retry-with-exponential-backoff-and-jitter` |

## Code

```ts
export const veryLongFunctionName = (input: ReadonlyArray<string>, separator = ', '): string => input.filter(Boolean).map((s) => s.trim()).join(separator);
// comment
```

```bash
echo short
```

## Alerts

> [!NOTE]
> A note.

> [!TIP]
> A tip with a [link](https://example.com/).

> [!IMPORTANT]
> Important.

> [!WARNING]
> Careful.

> [!CAUTION]
> Very careful.

> [!NOTE]
> **Sujeet's Notes**
>
> A custom title with a [link to the notes](https://notes.sujeet.pro/).

> [!WARNING]
> **Only bold text, so this stays the body.**

> [!TIP]
> **Bold lead** followed by more text in the same paragraph.

### A third level heading

- [x] Done task
- [ ] Open task

> A quote.

Footnote here.[^1]

## Figure

![Two boxes joined by an arrow](./_assets/plain.png)

![Three steps in a row](./_assets/steps.png "Each step waits for the one before")

> [!NOTE]
> **Image description**
>
> Three boxes, left to right.
>
> 1. **Collect** the request.
> 2. Check it against the [notes](https://notes.sujeet.pro/).
> 3. Store it.

[^1]: The footnote text.
