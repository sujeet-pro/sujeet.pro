---
name: post-voice
description: >-
  Writes the first-person audio monologue for a sujeet.pro post with ElevenLabs audio tags and pronunciations,
  exports it for ElevenLabs, and generates the audio locally with Sujeet's cloned voice through mlx-audio, with
  transcript and loudness QA. Covers podcast, narration, TTS, voice clone, script.md and PLS lexicon requests.
  Don't use for article text (use engineering-write or life-write), social copy (use post-crosspost) or non-audio pipeline steps
  (use post-media).
---

# post-voice

**Per kind:** delivery follows the `voiceProfile` of the post's kind ([content-kinds.json](../../content-kinds.json)): `engineering` (energetic presenter, hook with a problem, 155–165 wpm) or `life` (warm storyteller, scenes and humour, 140–150 wpm). Tone, tags and pauses: [monologue-script.md](../../guidelines/monologue-script.md#per-kind); settings: `presets/tts.json`.

## Decide

```text
Where am I running?
├─ Web / remote / no Apple Silicon → steps 1–3, list local commands as pending
└─ Owner's Mac                     → steps 1–5
Which output?
├─ ElevenLabs only → 1, 2, 3
└─ Site audio      → 1, 2, 4, 5
```

## 1. Script: `.gen/audio/script.md`

Follow [monologue-script.md](../../guidelines/monologue-script.md); the system-prompt block is the writing rules.

- Frontmatter: `title`, `source`, `locked: true`, `sections`.
- `## Chapter` headings, plain paragraphs, each chapter ≤ 4,500 characters.
- About 0.9 spoken words per article word, 150 words per minute.
- Tags: at most one per chapter from the profile's list, before the first word of a sentence. `[pause]` sparingly. No SSML, no inline IPA.
- Local model alternative: `node .agents/pipeline/cli.mjs monologue <post>`.

## 2. Pronunciations: `.gen/audio/pronunciations.json`

```json
{ "Karpenter": "Carpenter", "kubectl": "cube control" }
```

Scan the script for product names, jargon, acronym-like words and Hinglish. Case-sensitive. Keep the script spelled correctly.

## 3. ElevenLabs

```text
node .agents/pipeline/cli.mjs voice-export <post>
```

Writes `.gen/audio/elevenlabs/` (`chapter-NN.txt`, `chapter-NN.request.json`, `pronunciations.pls`, `README.md` with the profile's settings and the `curl` loop).

- Model `eleven_v4` (exported default, from `presets/tts.json`) or `eleven_v3`; always set it.
- Upload the PLS, then fill the dictionary locator ids in the requests.
- The owner runs generation in their account.
- No Node: the script and `pronunciations.json` are enough; list `voice-export` as pending.

## 4. Local voice clone

```text
ai-audio status
```

| Status shows | Do |
| :--- | :--- |
| TTS model or venv missing | Stop and report |
| STT model not downloaded | Ask the owner, then `hf download mlx-community/whisper-large-v3-turbo-asr-fp16` |
| Reference wav or txt missing | Stop and report; `ai-audio clean-ref` prepares a clip from a raw recording |

Reference: `~/ai-gen/voice/sujeet-ref-clean.wav`, transcript `~/ai-gen/voice/sujeet-ref.txt`. Before loading models, check the ComfyUI queue is empty and unload Ollama models.

```text
node .agents/pipeline/cli.mjs audio-sample <post>      # same paragraph per engine, in the kind's profile
node .agents/pipeline/cli.mjs audio <post>
node .agents/pipeline/cli.mjs link <post>
```

Samples land in `.gen/audio/samples/`; the owner picks by ear. The default engine is `voxcpm2`. To switch, set `defaultEngine` in `presets/tts.json` or `TTS_ENGINE=qwen3-tts` (or `chatterbox`) in `.agents/pipeline/.env`; `--engine` does it for one run.

`audio` replaces `episode.mp3`: ask before re-voicing a post whose audio the owner has approved.

## 5. QA

`audio` keeps the best of at least two takes per sentence, scored on word errors, pace, pitch against the reference, pitch variation and clipping ([rules](../../guidelines/monologue-script.md#qa)). Without the STT model it skips the word-error check; say so.

| Check | Target | Where |
| :--- | :--- | :--- |
| Sentences that passed no take | Listen to each | `.gen/audio/qa.json` |
| Pace | Inside the profile band | `qa.json` `delivery` |
| Loudness | −16 LUFS ±0.5 | `qa.json` |
| True peak | ≤ −1.5 dBTP | `qa.json` |

Listening checklist (owner, headphones):

- [ ] Names, jargon and Hinglish sound right
- [ ] No repeated, clipped or invented words
- [ ] Voice and pace consistent across chapters
- [ ] No tag read aloud
- [ ] Numbers match the post

Fix pronunciation misses in `pronunciations.json` and re-run `audio`. A finished render is not a listened-to render: say which happened.
