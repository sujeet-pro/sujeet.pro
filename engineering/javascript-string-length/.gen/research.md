# Research: Your Character Limit Is Counting the Wrong Thing (as of 2027-01-02)

Question: Which unit should a team's text limits count, and what breaks when layers disagree?
Notes: https://notes.sujeet.pro/computer-science/design-patterns/javascript-string-length/ ("JavaScript String Length: Graphemes, UTF-16, and Unicode")

| # | Claim | Source (URL) | Checked | Confidence |
| :--- | :--- | :--- | :--- | :--- |
| 1 | A String is a sequence of 16-bit unsigned integer values | https://tc39.es/ecma262/multipage/ecmascript-data-types-and-values.html | 2027-01-02 | High |
| 2 | `length` is the length in UTF-16 code units | https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/length | 2027-01-02 | High |
| 3 | Grapheme clusters approximate user-perceived characters; no size limit on a cluster; example of 300 graphemes plus 3,000 UTF-8 bytes; cursor placement also depends on fonts and editor | https://www.unicode.org/reports/tr29/ (Unicode 18.0.0, 2026-09-01) | 2027-01-02 | High |
| 4 | Unicode 15.1 adopted aksara clustering for six scripts | https://www.unicode.org/versions/Unicode15.1.0/ | 2027-01-02 | High |
| 5 | `Intl.Segmenter` Baseline, available across browsers since April 2024 | https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter | 2027-01-02 | High |
| 6 | UTF-16 surrogates arrived in Unicode 2.0 | https://www.unicode.org/faq/utf_bom.html | 2027-01-02 | High |
| 7 | HTML `maxlength` is measured in UTF-16 code units | https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/maxlength | 2027-01-02 | High |
| 8 | X: every emoji counts 2, including the family sequence | https://docs.x.com/fundamentals/counting-characters | 2027-01-02 | High, may change |
| 9 | MySQL `VARCHAR(M)` is M characters | https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/string-type-syntax.html | 2027-01-02 | High |
| 10 | `utf8mb3` is BMP only and deprecated; `utf8mb4` supports supplementary characters | https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/charset-unicode-utf8mb3.html , .../charset-unicode-utf8mb4.html | 2027-01-02 | High |
| 11 | PostgreSQL `varchar(n)` is n characters, not bytes | https://www.postgresql.org/docs/current/datatype-character.html | 2027-01-02 | High |
| 12 | A database "character" is a code point, so the family emoji takes 7 | Derived from 9, 11 and the UTF-8 encoding; not run against a live database | 2027-01-02 | Medium-high |
| 13 | Counts: family 1 / 7 / 11 / 25 bytes; é 1-1-1 and 1-2-2; 🇮🇳 1-2-4; क्षि 1-4-4; `slice(0, 8)` of "Hello 👨‍👩‍👧‍👦 World" is "Hello 👨" | Run in Node 24.24.0 (Unicode 17.0) | 2027-01-02 | High |

`dev.mysql.com` returned 403 to fetch; Oracle's copy of the same manual was read and linked.

## Core ideas (3–5)

1. Visible characters, code points and storage units are three different counts.
2. Each layer of a product picks one, usually by default.
3. Breakage shows up as truncation, rejected input, cursor bugs and column errors.
4. Name the unit per limit; pair visible-character limits with byte caps.

## Left for the notes (detail the post will not carry)

Surrogate pair maths, Unicode planes, code samples, `/u` and `/v` regex flags, `isWellFormed()`, NFKC/NFD, homograph spoofing.

## Figure ideas (2–4, one idea each)

Three layers of one emoji; cut by unit vs by visible character; one field, many rulers.

## Open questions

For the owner, to fix in the notes:

- The comment under "Safe String Truncation" says `"Hello 👨‍👩‍👧‍👦 World".slice(0, 8)` gives `"Hello �"`. Node gives `"Hello 👨"`; `slice(0, 7)` gives the broken symbol.
- "Constructing an `Intl.Segmenter` is the expensive step" is not in the sources checked here. The post repeats it from the notes.
- The intro calls `length` a "1995 design decision"; the year was not checked, so the post omits it.
