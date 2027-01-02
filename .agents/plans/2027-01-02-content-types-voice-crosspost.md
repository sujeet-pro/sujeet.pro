# Plan: content types (Engineering, Life), tone, professional voice, cross-posting

Status: approved by owner 2027-01-02. Extends [2027-01-02-media-a11y-workflow.md](2027-01-02-media-a11y-workflow.md) and [2027-01-02-image-candidates.md](2027-01-02-image-candidates.md).

## 1. Owner's intent

- Start with two kinds of writing, each with its **own skills and workflow**: **Engineering** and **Life**.
  - Engineering: professional, every fact and number checked and cited, but not corporate.
  - Life: friendly, informal, story-like.
- The site is self-hosted: professional does not mean stiff. Puns and friendliness are welcome; easy to read.
- Every entry (post and each section) makes **one point**; the whole article is **coherent**.
- Voice: must sound like Sujeet (voice clone, denoised reference `~/ai-gen/voice/sujeet-ref-clean.wav`), but pitch, volume and pauses are controlled for a **professional** result. Tone follows the kind: Engineering energetic and engaging ("exciting"), Life warm, friendly, jolly.
- A cross-post skill turns a finalized post into: a long LinkedIn article; short text + image posts for LinkedIn, X and Instagram; exact copies for Hashnode, Dev.to and Medium.

## 2. Content kinds

Mapping lives in one file, `.agents/content-kinds.json` (read by skills and the pipeline):

```json
{
  "kinds": {
    "engineering": { "sections": ["engineering", "leadership", "tom"], "voiceProfile": "engineering", "imageStyle": "editorial-illustration" },
    "life":        { "sections": ["life", "fiction"],                 "voiceProfile": "life",        "imageStyle": "warm-illustration" }
  }
}
```

Optional frontmatter override is NOT added (the folder decides).

### 2.1 Shared writing rules (`.agents/guidelines/writing.md`)

