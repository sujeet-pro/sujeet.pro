---
title: Your Character Limit Is Counting the Wrong Thing
description: One emoji can count as 1, 2, 7, 11 or 25 depending on who is counting. Where that breaks products, and what to ask teams to standardize on.
subtitle: Why string length in JavaScript disagrees with your users, your database and your other APIs.
status: draft
tags: [unicode, javascript, api-design, internationalization]
tldr: JavaScript's `length` counts UTF-16 storage units, not the characters a person sees, so one family emoji reports 11. Databases and APIs count in other units. Write the unit next to every text limit, count visible characters for anything a person reads, cap bytes separately, and enforce the same rule on client and server.
keyTakeaways:
  - A text limit without a unit is an incomplete requirement. Visible characters, code points, UTF-16 units and bytes give different answers for the same string.
  - JavaScript's `length`, and the HTML `maxlength` attribute, count UTF-16 code units. Use `Intl.Segmenter` to count what people see.
  - Cutting text by storage unit can turn a family emoji into one man, or leave a broken symbol.
  - A database `VARCHAR(20)` can reject text that a UI counted as 3 characters.
  - Pair a visible-character limit with a byte limit. One visible character has no maximum size.
notes:
  - url: https://notes.sujeet.pro/computer-science/design-patterns/javascript-string-length/
    title: "JavaScript String Length: Graphemes, UTF-16, and Unicode"
media:
  cover:
    desktop:
      light: ./_assets/cover.desktop.light.jpg
      dark: ./_assets/cover.desktop.dark.jpg
    mobile:
      light: ./_assets/cover.mobile.light.jpg
      dark: ./_assets/cover.mobile.dark.jpg
    alt: A mosaic tile made of seven fitted fragments, with five unmarked rulers of different lengths fanned beside it.
    caption: "One object, many rulers, no single length"
    description: "A wooden table holds a square mosaic made of separate, differently coloured tiles fitted together. Beside it lie several unmarked wooden rulers of different lengths, fanned out side by side."
  thumbnail:
    light: ./_assets/thumbnail.light.jpg
    dark: ./_assets/thumbnail.dark.jpg
    alt: A mosaic tile of seven fragments above a plain ruler.
  social:
    og: ./_assets/social/og.jpg
    portrait: ./_assets/social/portrait.jpg
    square: ./_assets/social/square.jpg
    landscape: ./_assets/social/landscape.jpg
    alt: "Your Character Limit Is Counting the Wrong Thing: a mosaic tile made of seven fragments measured by five unmarked rulers."
---
# Your Character Limit Is Counting the Wrong Thing

