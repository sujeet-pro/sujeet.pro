// Voice scoring, take selection and signal helpers, with stubbed measurements (no models).
import assert from 'node:assert/strict';
import test from 'node:test';
import { isClipped, pitchStats, trimSilence } from '../lib/audio-analysis.mjs';
import { sentenceChunks } from '../lib/script.mjs';
import { bestTake, levelGains, scoreTake, selectTakes, tempoFactor } from '../lib/takes.mjs';
import { ttsPreset } from '../lib/voice-profiles.mjs';
import { planChunks } from '../lib/voice-render.mjs';

const context = { words: 12, band: [155, 165], refPitchHz: 118, pitchTolerance: 0.12, werMax: 0.15, maxTempoChange: 0.06, minWords: 4, minWordsForProsody: 6, spreadSemitones: [1.2, 5.5], rateSlack: 0.15 };
const good = { wer: 0, wpm: 160, pitchHz: 120, spreadSt: 2.8, clipped: false };

test('a clean take passes', () => {
  assert.deepEqual(scoreTake(good, context).fails, []);
});

test('each defect fails the take', () => {
  const fails = (over) => scoreTake({ ...good, ...over }, context).fails;
  assert.deepEqual(fails({ wer: 0.3 }), ['wer']);
  assert.deepEqual(fails({ pitchHz: 165 }), ['pitch']);
  assert.deepEqual(fails({ spreadSt: 0.5 }), ['monotone']);
  assert.deepEqual(fails({ spreadSt: 7 }), ['erratic']);
  assert.deepEqual(fails({ wpm: 260 }), ['pace']);
  assert.deepEqual(fails({ clipped: true }), ['clipping']);
});

test('short sentences skip WER, spread and pace', () => {
  assert.equal(scoreTake({ ...good, wer: 1, spreadSt: 0, wpm: 60 }, { ...context, words: 3 }).pass, true);
});

test('a missing transcript does not fail a take', () => {
  assert.equal(scoreTake({ ...good, wer: null }, context).pass, true);
});

test('a passing take beats a lower-scoring failing one', () => {
  assert.equal(bestTake([{ take: 1, pass: false, score: 0.1 }, { take: 2, pass: true, score: 0.9 }]).take, 2);
});

test('selection asks for N takes, then adds seeds only where nothing passed', async () => {
  const batches = [];
  const measure = async (batch) => {
    batches.push(batch.map((b) => `${b.id}${b.take}`));
    // "a" passes at once; "b" only on its third take; "c" never.
    return batch.map(({ id, take }) => ({ ...good, wer: id === 'a' || (id === 'b' && take === 3) ? 0 : 0.5 - take / 100 }));
  };
  const out = await selectTakes(['a', 'b', 'c'].map((id) => ({ id, context })), measure, { takes: 2, maxTakes: 4 });
  assert.deepEqual(batches, [['a1', 'a2', 'b1', 'b2', 'c1', 'c2'], ['b3', 'c3'], ['c4']]);
  assert.equal(out.get('b').best.take, 3);
  assert.equal(out.get('c').best.take, 4); // lowest WER of the failures
  assert.equal(out.get('c').best.pass, false);
});

test('tempo moves the pace toward the band within ±6 %', () => {
  assert.equal(tempoFactor({ words: 160, speechSec: 50, pauseSec: 10 }, [155, 165], 0.06), 1);
  assert.equal(tempoFactor({ words: 150, speechSec: 50, pauseSec: 10 }, [155, 165], 0.06), 1.0403);
  assert.equal(tempoFactor({ words: 100, speechSec: 50, pauseSec: 10 }, [155, 165], 0.06), 1.06);
  assert.equal(tempoFactor({ words: 220, speechSec: 50, pauseSec: 10 }, [155, 165], 0.06), 0.94);
});

test('levelling reaches the median and never exceeds the ceiling', () => {
  const opts = { peakCeiling: 0.97, maxLevelGainDb: 12 };
  assert.deepEqual(levelGains([{ lufs: -20, peak: 0.2 }, { lufs: -18, peak: 0.3 }, { lufs: -16, peak: 0.3 }], opts), [2, 0, -2]);
  const hot = levelGains([{ lufs: -24, peak: 0.9 }, { lufs: -18, peak: 0.5 }, { lufs: -18, peak: 0.5 }], opts);
  assert.ok(0.9 * 10 ** (hot[0] / 20) <= 0.971);
  assert.equal(Number((hot[0] - hot[1]).toFixed(2)), 6);
});

test('pitch, trim and clipping on a synthetic tone', () => {
  const rate = 24000;
  const samples = new Float32Array(rate * 2);
  for (let i = rate / 2; i < rate * 1.5; i++) samples[i] = 0.3 * Math.sin((2 * Math.PI * 120 * i) / rate);
  const { pitchHz, spreadSt } = pitchStats(samples, rate);
  assert.ok(Math.abs(pitchHz - 120) < 2, `pitch ${pitchHz}`);
  assert.ok(spreadSt < 0.5);
  const trimmed = trimSilence(samples, rate, { thresholdDb: -45, padMs: 30, fadeMs: 8 });
  assert.ok(Math.abs(trimmed.length / rate - 1.06) < 0.03);
  assert.equal(isClipped(samples), false);
  assert.equal(isClipped(Float32Array.from([0, 1, 1, 1, 0])), true);
});

test('sentences split on capitals and short ones merge', () => {
  assert.deepEqual(sentenceChunks('Something pages at three a.m. Your engineer knows the stack. Two weeks. Then they pick it.', 4), [
    'Something pages at three a.m.',
    'Your engineer knows the stack.',
    'Two weeks. Then they pick it.',
  ]);
  assert.deepEqual(sentenceChunks('We shipped it on Friday. Bad idea.', 4), ['We shipped it on Friday. Bad idea.']);
});

test('a tagged fragment joins its neighbour instead of being voiced alone', () => {
  const preset = ttsPreset();
  const profile = preset.profiles.life;
  const chunks = planChunks([{ paragraphs: ['The transcript says a very long scream. [chuckles] Honestly? Fair.'] }], { pronunciations: [], params: {}, engine: preset.engines.voxcpm2, profile }, preset);
  assert.deepEqual(chunks.map((c) => c.spoken), ['The transcript says a very long scream. Honestly? Fair.']);
});

test('tags become pauses and style nudges, never spoken text', () => {
  const preset = ttsPreset();
  const profile = preset.profiles.engineering;
  const chunks = planChunks(
    [{ paragraphs: ['This is the first sentence here. [curious] But is it really that simple?'] }, { paragraphs: ['A new chapter starts right here.'] }],
    { pronunciations: [], params: profile.params.voxcpm2, engine: preset.engines.voxcpm2, profile },
    preset,
  );
  assert.deepEqual(chunks.map((c) => c.pauseMs), [0, profile.gaps.sentenceMs + preset.pacing.tagPauseMs.curious, profile.gaps.chapterMs]);
  assert.ok(chunks[1].params.instruct.endsWith(', curious'));
  assert.ok(chunks.every((c) => !c.spoken.includes('[')));
});
