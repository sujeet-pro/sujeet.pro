// Word error rate between the text sent to TTS and its transcription, after normalization.
const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');

export function normalizeWords(text) {
  const words = String(text)
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/%/g, ' percent ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => (NUMBERS.includes(w) ? String(NUMBERS.indexOf(w)) : w));
  // Spelled acronyms ("R P C") and their written form ("RPC") are the same speech.
  const out = [];
  let run = '';
  for (const w of words) {
    if (/^[a-z]s?$/.test(w) && (w.length === 1 ? w !== 'a' || run : run)) run += w;
    else {
      if (run) out.push(run);
      run = '';
      out.push(w);
    }
  }
  if (run) out.push(run);
  return out;
}

export function wordErrorRate(reference, hypothesis) {
  const a = normalizeWords(reference);
  const b = normalizeWords(hypothesis);
  if (!a.length) return b.length ? 1 : 0;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] / a.length;
}
