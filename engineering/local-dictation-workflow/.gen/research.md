# Research: Speech-to-Text Gets Close. Post-Processing Gets It Right (as of 2027-01-02)

Question: Why split local dictation into speech-to-text and post-processing, and what does the second step buy?
Notes: https://notes.sujeet.pro/ai-and-tools/local-ai/private-local-dictation-mac/ ("I Replaced Cloud Dictation With Two Local Models That Understand Hinglish")

"Notes" below means the owner's first-party build and measurements (dated 2026-12-28). They were not re-run.

| # | Claim | Source (URL) | Checked | Confidence |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Handy is free, open source and transcribes locally | https://github.com/cjpais/Handy | 2027-01-02 | High |
| 2 | Custom words reach the speech model as a hint, not the post-processing prompt (reporter's analysis; issue now closed as completed, so newer versions may differ) | https://github.com/cjpais/Handy/issues/2578 | 2027-01-02 | Medium |
| 3 | Wispr Flow processes dictated audio in the cloud | https://docs.wisprflow.ai/articles/3467817258-security-and-compliance-faq | 2027-01-02 | High |
| 4 | Custom-word count vs result: 222 / 101 / 40 / 24 / 7; Devanagari side effect | Notes | 2027-01-02 | Measured once, one speaker |
| 5 | Timings: 2.5 s for 49.5 s; 1.4 s typical and 3.6 s slowest of 24; ~12 s cold | Notes | 2027-01-02 | Small sample |
| 6 | Memory ~10 GB active, < 1 GB idle; 4B 0.6 s vs 9B 0.9 s on 20 samples | Notes | 2027-01-02 | Small sample |
| 7 | Thinking on: no answer at 30–50 s, 12–18 s capped; off ~1 s | Notes | 2027-01-02 | Small sample |
| 8 | Hindi numbers 5/10 → 7/10; 45 became 35 | Notes | 2027-01-02 | Small sample |
| 9 | Carpenter over-correction; forced English drops sentences; prohibitions backfire; 60 s raw fallback; last 5 recordings kept | Notes | 2027-01-02 | Medium-high |
| 10 | Why long hint lists hurt | `ASSUMPTION:` not established anywhere | 2027-01-02 | Low |

## Core ideas (3–5)

1. Hearing and writing are separate jobs.
2. Short hint list for the speech model, long spelling table for the post-processor.
3. Post-processing handles jargon, sound-alikes, context, mixed language and format.
4. A desktop app with a raw fallback makes it usable daily.
5. Results are useful and still imperfect.

## Left for the notes (detail the post will not carry)

Setup steps, config files, thinking-off script, full prompt, model option tables, troubleshooting, undo, Wispr Flow pricing.

## Figure ideas (2–4, one idea each)

Two-stage pipeline with raw fallback; two word lists.

## Open questions

- The examples ("argo city" → ArgoCD) come from the prompt's own examples, not from a logged test output; the post says so.
- The notes' cause for worse recognition with more words is not given. Confirm or remove the `ASSUMPTION:` sentence.
- The notes list "carpenter → Karpenter" as a rule conditioned on context and also report that a real carpenter is rewritten. The post states both.
