# ElevenLabs export: The Best Status Update Is the One Nobody Asked For

Model `eleven_v4`. Audio tags in square brackets are performed by Eleven v3 and v4; keep them.

## Settings (engineering profile)

| Setting | Value | In the API |
| :--- | :--- | :--- |
| Stability | 0.4 | `voice_settings.stability` |
| Similarity | 0.75 | `voice_settings.similarity_boost` |

Eleven v4 has these two settings only. The values are starting points (ASSUMPTION): adjust by ear.

Tags for this profile. Documented by ElevenLabs: `[excited]`, `[curious]`, `[sighs]`. ASSUMPTION (descriptive tags, listen before publishing): `[confident]`, `[thoughtful]`, `[serious]`.

| File | Chapter | Characters |
| :--- | :--- | ---: |
| chapter-01 | Intro | 604 |
| chapter-02 | Every "quick check-in" is a tax on two calendars | 965 |
| chapter-03 | Why people chase you in the first place | 728 |
| chapter-04 | Answer the questions before anyone asks | 1074 |
| chapter-05 | Say what you need, or say nothing at all | 970 |
| chapter-06 | Match the cadence to the risk, not the org chart | 903 |
| chapter-07 | Make it a team habit on Monday | 827 |
| chapter-08 | Wrapping up | 478 |

## In the web app

1. Open Text to Speech, choose your voice and the model `eleven_v4`, and set the settings above.
2. Upload `pronunciations.pls` under Pronunciation Dictionaries and enable it.
3. Paste one `chapter-NN.txt` per generation, and download the files in order.

## With the API

```sh
export ELEVENLABS_API_KEY=…  VOICE_ID=…
# First upload pronunciations.pls (POST /v1/pronunciation-dictionaries/add-from-file) and put the returned
# id and version_id into each request file, or delete "pronunciation_dictionary_locators".
for f in chapter-*.request.json; do
  curl -sS --fail "https://api.elevenlabs.io/v1/text-to-speech/$VOICE_ID?output_format=mp3_44100_128" \
    -H "xi-api-key: $ELEVENLABS_API_KEY" -H "Content-Type: application/json" \
    -d @"$f" -o "${f%.request.json}.mp3"
done
```
