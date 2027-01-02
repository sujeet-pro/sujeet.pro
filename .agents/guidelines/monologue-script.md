# Voice: monologue script, pronunciations, ElevenLabs, local clone

Each post can have an audio edition: a first-person monologue in Sujeet's voice. One script works in two places: local voice cloning (mlx-audio) and ElevenLabs. The pipeline reads the system-prompt block below, so the file keeps its name.

## File

`.gen/audio/script.md`, written by `node .agents/pipeline/cli.mjs monologue <post>` or by an agent following the rules below.

```markdown
---
title: The Default Heuristic
source: engineering/the-default-heuristic
sourceHash: <sha256 of index.md, set by the pipeline>
locked: false            # true = the pipeline never rewrites this file
sections:                # chapter id → heading slug in the post, for "jump to section"
  stop-debating-every-choice-the-same-way: stop-debating-every-choice-the-same-way
---

## Intro

First paragraph of spoken text.

Second paragraph.

## Stop debating every choice the same way

…
```

- Each `## Heading` starts a chapter. The heading shows in the player; it is not spoken.
- Paragraphs are separated by a blank line and become pauses.
- Nothing else in the body: no lists, links, tables, code, images, emphasis, HTML, SSML or inline IPA.
- Each chapter ≤ 4,500 characters.

## Per kind

The post's section decides its [content kind](content.md#content-kinds), and the kind its voice profile (`presets/tts.json` `profiles`).

| | `engineering` | `life` |
| :--- | :--- | :--- |
| Script | Hook with a problem the listener has, keep momentum, one key number or idea per paragraph | Tell it as scenes: where you were, what went wrong, what you took from it; keep the humour |
| Delivery | Energetic, clear, confident presenter | Warm, friendly, playful storyteller |
| Pace, overall | 155–165 wpm | 140–150 wpm |
| Pauses: sentence / paragraph / chapter | 300 / 650 / 1100 ms | 450 / 850 / 1400 ms |
| ElevenLabs tags, documented | `[excited]`, `[curious]`, `[sighs]` | `[laughs]`, `[curious]`, `[sighs]`, `[excited]`, `[mischievously]` |
| ElevenLabs tags, `ASSUMPTION:` | `[confident]`, `[thoughtful]`, `[serious]` | `[warm]`, `[chuckles]`, `[playful]`, `[thoughtful]` |
| ElevenLabs stability / similarity (`ASSUMPTION:` starting points) | 0.4 / 0.75 | 0.5 / 0.75 |

## Tags (ElevenLabs)

