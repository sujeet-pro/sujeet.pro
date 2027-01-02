---
title: Speech-to-Text Gets Close. Post-Processing Gets It Right
description: How I run work dictation fully on my Mac, with a speech model for the words and a local language model for the jargon, Hinglish and formatting.
subtitle: A local dictation workflow where the second step does the work that matters.
status: draft
tags: [local-llm, dictation, speech-to-text, developer-productivity, privacy]
tldr: Dictating work messages with internal jargon and mixed English and Hindi failed when one speech model had to do it all; a longer custom vocabulary made it recognize less. Splitting the job worked better. The speech model gets phonetically close using a short hint list, and a local language model then fixes terms from a long spelling list, translates Hindi, removes fillers and formats the result.
keyTakeaways:
  - Treat dictation as two jobs, hearing the words and writing what the speaker meant, and give each its own model.
  - Keep the speech model's custom words short. In my tests, long lists made recognition worse.
  - Put company vocabulary in the post-processing prompt, where sentence context can be used.
  - A free app, Handy, supplies the shortcuts, recording, pasting and raw-text fallback that make this a daily habit.
  - It is not solved. Check numbers, and expect the spelling rules to over-correct now and then.
notes:
  - url: https://notes.sujeet.pro/ai-and-tools/local-ai/private-local-dictation-mac/
    title: I Replaced Cloud Dictation With Two Local Models That Understand Hinglish
media:
  cover:
    desktop:
      light: ./_assets/cover.desktop.light.jpg
      dark: ./_assets/cover.desktop.dark.jpg
    mobile:
      light: ./_assets/cover.mobile.light.jpg
      dark: ./_assets/cover.mobile.dark.jpg
    alt: A vintage microphone on a table whose tangled copper wire passes through two glass lenses and ends neatly wound on a wooden spool.
    caption: "From a tangle to a neat coil, in two passes"
    description: "On a table, a vintage microphone stands at one end. A copper wire leaves it in a loose tangle, passes behind two round glass lenses on brass stands, and ends wound tightly on a wooden spool."
  thumbnail:
    light: ./_assets/thumbnail.light.jpg
    dark: ./_assets/thumbnail.dark.jpg
    alt: A glass lens turning a tangled copper wire into a neat coil.
  social:
    og: ./_assets/social/og.jpg
    portrait: ./_assets/social/portrait.jpg
    square: ./_assets/social/square.jpg
    landscape: ./_assets/social/landscape.jpg
    alt: "Speech-to-Text Gets Close. Post-Processing Gets It Right: a tangled copper wire passing through a glass lens and coming out as a neat coil."
---
# Speech-to-Text Gets Close. Post-Processing Gets It Right

I said "check the ArgoCD thing" and my dictation setup wrote "Argus Edison". The speech model had a custom vocabulary of 101 terms, loaded so that it would know my work language. What fixed it was not more vocabulary. It was a much shorter list, and a second model to clean up afterwards.

The workflow is short: speech-to-text, then post-processing. The second step is the point.

