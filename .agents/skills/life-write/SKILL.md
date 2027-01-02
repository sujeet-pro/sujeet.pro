---
name: life-write
description: >-
  Writes or rewrites the body and frontmatter of a Life post (life/ and fiction/ index.md files): a friendly,
  informal, first-person story of 4 to 8 minutes in plain GitHub Flavored Markdown that follows the story shape and
  privacy rules. Don't use for engineering, leadership or tom posts (use engineering-write), for the interview and
  outline of a new story (use life-post), critique of a finished draft (use life-review), rendering images (use
  post-images) or group and series README files (use series).
---

# life-write

Read first: [writing.md](../../guidelines/writing.md), [writing-life.md](../../guidelines/writing-life.md), [content.md](../../guidelines/content.md), [lessons.md](../../guidelines/lessons.md).

## Decide

```text
Source?
├─ .gen/story.md with an approved outline → write from it
├─ Notes or a draft from the owner        → outline first (life-post step 2)
└─ Only a topic                           → run life-post (interview)
Change size?
├─ Fix or small edit → edit in place, set `updated`
└─ New or restructure → full steps
```

## Steps

1. Folder: `<life|fiction>/<0–2 groups>/<kebab-slug>/`.
2. Write `index.md`: [frontmatter](../../guidelines/content.md#post-frontmatter) with `status: draft` and no `media:`, then `# <title>`, then the story.
3. Open in the scene. No preamble.
4. Follow the beats: scene, tension, turn, what I took from it. Headings in the story's own words; each section's first sentence carries its point.
5. Keep it 900–1,800 words: `awk 'f>=2; /^---$/{f++}' <post>/index.md | tr -d '|' | wc -w`
6. Check facts that can be checked; cite advice on health, money or safety ([facts](../../guidelines/writing-life.md#facts-and-advice)).
7. Apply the [privacy rules](../../guidelines/writing-life.md#privacy-rules) to text, alt text, captions and image descriptions. Every figure has alt and caption; an **Image description** note only where [content.md](../../guidelines/content.md#figures) calls for one.
8. Run `life-review`.

## Writing prompt

Use this when drafting:

```text
Tell this story in first person, as Sujeet would tell it to a friend: warm, informal, specific.
Open inside the moment. Use only the events, words and feelings in the notes; where one is missing, ask.
One point. Each section moves the story towards it. End by returning to the opening scene.
Light humour, never at someone else's expense. No lecture. People by role unless the notes approve a name.
```

A post that draws on notes.sujeet.pro pages sets `notes` and carries the panel ([content.md](../../guidelines/content.md#research-notes)).