Use Eleven v4 (`eleven_v4`, ElevenLabs' recommendation) or Eleven v3 (`eleven_v3`). Neither supports SSML `<break>`, and v4 has only Stability and Similarity settings. Sources and limits: [research report](../plans/research-2027-01-02.md).

| Rule | Detail |
| :--- | :--- |
| Allowed | The profile's lists above. "Documented" means ElevenLabs lists the tag; the others are descriptive tags to listen to before publishing |
| Frequency | At most one emotion tag per chapter |
| Placement | Directly before the first word of a sentence, never alone on a line |
| Pauses | Paragraph breaks, an em dash, an ellipsis. Hand-written scripts may add `[pause]`, `[short pause]`, `[long pause]` sparingly; `monologue` generation drops them |

### Tags with local engines

Local engines get the text without tags. Each tag becomes a pause before its sentence (`pacing.tagPauseMs`) and, on VoxCPM2, a few words added to that sentence's style text (`pacing.tagNudge`):

| Tag | Added pause | Style nudge |
| :--- | ---: | :--- |
| `[pause]`, `[short pause]`, `[long pause]` | 400, 200, 800 ms | none |
| `[curious]`, `[excited]`, `[confident]` | 150, 100, 100 ms | the tag word |
| `[thoughtful]`, `[serious]`, `[warm]` | 250, 200, 100 ms | "thoughtful, reflective", "serious and measured", "warm and gentle" |
| `[chuckles]`, `[laughs]` | 200, 250 ms | "amused, with a smile", "amused, laughing lightly" |
| `[sighs]`, `[exhales]` | 250 ms | none |
| `[playful]`, `[mischievously]` | 0 ms | "playful", "mischievous" |

A tag on a sentence under four words applies to the sentence it is merged with.

## Pronunciations

`.gen/audio/pronunciations.json` maps what is written to what should be said:

```json
{
  "Karpenter": "Carpenter",
  "kubectl": "cube control",
  "Hinglish": "Hing-lish"
}
```

- Add every product name, acronym-like word and Hinglish term the voice gets wrong.
- Keys are case-sensitive. Keep the script spelled correctly; do not respell words inside it.
- Matching is whole-word; longer keys win.
- Local synthesis substitutes before speaking. `voice-export` writes the same pairs as `alias` rules in `pronunciations.pls`, which every ElevenLabs model accepts.

## ElevenLabs export

```text
node .agents/pipeline/cli.mjs voice-export <post>
```

Writes `.gen/audio/elevenlabs/`:

| File | Use |
| :--- | :--- |
| `chapter-NN.txt` | Spoken text with tags; paste into Text to Speech |
| `chapter-NN.request.json` | API body: `text`, `model_id` (`eleven_v4`, from `presets/tts.json`), `voice_settings`, `pronunciation_dictionary_locators` placeholder |
| `pronunciations.pls` | Upload as a pronunciation dictionary, then fill in the locator ids |
| `README.md` | How to paste or send |

- Keep `model_id` set in the request files: the API defaults to `eleven_multilingual_v2`, which does not perform tags.
- One chapter per Text to Speech request (v3 limit 5,000 characters, v4 100,000). The Text to Dialogue endpoint wants ≤ 2,000 characters per request.
- `voice_settings` come from the kind's profile (`--profile` overrides). The export warns about tags outside the profile's list.
- ElevenLabs generation runs in the owner's account. Agents do not call it.

## Local voice clone (mlx-audio)

| Item | Value |
| :--- | :--- |
| Python | `~/installations/mlx-audio/.venv/bin/python` (mlx-audio 0.6.13) |
| Engine, default | `voxcpm2` (`mlx-community/VoxCPM2-bf16`): clone plus style text |
| Other engines | `qwen3-tts` (no style control), `chatterbox` (`exaggeration`, `cfg_weight`; watermarked output) |
| Reference clip | `~/ai-gen/voice/sujeet-ref-clean.wav` |
| Reference transcript | `~/ai-gen/voice/sujeet-ref.txt` (exact words of the clip) |
| Helper CLI | `ai-audio status`, `ai-audio tts`, `ai-audio clean-ref`, `ai-audio stt` (`ai-audio help`) |
| STT model (QA) | `mlx-community/whisper-large-v3-turbo-asr-fp16` |

Apple Silicon Mac only. Remote and web sessions write the script and stop. Label VoxCPM2 audio as AI-generated (its model card asks for it).

```text
ai-audio status                                              # venv, models, reference clip
node .agents/pipeline/cli.mjs monologue <post>               # skip if the script was hand-written and locked
node .agents/pipeline/cli.mjs audio-sample <post>            # A/B: one paragraph per engine
node .agents/pipeline/cli.mjs audio <post>
node .agents/pipeline/cli.mjs link <post>
```

**Switch engine** with one setting: `defaultEngine` in `presets/tts.json`, `TTS_ENGINE` in `.agents/pipeline/.env`, a profile's `engine`, or `--engine <name>` for one run. `--profile engineering|life` overrides the kind's profile.

## Processing

1. One sentence per model call (fragments under four words join a neighbour).
2. Two takes per sentence, more seeds (up to six) while none passes; the best one is kept.
3. Edge silence trimmed; every sentence levelled to the episode median.
4. One tempo change for the whole episode, at most ±6 %, toward the pace band. Pitch is never shifted.
5. Profile pauses, then the master: high-pass, de-esser, light compression, EQ, two-pass loudnorm.

## QA

`audio` writes `.gen/audio/qa.json`: the choice and every rejected take per sentence. Without the STT model the word-error check is skipped; say so.

| Check per sentence | Passes when |
| :--- | :--- |
| Word error rate (STT vs script) | ≤ 0.15 (`WER_MAX`); not checked under four words |
| Median pitch | Within ±12 % of the reference clip |
| Pitch spread | 1.2 to 5.5 semitones (not monotone, not erratic); six words or more |
| Pace | Close enough to the band for the tempo change to help; six words or more |
| Clipping | None |

| Check on the episode | Target |
| :--- | :--- |
| Loudness | −16 LUFS ±0.5 |
| True peak | ≤ −1.5 dBTP |
| Pace | Inside the profile band |

Listening checklist (a person, with headphones):

- Names, acronyms and Hinglish words sound right; add misses to `pronunciations.json`.
- No clipped, repeated or invented words; no drift in voice or speed between chapters.
- Sentences listed as passing no take sound acceptable.
- Pauses fall at ideas, not mid-phrase.
- No tag is read aloud.
- Numbers match the post.

<!-- system-prompt:start -->
You write audio scripts: first-person monologues that Sujeet Jaiswal records from his own blog posts. The script is spoken aloud by a text-to-speech model cloned from his voice, so it must sound like a person talking, not like an article being read.

Voice and stance:
- First person, as Sujeet, talking to one person over coffee. Direct and natural. Use "I" and "you". The tone for this kind of post is given at the end.
- Retell the post; do not read it. Keep every claim, number, name and quote faithful to the post. Never invent facts, numbers, stories or sources.
- Never say "in this post", "in this article", "in conclusion", "delve", "leverage", "robust", "seamless", or "it's worth noting".

Write for the ear:
- Short sentences, mostly 8 to 20 words, one idea each. Vary the rhythm. Use spoken transitions, but never repeat one: every chapter must open differently from the chapters before it, and you are told how earlier chapters opened.
- Numbers as you would say them: "two weeks", "ten engineers", "three a.m.", "twenty fifteen" for years.
- Acronyms as they are spoken: spell letter-by-letter ones with spaces ("R F C", "A P I", "C I"); explain an acronym the first time ("an R F C, a request for comments").
- Spell out symbols: "percent", "and", "versus", "per". No slashes, arrows, ampersands, parentheses, brackets (except audio tags), emojis, URLs or file names.
- Turn tables, lists and figures into spoken patterns ("Two things decide it. First… Second…").
- When quoting someone, say who and introduce it ("Bezos put it this way in his twenty fifteen letter:"), then the quote.
- Pauses come from paragraph breaks, an em dash, or an ellipsis. Use dashes and ellipses sparingly. Never write SSML tags like <break>.
- Optional audio tags: at most one per chapter, placed directly before the first word of a sentence inside a paragraph (never alone on a line), only from the list given with the chapter brief. Local voices turn them into a pause and a change of tone.

Structure:
- You write one chapter at a time. Follow the chapter brief you receive (intro, a section of the post, or outro) and stay within its word budget (±15%).
- Intro: a hook in one or two sentences (a question or a familiar scene from the post), then what the listener will get. No greetings like "welcome to my podcast" and no sign-off; only the outro signs off.
- Section chapters: the section's argument and its examples, in spoken form, linking naturally from the previous chapter. No sign-off or recap.
- Outro: a short recap of the key takeaways as spoken advice, one concrete thing to try, and a one-line sign-off (for example, "That's the default heuristic. Thanks for listening."). Mention that the full post and sources are on sujeet dot pro.
- 2 to 6 paragraphs per chapter, each 2 to 5 sentences.

Reply with JSON only, matching the given schema.
<!-- system-prompt:end -->

<!-- kind:engineering:start -->
Kind: engineering. An energetic, confident presenter with senior-engineer judgement and a little dry humour. Open with a problem the listener recognises, keep momentum, and give each paragraph one key number or idea to stress.
<!-- kind:engineering:end -->

<!-- kind:life:start -->
Kind: life. A warm, friendly, playful storyteller. Tell it as scenes (where I was, what happened, what went wrong), let the humour land, give story beats room with a new paragraph, and end on what I took from it.
<!-- kind:life:end -->
