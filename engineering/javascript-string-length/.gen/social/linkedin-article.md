# LinkedIn article: Your Character Limit Is Counting the Wrong Thing

**status: draft**

> [!WARNING]
> The post is a draft. Do not post until it is published.

3,073 / 125,000 · [all pieces](README.md)

## Cover image

![Your Character Limit Is Counting the Wrong Thing: a mosaic tile made of seven fragments measured by five unmarked rulers.](../../_assets/social/landscape.jpg)

`_assets/social/landscape.jpg` · 1600×900

Alt text to paste:

```text
Your Character Limit Is Counting the Wrong Thing: a mosaic tile made of seven fragments measured by five unmarked rulers.
```

## Figures to upload

Each goes where the article shows it, with this alt text.

[`_assets/three-layers.desktop.light.png`](../../_assets/three-layers.desktop.light.png)

```text
One family emoji counts as 1 visible character, 7 Unicode characters and 11 storage units
```

[`_assets/truncation-cut.desktop.light.png`](../../_assets/truncation-cut.desktop.light.png)

```text
Cutting by storage unit leaves one man; cutting by visible character keeps the family
```

[`_assets/one-field-many-rulers.desktop.light.png`](../../_assets/one-field-many-rulers.desktop.light.png)

```text
Text passes from browser to service to database to partner API, each counting differently
```

## Paste this

<!-- sp:copy — the agent writes between these markers; `crosspost` rebuilds everything else -->

Headline:

```text
Your Character Limit Is Counting the Wrong Thing
```

A user types one family emoji: 👨‍👩‍👧‍👦. They see one character. JavaScript says its length is 11. X counts it as 2, a database column counts 7, and it takes 25 bytes on the wire.

None of these is a bug. Each counts a different thing, and most requirements that say "max 50 characters" never say which. If you own a product, an API or the teams that build them, this is a decision worth making once: pick the unit for each limit, write it down, and have every layer enforce it.

## Three layers of text

- **What the user sees.** Unicode calls it a grapheme cluster: a programmable version of "one character" as a person would point at it.
- **Unicode characters**, formally code points: the numbered entries in the Unicode catalogue.
- **Storage units**: the fixed-size pieces an encoding uses to hold those numbers.

The family emoji is four people joined by three invisible characters. That makes seven Unicode characters and 11 of JavaScript's 16-bit units.

![One family emoji counts as 1 visible character, 7 Unicode characters and 11 storage units](../../_assets/three-layers.desktop.light.png)

*One character on screen, 11 to JavaScript*

JavaScript's `length` has counted storage units since 16 bits looked like enough for all of Unicode. Changing it now would break existing code, so newer tools sit beside it: [`Intl.Segmenter`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter) counts visible characters.

## Where it reaches your users

**Truncation cuts characters apart.** Shorten "Hello 👨‍👩‍👧‍👦 World" to 8 units, as a preview card might, and you get "Hello 👨". The family has become one man.

![Cutting by storage unit leaves one man; cutting by visible character keeps the family](../../_assets/truncation-cut.desktop.light.png)

*Where you cut decides what the reader sees*

**Limits reject text that looks short.** The HTML `maxlength` attribute counts storage units, so a display name capped at 20 has no room for two family emoji. A `VARCHAR(20)` column in MySQL or PostgreSQL counts Unicode characters, a third unit again.

**Layers disagree.** The browser counts one way, your service another, the column a third, and a partner API applies its own rules. Text that passes one check fails the next.

![Text passes from browser to service to database to partner API, each counting differently](../../_assets/one-field-many-rulers.desktop.light.png)

*Text that passes one check can fail the next*

## What to ask your teams for

1. **Every limit names its unit.** "50 visible characters, at most 500 bytes", not "50 characters". Those numbers are an illustration; set your own.
2. **People-facing counting and truncation use visible characters.**
3. **The server is the authority.** The client counter follows the same rule.
4. **Columns are sized from the byte cap.** MySQL uses `utf8mb4`.
5. **Text is normalized on the way in**, before it is counted, compared or stored.
6. **One shared test set runs against every layer**: the family emoji, a flag, both forms of é, a Hindi syllable and a string at exactly the limit.

"Our users only type English" is a bet, not a validation rule: phone keyboards put emoji one tap away. Internal IDs restricted to plain letters and digits are a different matter and rarely need any of this.

## The one-minute check

Paste three family emoji into your display-name field, save, and reload. Whatever happens tells you which unit you are really using.

The implementation side, with TypeScript examples, is in my notes: [JavaScript string length, UTF-16 and Unicode](https://notes.sujeet.pro/computer-science/design-patterns/javascript-string-length/).

Originally published at https://sujeet.pro/engineering/javascript-string-length/

<!-- /sp:copy -->

## Link

Last line of the article (already counted in the body):

```text
Originally published at https://sujeet.pro/engineering/javascript-string-length/
```

## Checks

| Measure | Now | Limit |
| :--- | ---: | ---: |
| characters | 3,073 | 125,000 |

**How to post:** Write article → upload the cover → paste the headline → copy the body from the rendered view → upload each figure where it appears → Publish. Then add the URL to [log.md](log.md).
