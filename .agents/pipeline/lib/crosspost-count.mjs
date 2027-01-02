// How each platform counts a written piece, and its limits (guidelines/crosspost.md#platform-limits).

/** X (docs.x.com/fundamentals/counting-characters): these code points weigh 1, all others 2. */
const X_LIGHT = [[0, 4351], [8192, 8205], [8208, 8223], [8242, 8247]];
const X_EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\p{Regional_Indicator}|\u20E3/u;
const X_URL = /(?<![@\w.-])(?:https?:\/\/[^\s<>"']+|(?:[a-z0-9-]+\.)+(?:com|org|net|pro|io|dev|ai|app)(?![\w-])(?:\/[^\s<>"']*)?)/gi;
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

export function xWeighted(text) {
  let total = 0;
  const rest = text.normalize('NFC').replace(X_URL, (url) => {
    total += 23;
    return /[.,;:!?)\]]*$/.exec(url)[0];
  });
  for (const { segment } of segmenter.segment(rest)) {
    if (X_EMOJI.test(segment)) total += 2;
    else for (const ch of segment) total += X_LIGHT.some(([a, b]) => ch.codePointAt(0) >= a && ch.codePointAt(0) <= b) ? 1 : 2;
  }
  return total;
}

export const hashtags = (text) => text.match(/(?<![\p{L}\p{N}_&/#])#(?=[\p{N}_]*\p{L})[\p{L}\p{N}_]+/gu) ?? [];

/** ASSUMPTION: LinkedIn and Instagram do not document their unit; UTF-16 units never undercount. */
export const LIMITS = {
  'linkedin-article': { chars: 125000 },
  'linkedin-post': { chars: 3000, hashtags: 3 },
  'x-post': { chars: 280, thread: 5 },
  instagram: { chars: 2200, hashtags: 5 },
};

const BANNED = [/\bin conclusion\b/i, /\bit'?s worth noting\b/i, /\brobust\b/i, /\bseamless(ly)?\b/i, /\bleverag(e|es|ed|ing)\b/i, /\bdelv(e|es|ed|ing)\b/i];
const BAIT = [/\b(thrilled|excited|humbled|delighted) to (announce|share)\b/i, /\blink in (the )?(first )?comments? *👇/i, /👇{2,}/u, /\b(comment|type) ["'“]?\w+["'”]? (below |and )/i, /\b(like|share|repost) if you\b/i, /\bagree\?\s*$/im, /(\p{Extended_Pictographic}\uFE0F?\s*){4,}/u];

export function bannedIn(text) {
  return [...BANNED, ...BAIT].map((re) => re.exec(text)?.[0].trim()).filter(Boolean);
}