A user types one family emoji: 👨‍👩‍👧‍👦. They see one character. JavaScript says its length is 11. [X counts it as 2](https://docs.x.com/fundamentals/counting-characters). A database column counts 7. It takes 25 bytes on the wire.

None of these is a bug. Each counts a different thing, and most requirements that say "max 50 characters" never say which. Decide the unit per limit, write it down, and make every layer enforce the same one.

> [!NOTE]
> **Sujeet's Notes**
>
> The [deep dive on JavaScript string length, UTF-16 and Unicode](https://notes.sujeet.pro/computer-science/design-patterns/javascript-string-length/) is the implementation side of this post, with TypeScript examples. It explains surrogate pair encoding, ES2024 well-formed strings, Unicode-aware regular expressions, normalization forms and grapheme-safe truncation. It also covers mixed-script look-alike attacks, which this post leaves out.

## One emoji, five counts

| Who is counting | What it counts | Family emoji |
| :--- | :--- | :--- |
| A person | Visible characters | 1 |
| X's post limit | A weighted score; every emoji costs 2 | 2 |
| A database `VARCHAR` column | Unicode characters | 7 |
| JavaScript `length` | 16-bit storage units | 11 |
| A network or disk limit | UTF-8 bytes | 25 |

## Three layers of text

Text has three layers, and trouble starts when code counts one while the requirement meant another.

1. **What the user sees.** Unicode calls this a *grapheme cluster*: a best-effort, programmable version of "one character" as a person would point at it. The rules are in [Unicode Standard Annex #29](https://www.unicode.org/reports/tr29/).
2. **Unicode characters**, formally *code points*. These are the numbered entries in the Unicode catalogue.
3. **Storage units.** The fixed-size pieces an encoding uses to hold those numbers: 16-bit units in UTF-16, bytes in UTF-8.

The family emoji is four people (man, woman, girl, boy) glued together by three invisible "joiner" characters. That makes seven Unicode characters. Each person needs two UTF-16 units and each joiner needs one, so JavaScript reports 4 × 2 + 3 = 11.

![One family emoji counts as 1 visible character, 7 Unicode characters and 11 storage units](./_assets/three-layers.desktop.dark.png "One character on screen, 11 to JavaScript")

> [!NOTE]
> **Image description**
>
> Three boxes in order, for one family emoji.
>
> 1. **What you see:** 1 character.
> 2. **Unicode characters:** 7, made of 4 people and 3 invisible joiners.
> 3. **Storage units:** 11, which is what JavaScript's `length` reports.

Emoji are the vivid case, not the only one:

| You see | Visible characters | Unicode characters | JavaScript `length` |
| :--- | :--- | :--- | :--- |
| é, stored as one character | 1 | 1 | 1 |
| é, stored as e plus an accent mark | 1 | 2 | 2 |
| 🇮🇳 | 1 | 2 | 4 |
| क्षि (one Hindi syllable) | 1 | 4 | 4 |

The two é rows look identical on screen and compare as different strings until you *normalize* them, which means converting to one agreed form.

The Hindi row carries a second warning. The definition of a visible character changes: [Unicode 15.1](https://www.unicode.org/versions/Unicode15.1.0/) changed how syllables cluster in six South and Southeast Asian scripts. Two services on different Unicode versions can count the same name differently.

## Why JavaScript counts this way

The language defines a string as [a sequence of 16-bit values](https://tc39.es/ecma262/multipage/ecmascript-data-types-and-values.html), and `length` [counts those values](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/length). The design dates from when 16 bits looked like enough for all of Unicode. [Unicode 2.0 ended that assumption](https://www.unicode.org/faq/utf_bom.html) by adding pairs of 16-bit units for everything beyond the first 65,536 characters.

Changing what `length` means would break existing code, so it stays. Newer APIs sit beside it. [`Intl.Segmenter`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter) counts visible characters and has been available across major browsers since April 2024. There is nothing to wait for; teams have to choose to use it.

## Where it breaks in products

### Truncation cuts characters apart

Shorten `Hello 👨‍👩‍👧‍👦 World` to 8 units, as a preview card or notification might, and you get `Hello 👨`. The family has become one man. Cut at 7 and you split that man in half, which typically shows as `Hello �`.

Cutting by Unicode character avoids the broken symbol but can still drop family members, strip a skin tone or remove an accent. Only cutting between visible characters keeps what the user typed.

![Cutting by storage unit leaves one man; cutting by visible character keeps the family](./_assets/truncation-cut.desktop.dark.png "Where you cut decides what the reader sees")

> [!NOTE]
> **Image description**
>
> A comparison of two ways to shorten "Hello 👨‍👩‍👧‍👦 World".
>
> - **Cut by storage unit,** keeping 8 units: the result is "Hello 👨", and the family has become one man.
> - **Cut by visible character,** keeping 7 characters: the result is "Hello 👨‍👩‍👧‍👦", and the family stays whole.

### Limits reject what users can see is short

The HTML `maxlength` attribute [counts UTF-16 units](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/maxlength). A display-name field capped at 20 has no room for two family emoji, which need 22. The same mismatch hits anyone whose script or symbols need more than one unit per visible character, not only emoji fans.

### Cursors and editing land mid-character

The family emoji spans 11 storage units but has only 2 cursor positions that make sense to a person: before it and after it. Custom editors, mention pickers and highlight features that compute positions from `length` can place a cursor or a style boundary inside a character. Unicode recommends visible-character boundaries as the default for arrow keys and selection, while noting that [exact cursor placement also depends on fonts and the editing framework](https://www.unicode.org/reports/tr29/).

### Database columns have their own unit

`VARCHAR(20)` means 20 characters, not bytes, in both [MySQL](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/string-type-syntax.html) and [PostgreSQL](https://www.postgresql.org/docs/current/datatype-character.html), and there a character is a Unicode character. Three family emoji are 3 visible characters and 21 Unicode characters. A UI that counts what people see accepts them; the column does not.

MySQL adds an older trap. The character set historically called `utf8` is `utf8mb3`, which [cannot store characters outside the first 65,536](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/charset-unicode-utf8mb3.html), including most emoji. It is deprecated; [`utf8mb4`](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/charset-unicode-utf8mb4.html) is the one that holds everything. Old schemas are worth an audit.

### APIs disagree about the same string

Put the limits above in one request path. The browser field counts units, the service counts visible characters, the column counts Unicode characters, and a partner API applies its own weighting. Text that passes one check fails the next, and the user gets a generic error after pressing Save.

![Text passes from browser to service to database to partner API, each counting differently](./_assets/one-field-many-rulers.desktop.dark.png "Text that passes one check can fail the next")

> [!NOTE]
> **Image description**
>
> An example request path with four steps in order.
>
> 1. The browser field counts storage units.
> 2. Your service counts visible characters.
> 3. The database counts Unicode characters.
> 4. A partner API applies its own rules.

## When it matters, and when it does not

| It matters | It usually does not |
| :--- | :--- |
| Names, bios, comments, chat, titles: anything a person types | Internal IDs and fixed codes restricted to plain English letters and digits (ASCII) |
| Previews, notifications and list rows that truncate | Code that stores or forwards whole strings without cutting, counting or matching them |
| Any limit shown to a user as a counter | Sizing a buffer or payload, where you want bytes anyway |
| Products with emoji, Indic scripts or rarer Chinese characters | Text your own system generates from a known, simple alphabet |

The catch: "our users only type English" is a bet, not a validation rule. Phone keyboards put emoji one tap away. If a field accepts more than plain letters and digits, treat it as the left column.

Counting visible characters also has a cost. Setting up the segmenter is the expensive part, so create it once and reuse it. And because one visible character can be built from any number of Unicode characters, a visible-character limit alone is not a size limit. The Unicode annex says so directly, with the example of [300 visible characters plus a cap of 3,000 UTF-8 bytes](https://www.unicode.org/reports/tr29/).

## What to ask your teams to standardize on

Ask for one short policy, applied by every service that accepts text:

1. **Every limit names its unit.** "50 visible characters, at most 500 bytes", not "50 characters". The numbers here are an illustration; set your own.
2. **User-facing counting and truncation use visible characters.** In JavaScript, `Intl.Segmenter`; in other languages, a library that implements the same Unicode annex.
3. **The server is the authority.** The client counter uses the same rule, and the server owns the verdict, so a Unicode version gap shows up in one place.
4. **Columns are sized from the byte cap,** not the visible-character number. Every Unicode character takes at least one byte, so `VARCHAR(500)` has room for any text under 500 bytes. MySQL uses `utf8mb4`.
5. **Text is normalized on the way in** (NFC is the usual form), before it is counted, compared or stored.
6. **One shared test set runs against every layer:** the family emoji, a flag, both forms of é, a Hindi syllable and a string at exactly the limit.

The first check takes a minute: paste three family emoji into your display-name field, save, and reload.
