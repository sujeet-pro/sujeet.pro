# LinkedIn post: Your Character Limit Is Counting the Wrong Thing

**status: draft**

> [!WARNING]
> The post is a draft. Do not post until it is published.

897 / 3,000 · [all pieces](README.md)

## Image to upload

![Your Character Limit Is Counting the Wrong Thing: a mosaic tile made of seven fragments measured by five unmarked rulers.](../../_assets/social/portrait.jpg)

`_assets/social/portrait.jpg` · 1080×1350

Alt text to paste:

```text
Your Character Limit Is Counting the Wrong Thing: a mosaic tile made of seven fragments measured by five unmarked rulers.
```

Alternative: [`_assets/social/square.jpg`](../../_assets/social/square.jpg).

## Paste this

<!-- sp:copy — the agent writes between these markers; `crosspost` rebuilds everything else -->

```text
One family emoji. One character to the person who typed it. Eleven to JavaScript.

👨‍👩‍👧‍👦

Your database column counts it as 7.
On the wire it takes 25 bytes.
X counts it as 2.

None of these is a bug. Each one counts something different.

The trouble is a requirement that says "max 50 characters" and never says which kind. The browser field, the service, the column and a partner API can each pick their own. Text passes one check, fails the next, and the user gets a generic error after pressing Save.

The fix is a short policy, not a clever function:

→ Every limit names its unit
→ People-facing limits count visible characters
→ A separate byte cap protects storage
→ The server has the final say

A one-minute test: paste three family emoji into your display-name field, save, and reload.

What does "character" mean in your longest-lived text field?

#APIDesign #Unicode #JavaScript
```

<!-- /sp:copy -->

## First comment

Post it yourself right after publishing. No link in the post body.

```text
Full post, with the figures and sources: https://sujeet.pro/engineering/javascript-string-length/
```

## Checks

| Measure | Now | Limit |
| :--- | ---: | ---: |
| characters | 897 | 3,000 |
| hashtags (#APIDesign #Unicode #JavaScript) | 3 | 3 |

**How to post:** Start a post → upload the image → paste the alt text → paste the text → Post. Then add the URL to [log.md](log.md).
