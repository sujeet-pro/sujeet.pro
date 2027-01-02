# Figures

Not rendered and not referenced in `index.md`. Render all four variants, write each description to `_assets/<name>.md`, then insert the Markdown line at the placement.

## two-stage-dictation

- Renderer: `mermaid` (`.gen/diagrams/two-stage-dictation.mmd`; mobile derived top-down)
- Markdown: `![Speech passes through a speech model and then a language model before being pasted](./_assets/two-stage-dictation.desktop.dark.png "The first model hears; the second one writes")`
- Placement: under `## The workflow: two stages, one shortcut`, after the numbered list
- Alt: Speech passes through a speech model and then a language model before being pasted
- Caption: The first model hears; the second one writes
- Description: Four steps in order. 1. You talk. 2. A speech model gets close to the words. 3. A language model writes what you meant. 4. The text is pasted. A dashed side path goes from the speech model straight to the pasted text; it is used with the raw shortcut or when the language model fails.

## two-word-lists

- Renderer: `template` `compare`
- Markdown: `![A short hint list for the speech model beside a long spelling table for the language model](./_assets/two-word-lists.desktop.dark.png "Keep the hint list short and the spelling table long")`
- Placement: end of `## Two word lists, two jobs`
- Alt: A short hint list for the speech model beside a long spelling table for the language model
- Caption: Keep the hint list short and the spelling table long
- Description: A comparison of two vocabulary lists. The speech model gets hint words: about 25, only badly mangled terms, to get the sound closer. The language model gets a spelling table: as long as needed, "heard as, write" pairs, to get the spelling and meaning right.
- Data:

```json
{
  "items": [
    { "title": "Speech model: hint words", "points": ["About 25", "Badly mangled terms only", "Gets the sound closer"] },
    { "title": "Language model: spelling table", "points": ["As long as needed", "Heard as → write", "Gets the meaning right"] }
  ]
}
```