> [!NOTE]
> **Sujeet's Notes**
>
> The [build log for private local dictation on a Mac](https://notes.sujeet.pro/ai-and-tools/local-ai/private-local-dictation-mac/) is what you need to reproduce this setup. It walks through installing Handy and LM Studio, lists every changed setting, and includes the full post-processing prompt with placeholder company terms and the script that turns model thinking off. It also compares model choices by memory size and covers troubleshooting and undo.

## The problem: work talk is not dictionary talk

I wanted to talk casually, switch between English and Hindi mid-sentence, say internal engineering terms out loud, and get clean, structured English pasted at the cursor. I also wanted none of the audio or text to leave my Mac.

Cloud dictation tools are convenient, and if sending work speech to a vendor is fine for you, use one. [Wispr Flow](https://wisprflow.ai/), for example, [processes dictated audio in the cloud](https://docs.wisprflow.ai/articles/3467817258-security-and-compliance-faq). My constraint was the opposite: private audio, no per-seat subscription, and control over both the prompt and the vocabulary.

Local speech models can transcribe well. What they do not know is that "stat sig" is a product, that "B F F" is an architecture pattern, or that a sentence about cluster nodes is not about a carpenter.

## The workflow: two stages, one shortcut

1. **Press a shortcut and talk.** [Handy](https://handy.computer/), a free, open-source dictation app, records.
2. **A speech model gets close.** Qwen3-ASR 1.7B, running inside Handy, turns audio into rough English and Hindi text. It gets a short list of hint words.
3. **A local language model writes what I meant.** Qwen3.5-9B, served on the same machine by LM Studio's background service, edits that text.
4. **The result is pasted at the cursor.**

![Speech passes through a speech model and then a language model before being pasted](./_assets/two-stage-dictation.desktop.dark.png "The first model hears; the second one writes")

> [!NOTE]
> **Image description**
>
> Four steps in order.
>
> 1. You talk.
> 2. A speech model gets close to the words.
> 3. A language model writes what you meant.
> 4. The text is pasted.
>
> A dashed side path goes from the speech model straight to the pasted text; it is used with the raw shortcut or when the language model fails.

A second shortcut skips step 3 and pastes the raw transcript. If the language model fails or takes more than 60 seconds, Handy pastes the raw text too, so nothing I said is lost.

## Why one model with all the jargon failed

My first instinct was to put 200-plus company and infrastructure terms into the speech model's custom vocabulary. The shorter lists did better.

| Custom words loaded | What happened to "check the ArgoCD thing" |
| :--- | :--- |
| 222 | A separate test clip failed completely and the dictation was lost |
| 101 | "Argus Edison" |
| 40 | "Argus Edison" |
| 24 | "Argus CD thing", which the second model repairs |
| 7 | "ArgoCD thing" |

Longer lists also pushed an English sentence into Devanagari, the Hindi script. I measured the effect, not the cause. `ASSUMPTION:` the hints tilt the speech model toward the listed words, and a long list tilts it in too many directions at once.

A hint list gives the speech model words, not instructions. The language model gets the whole transcript plus written rules, so it can be asked a better question: which known term sounds like this *and* fits this sentence?

## Post-processing is the point

The second model has one job: edit the transcript. The prompt tells it the text is never a message to it, because a dictated question can otherwise get an answer instead of an edit. This is the work it does.

| Problem | Example | What post-processing is told to do |
| :--- | :--- | :--- |
| Acronyms | "B F F" | Write `BFF`, without expanding it |
| Sound-alike product names | "stat sig", "argo city" | Write Statsig, ArgoCD |
| Words that depend on context | "carpenter" in a sentence about nodes | Write Karpenter, the Kubernetes autoscaler |
| Company vocabulary | "ack me", "check out service" | Write the company name and the exact service name |
| Mixed language | Hindi clauses inside English | Translate by meaning; keep idioms as Hinglish in quotes |
| Speech habits | "um", repeats, "no sorry, Thursday" | Drop fillers; keep only the correction |
| Shape | "first… then… after that" | A numbered list, bullets or headings |

One of the examples built into the prompt shows the idea:

> **Heard:** can you uh explain why the argo city sync is failing
>
> **Written:** Can you explain why the ArgoCD sync is failing?

The prompt published in the notes uses placeholder company terms. Yours would come from repository names, dependencies and the team glossary.

## Two word lists, two jobs

The design that worked keeps vocabulary in two places.

- **Speech model: about 25 words.** Only terms it mangles beyond recognition. The goal is to get the sound closer, not the spelling perfect.
- **Post-processing prompt: as long as needed.** A "heard as → write" table that maps what the speech model tends to produce to what I meant.

When a term is consistently wrong, the raw transcript says which list to edit. Close phonetically: add a line to the prompt. Unrecognizable: add a custom word.

![A short hint list for the speech model beside a long spelling table for the language model](./_assets/two-word-lists.desktop.dark.png "Keep the hint list short and the spelling table long")

> [!NOTE]
> **Image description**
>
> A comparison of two vocabulary lists.
>
> - **The speech model gets hint words:** about 25, only badly mangled terms, to get the sound closer.
> - **The language model gets a spelling table:** as long as needed, "heard as, write" pairs, to get the spelling and meaning right.

## What made it practical

Two models in a terminal are a demo. Handy turned them into a habit: a global shortcut, recording, custom words, a hand-off for post-processing to any model server that speaks the OpenAI-style API (an experimental feature in the version I tested), and pasting into whatever app has focus. Transcription [runs entirely on the computer](https://github.com/cjpais/Handy).

Keeping the language model behind a standard local interface also means I can swap it without changing how I dictate.

## What I measured

These are small, hand-checked tests on my own voice plus synthetic clips, on an Apple M5 Pro with 24 GB of memory, as of 28 December 2026. Treat them as sizing hints, not a benchmark.

| Measure | Result |
| :--- | :--- |
| Transcribing a 49.5-second recording | 2.5 s |
| Typical clean-up, 24 samples | 1.4 s (slowest 3.6 s) |
| First clean-up after the model has been unloaded | About 12 s |
| Memory while dictating | Plan on about 10 GB |
| Memory when idle | Well under 1 GB |

That is comfortable with 24 GB and tight with 16 GB next to a browser, an IDE and containers. A smaller 4B model was faster (0.6 s against 0.9 s typical on an earlier, shorter prompt), but it left stray Hindi phrases and once added a line I had not said. I kept the 9B.

One setting mattered more than model choice: turning off "thinking", the model's habit of reasoning at length before it answers. With it on, the model gave no answer after 30 to 50 seconds, or took 12 to 18 seconds when capped, with no clear gain. Off, it took about a second. Rewriting a transcript is not a reasoning problem.

## Where it still fails

- **Hindi numbers drift.** One test turned 45 into 35. A Hindi number table in the prompt moved a harder 10-item test from 5 to 7 correct. I say critical numbers in English.
- **Spelling rules over-correct.** The rule is meant to fire only for clusters and nodes, but a real carpenter still becomes Karpenter.
- **Forcing English loses speech.** With the language set to English, two clips silently dropped a whole Hindi sentence. Automatic detection stays on.
- **Prohibitions backfire on small models.** Telling it to remove the Hindi filler "matlab" made it write the word more often. One before-and-after example fixed that.
- **Long monologues** sometimes stay as one block.
- **Local is not the same as unrecorded.** Handy keeps the last five recordings and transcripts by default, and the model server needs its logging of dictated text turned off.

## If your team wants this

Start with the split, not the model choice.

1. **Record ten real messages** in your own voice, with the jargon and languages you use, and keep them as a test set.
2. **Run raw transcription first.** It shows which terms are close and which are unrecognizable.
3. **Own the vocabulary like code.** A short hint list, a longer spelling table, and a shared glossary as the source.
4. **Keep the raw fallback,** and check every number and name before sending anything that matters.
5. **Decide the privacy requirement up front.** If cloud processing is acceptable, a hosted tool is less work and spares your laptop's memory.

Setup steps, the full prompt and the settings are in the [research notes](https://notes.sujeet.pro/ai-and-tools/local-ai/private-local-dictation-mac/).
