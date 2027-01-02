# Figures

Not rendered and not referenced in `index.md`. Render all four variants, write each description to `_assets/<name>.md`, then insert the Markdown line at the placement.

## three-layers

- Renderer: `mermaid` (`.gen/diagrams/three-layers.mmd`; mobile derived top-down)
- Markdown: `![One family emoji counts as 1 visible character, 7 Unicode characters and 11 storage units](./_assets/three-layers.desktop.dark.png "One character on screen, 11 to JavaScript")`
- Placement: under `## Three layers of text`, after the paragraph ending "JavaScript reports 4 × 2 + 3 = 11."
- Alt: One family emoji counts as 1 visible character, 7 Unicode characters and 11 storage units
- Caption: One character on screen, 11 to JavaScript
- Description: Three boxes in order, for one family emoji. First, what you see: 1 character. Second, Unicode characters: 7, made of 4 people and 3 invisible joiners. Third, storage units: 11, which is what JavaScript's length reports.

## truncation-cut

- Renderer: `template` `compare`
- Markdown: `![Cutting by storage unit leaves one man; cutting by visible character keeps the family](./_assets/truncation-cut.desktop.dark.png "Where you cut decides what the reader sees")`
- Placement: end of `### Truncation cuts characters apart`
- Alt: Cutting by storage unit leaves one man; cutting by visible character keeps the family
- Caption: Where you cut decides what the reader sees
- Description: A comparison of two ways to shorten "Hello 👨‍👩‍👧‍👦 World". Cut by storage unit, keeping 8 units: the result is "Hello 👨", and the family has become one man. Cut by visible character, keeping 7 characters: the result is "Hello 👨‍👩‍👧‍👦", and the family stays whole.
- Data:

```json
{
  "items": [
    { "title": "Cut by storage unit", "points": ["Keep 8 units", "Result: Hello 👨", "The family is gone"] },
    { "title": "Cut by visible character", "points": ["Keep 7 characters", "Result: Hello 👨‍👩‍👧‍👦", "The family stays whole"] }
  ]
}
```

## one-field-many-rulers

- Renderer: `mermaid` (`.gen/diagrams/one-field-many-rulers.mmd`; mobile derived top-down)
- Markdown: `![Text passes from browser to service to database to partner API, each counting differently](./_assets/one-field-many-rulers.desktop.dark.png "Text that passes one check can fail the next")`
- Placement: end of `### APIs disagree about the same string`
- Alt: Text passes from browser to service to database to partner API, each counting differently
- Caption: Text that passes one check can fail the next
- Description: An example request path with four steps in order. 1. The browser field counts storage units. 2. Your service counts visible characters. 3. The database counts Unicode characters. 4. A partner API applies its own rules.