- Self-hosted voice: clear, warm, confident; not corporate. Puns and light wit are welcome where they help (about one or two per post, never at the cost of clarity, never about people's failures, incidents or grief).
- Coherence: the intro states the one point of the post; each `##` section makes one supporting point, stated in its first sentence; transitions connect sections; the ending returns to the opening point. A reviewer can write the post's outline as one sentence per section and it reads as an argument or a story.
- Easy to read: short paragraphs, plain words, concrete examples, active voice.
- Banned words list unchanged.

### 2.2 Engineering (`.agents/guidelines/writing-engineering.md`)

Audience Staff/Principal/Director/VP; 5–10 minute read; core ideas, no implementation detail (that goes to the notes); every number, limit, price, quote and claim verified against a primary source with an as-of date (`.gen/research.md` claim table); `ASSUMPTION:` for anything unverifiable; trade-offs and failure modes named; figures simplified.

### 2.3 Life (`.agents/guidelines/writing-life.md`)

Friendly, informal, first person, story shape (scene → tension → turn → what I took from it); humour welcome; 4–8 minute read; facts that are checkable (dates, places, recipes, products, prices) still correct but no claim table needed unless it gives advice (health, money, safety → cite); **privacy rules**: no children's full names, school names, exact locations or identifying photos; family members by role unless the owner approves names; no medical/legal advice framing.

### 2.4 Skills (Antigravity-first, one job each)

| Skill | Kind | Replaces |
| :--- | :--- | :--- |
| `post` | router: decides kind from the folder (or asks), hands off to `engineering-post` / `life-post` | current orchestrator |
| `engineering-post` | orchestrator: research → write → fact-check review → images → voice → cross-post → PR | — |
| `engineering-research` | claim table with primary sources | `post-research` |
| `engineering-write` | writes the Engineering post | `post-write` (engineering parts) |
| `engineering-review` | adversarial review incl. full fact re-check, coherence, tone | `post-review` (engineering parts) |
| `life-post` | orchestrator: interview/notes → story outline → write → review → images → voice → cross-post → PR | — |
| `life-write` | writes the Life post (story shape, tone, privacy) | — |
| `life-review` | coherence, tone, story, privacy, light fact check | — |
| `post-images` | shared; style defaults per kind | — |
| `post-voice` | shared; voice profile per kind | — |
| `post-crosspost` | shared; all cross-post variants | `post-social` |
| `post-pr`, `post-media`, `series`, `site-qa` | shared, unchanged | — |

Remove `post-research`, `post-write`, `post-review`, `post-social` after their content moves (no duplicate triggers). Shared mechanics (frontmatter, figures, notes panel, drafts) stay in `content.md`; skills link, never copy.

## 3. Voice

### 3.1 Profiles (`.agents/pipeline/presets/tts.json` → `profiles`)

| Profile | Delivery | Pace | Pauses | ElevenLabs |
| :--- | :--- | :--- | :--- | :--- |
| `engineering` | energetic, clear, confident presenter; emphasis on the key number or idea per paragraph | ~155–165 wpm | short sentence gaps, firm paragraph breaks | tags such as `[excited]`, `[curious]`, `[confident]` (verify current list), stability lower-medium, style higher |
| `life` | warm, friendly, playful storyteller; smiles in the voice | ~140–150 wpm | longer breaths at story beats | tags such as `[warm]`, `[laughs]`, `[chuckles]`, `[playful]` (verify), stability medium |

The monologue guideline (`monologue-script.md`) gets a per-kind section: engineering scripts hook with a problem and keep momentum; life scripts tell the story with scenes and humour. Tag whitelist per profile from the verified ElevenLabs docs.

### 3.2 Professional local output (voice stays Sujeet's)

Research and evaluate in the installed mlx-audio 0.6.13 (`~/installations/mlx-audio/.venv`, models under `site-packages/mlx_audio/tts/models/`):

1. Does Qwen3-TTS Base (current, voice clone) accept any style/instruct or prosody control with a reference clip? If not, which installed-capable **clone + expressive control** models exist (e.g. Chatterbox `exaggeration`/`cfg_weight`, IndexTTS-2 emotion control, Zonos emotion/pitch/rate, Higgs Audio, VoxCPM2, VibeVoice)? Check real parameters in the source. Pick at most two promising candidates; downloading them is approved (report sizes).
2. Produce a comparison set in `engineering/the-default-heuristic/.gen/audio/samples/`: the same ~20 s engineering paragraph and a ~20 s life-style paragraph, per candidate model, with the clean reference, mastered identically; a `README.md` in that folder lists the files and settings. The owner picks by ear.
3. Regardless of model, make the pipeline's output professional:
   - per-chunk: trim leading/trailing silence, then apply profile pauses (sentence/paragraph/chapter/tag-driven);
   - per-chunk loudness levelling before the master (no chunk louder or quieter than ±1 LU of the episode);
   - best-of-N takes (default 2) per chunk scored by: WER (STT), speaking rate within the profile band, pitch variation (not monotone; not erratic), no clipping; keep the best;
   - gentle rate correction (ffmpeg `atempo`, max ±6 %) toward the profile band; **no pitch shifting** of the voice;
   - mastering chain: high-pass, de-esser, light compression, EQ presence, two-pass loudnorm to −16 LUFS, TP ≤ −1.5 dBTP;
   - STT QA model: download `mlx-community/whisper-large-v3-turbo-asr-fp16` (approved).
4. Default reference clip: `~/ai-gen/voice/sujeet-ref-clean.wav` (owner's choice) in `config.mjs` and `.env.example`.

## 4. Cross-posting (`post-crosspost` skill + `crosspost` pipeline step)

Runs on a finalized (published) post. Outputs in `<post>/.gen/social/`:

| File | Platform | Written by | Content |
| :--- | :--- | :--- | :--- |
| `linkedin-article.md` | LinkedIn Articles | AI (skill) | Adapted long form: same argument, LinkedIn-friendly headings, figures as light images with absolute URLs, link to the canonical post and the notes |
| `linkedin-post.md` | LinkedIn feed | AI | Hook first line, 3–6 short paragraphs or bullets, one link, ≤ 3 hashtags, image: `_assets/social/portrait.jpg` (or `square.jpg`) |
| `x-post.md` | X | AI | One post within the verified limit, optional thread (≤ 5 posts), image: `_assets/social/landscape.jpg` (or `og.jpg`) |
| `instagram.md` | Instagram | AI | Caption (hook, story, CTA "link in bio"), ≤ 10 hashtags, image: `_assets/social/portrait.jpg`; optional carousel: figures' `mobile.light` variants |
| `hashnode.md`, `devto.md`, `medium.md` | exact copies | pipeline `crosspost` step (deterministic) | Post body unchanged except: absolute image URLs (figures → `desktop.light`), relative links → absolute, GFM alerts → plain blockquote with bold title where the platform lacks alerts, platform frontmatter (canonical URL, title, tags, cover image) per the verified platform docs, plus a first line "Originally published at <canonical URL>" |
| `log.md` | — | owner | what was posted where, date, URL |

- Character/hashtag limits and canonical-URL mechanisms must be verified from official docs and recorded in `.agents/plans/research-2027-01-02.md` (append a section).
- Voice of cross-posts follows the post's kind (engineering vs life).
- Posting stays manual.
