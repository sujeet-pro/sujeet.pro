// Best-of-N takes: score each measured take, keep the best, add seeds while none passes. Pure logic.

/** Words per minute of one sentence, counting the pause that follows it (the profile band is an overall pace). */
export const paceOf = (words, speechSec, gapSec) => (speechSec > 0 ? (words * 60) / (speechSec + gapSec) : 0);

/**
 * take    : { wer|null, wpm, pitchHz|null, spreadSt|null, clipped }
 * context : { words, band: [lo, hi], refPitchHz|null, pitchTolerance, werMax, maxTempoChange,
 *             minWords, minWordsForProsody, spreadSemitones: [lo, hi], rateSlack }
 * Returns { pass, fails: [reason], score } — lower score is better.
 */
export function scoreTake(take, ctx) {
  const fails = [];
  let score = 0;
  const prosody = ctx.words >= ctx.minWordsForProsody;

  if (take.wer !== null && take.wer !== undefined) {
    score += take.wer * 10;
    if (ctx.words >= ctx.minWords && take.wer > ctx.werMax) fails.push('wer');
  }
  if (take.clipped) {
    score += 5;
    fails.push('clipping');
  }
  if (take.pitchHz && ctx.refPitchHz) {
    const off = Math.abs(take.pitchHz / ctx.refPitchHz - 1);
    score += (off / ctx.pitchTolerance) * 0.5;
    if (off > ctx.pitchTolerance) fails.push('pitch');
  }
  if (prosody && take.spreadSt !== null && take.spreadSt !== undefined) {
    const [lo, hi] = ctx.spreadSemitones;
    const off = Math.max(0, lo - take.spreadSt, take.spreadSt - hi);
    score += off * 0.3;
    if (off > 0) fails.push(take.spreadSt < lo ? 'monotone' : 'erratic');
  }
  if (prosody) {
    const [lo, hi] = ctx.band;
    const mid = (lo + hi) / 2;
    score += (Math.abs(take.wpm - mid) / mid) * 2;
    const slack = (1 + ctx.maxTempoChange) * (1 + ctx.rateSlack);
    if (take.wpm < lo / slack || take.wpm > hi * slack) fails.push('pace');
  }
  return { pass: !fails.length, fails, score: Number(score.toFixed(3)) };
}

/** Passing takes first, then the lowest score. */
export const bestTake = (takes) => [...takes].sort((a, b) => Number(b.pass) - Number(a.pass) || a.score - b.score)[0];

/**
 * items   : [{ id, context }]
 * measure : async ([{ id, take }]) → take metrics in the same order (take is 1-based)
 * Every item gets `takes` takes in the first batch; items with no passing take get one more per round up to maxTakes.
 */
export async function selectTakes(items, measure, { takes, maxTakes }) {
  const results = new Map(items.map((i) => [i.id, []]));
  let batch = items.flatMap((i) => Array.from({ length: takes }, (_, n) => ({ id: i.id, take: n + 1 })));
  const byId = new Map(items.map((i) => [i.id, i]));
  while (batch.length) {
    const measured = await measure(batch);
    batch.forEach(({ id, take }, n) => results.get(id).push({ take, ...measured[n], ...scoreTake(measured[n], byId.get(id).context) }));
    batch = items
      .filter((i) => {
        const done = results.get(i.id);
        return done.length < maxTakes && !done.some((t) => t.pass);
      })
      .map((i) => ({ id: i.id, take: results.get(i.id).length + 1 }));
  }
  return new Map([...results].map(([id, list]) => [id, { best: bestTake(list), takes: list }]));
}

/** One tempo factor (> 1 is faster) that moves the overall pace toward the band, within ±maxChange. */
export function tempoFactor({ words, speechSec, pauseSec }, [lo, hi], maxChange) {
  const total = speechSec + pauseSec;
  if (!words || !total) return 1;
  const wpm = (words * 60) / total;
  if (wpm >= lo && wpm <= hi) return 1;
  const speechTarget = (words * 60) / (wpm < lo ? lo : hi) - pauseSec;
  const factor = speechTarget > 0 ? speechSec / speechTarget : 1 + maxChange;
  return Number(Math.max(1 - maxChange, Math.min(1 + maxChange, factor)).toFixed(4));
}

/** Gain in dB per chunk to reach the median loudness; lowered as a whole if a boost would exceed the ceiling. */
export function levelGains(chunks, { peakCeiling, maxLevelGainDb }) {
  const known = chunks.map((c) => c.lufs).filter(Number.isFinite).sort((a, b) => a - b);
  if (!known.length) return chunks.map(() => 0);
  const target = known[known.length >> 1];
  const gains = chunks.map((c) => (Number.isFinite(c.lufs) ? Math.max(-maxLevelGainDb, Math.min(maxLevelGainDb, target - c.lufs)) : 0));
  const over = Math.max(0, ...chunks.map((c, i) => (c.peak ? gains[i] + 20 * Math.log10(c.peak / peakCeiling) : 0)));
  return gains.map((g) => Number((g - over).toFixed(2)));
}
