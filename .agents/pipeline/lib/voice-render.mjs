// Script chapters → one WAV: a sentence per model call, best-of-N takes, trim, level, tempo, profile pauses.
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.mjs';
import { isClipped, median, peak, pitchStats, speechBounds, toFloat, toPcm, trimSilence } from './audio-analysis.mjs';
import { applyPronunciations } from './pronunciations.mjs';
import { sha256 } from './post.mjs';
import { sentenceChunks, tagSegments, wordCount } from './script.mjs';
import { levelGains, paceOf, selectTakes, tempoFactor } from './takes.mjs';
import { convertWav, measureLoudness, readPcm16, startSynthesizer, startTranscriber, ttsPreset, wavFile } from './tts.mjs';
import { wordErrorRate } from './wer.mjs';
import { log, warn } from './log.mjs';

const TAG = 'audio';

/** A paragraph's sentences with their tags; fragments under minWords join a neighbour, tags included. */
function sentences(paragraph, minWords) {
  const out = [];
  for (const segment of tagSegments(paragraph)) {
    sentenceChunks(segment.text, minWords).forEach((text, i) => {
      const tags = i === 0 ? segment.tags : [];
      const prev = out[out.length - 1];
      if (prev && (wordCount(text) < minWords || wordCount(prev.text) < minWords)) {
        prev.text = `${prev.text} ${text}`;
        prev.tags = [...prev.tags, ...tags];
      } else out.push({ text, tags });
    });
  }
  return out;
}

/** One entry per model call, in speaking order, with the pause that precedes it. */
export function planChunks(chapters, { pronunciations, params, engine, profile }, preset = ttsPreset()) {
  const { tagPauseMs, tagNudge } = preset.pacing;
  const out = [];
  chapters.forEach((chapter, ci) => {
    chapter.paragraphs.forEach((paragraph, pi) => {
      sentences(paragraph, preset.chunking.minWords).forEach(({ text, tags }, si) => {
        const nudges = engine.instruct ? tags.map((t) => tagNudge[t]).filter(Boolean) : [];
        const gap = !out.length ? 0 : si === 0 ? (pi ? profile.gaps.paragraphMs : ci ? profile.gaps.chapterMs : profile.gaps.sentenceMs) : profile.gaps.sentenceMs;
        out.push({
          chapter: ci,
          text,
          spoken: applyPronunciations(text, pronunciations),
          params: nudges.length ? { ...params, instruct: [params.instruct, ...nudges].filter(Boolean).join(', ') } : params,
          pauseMs: gap + Math.max(0, ...tags.map((t) => tagPauseMs[t] ?? 0)),
        });
      });
    });
  });
  return out;
}

const readJson = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);

/** Median pitch and spread of the reference clip. */
export function referencePitch(refAudio, cacheDir) {
  if (!refAudio) return { pitchHz: null, spreadSt: null };
  const rate = ttsPreset().mastering.sampleRateHz;
  const pcm = readPcm16(convertWav(refAudio, path.join(cacheDir, 'reference.wav'), rate));
  return pitchStats(toFloat(pcm.data), rate);
}

/** Synthesize, transcribe, measure and choose the best take of every distinct sentence. */
async function chooseTakes(chunks, { engine, profile, reference, cacheDir, refPitchHz, stt }) {
  const preset = ttsPreset();
  const qa = preset.qa;
  const rate = preset.mastering.sampleRateHz;
  const idOf = (c) => sha256(JSON.stringify([engine.model, c.params, reference.refHash, engine.refText ? reference.refText : '', c.spoken, rate])).slice(0, 20);
  for (const c of chunks) c.id = idOf(c);
  const unique = new Map(chunks.map((c) => [c.id, c]));
  const items = [...unique.values()].map((c) => ({
    id: c.id,
    context: {
      words: wordCount(c.spoken),
      band: profile.wpm,
      refPitchHz,
      pitchTolerance: profile.pitchTolerance,
      werMax: config.tts.werMax,
      maxTempoChange: preset.processing.maxTempoChange,
      minWords: qa.minWords,
      minWordsForProsody: qa.minWordsForProsody,
      spreadSemitones: qa.spreadSemitones,
      rateSlack: qa.rateSlack,
    },
  }));

  let synthesizer = null;
  let transcriber = null;
  const measure = async (batch) => {
    const takes = batch.map(({ id, take }) => {
      const c = unique.get(id);
      const key = `${id}-${take}`;
      return { key, chunk: c, seed: take * qa.seedStep, path: path.join(cacheDir, `${key}.wav`) };
    });
    const missing = takes.filter((t) => !fs.existsSync(t.path));
    if (missing.length) {
      log(TAG, `  synthesizing ${missing.length} take(s)…`);
      synthesizer ??= startSynthesizer(engine, reference, cacheDir);
      await synthesizer.request(missing.map((t) => ({ key: t.key, text: t.chunk.spoken, seed: t.seed, params: t.chunk.params })));
    }
    for (const t of takes) {
      t.hash = sha256(fs.readFileSync(t.path));
      const cached = readJson(`${t.path}.json`);
      t.transcript = cached?.wavHash === t.hash && cached.model === config.tts.sttModel ? cached.transcript : null;
    }
    const unheard = stt ? takes.filter((t) => t.transcript === null) : [];
    if (unheard.length) {
      transcriber ??= startTranscriber();
      const heard = await transcriber.request(unheard.map((t) => ({ key: t.key, path: t.path })));
      for (const t of unheard) {
        t.transcript = heard.get(t.key)?.text ?? '';
        fs.writeFileSync(`${t.path}.json`, JSON.stringify({ wavHash: t.hash, model: config.tts.sttModel, transcript: t.transcript }));
      }
    }
    return takes.map((t) => {
      const samples = toFloat(readPcm16(t.path).data);
      const [a, b] = speechBounds(samples, rate, preset.processing.trim.thresholdDb);
      const speechSec = (b - a) / rate;
      return {
        seed: t.seed,
        file: t.path,
        // The transcript may use either the written word or the pronunciation.
        wer: stt ? Number(Math.min(wordErrorRate(t.chunk.spoken, t.transcript), wordErrorRate(t.chunk.text, t.transcript)).toFixed(3)) : null,
        transcript: stt ? t.transcript : null,
        speechSec: Number(speechSec.toFixed(2)),
        wpm: Math.round(paceOf(wordCount(t.chunk.spoken), speechSec, profile.gaps.sentenceMs / 1000)),
        ...pitchStats(samples, rate),
        clipped: isClipped(samples),
      };
    });
  };

  try {
    return await selectTakes(items, measure, { takes: profile.takes, maxTakes: Math.max(profile.takes, qa.maxTakes) });
  } finally {
    await synthesizer?.close();
    await transcriber?.close();
  }
}

/**
 * Render planned chunks into `wav`. Returns chapter start/end times, the delivery measurements and one QA
 * record per sentence.
 */
export async function renderVoice({ chunks, engine, profile, reference, cacheDir, wav, stt }) {
  const preset = ttsPreset();
  const proc = preset.processing;
  const rate = preset.mastering.sampleRateHz;
  const ref = referencePitch(reference.refAudio, cacheDir);
  const chosen = await chooseTakes(chunks, { engine, profile, reference, cacheDir, refPitchHz: ref.pitchHz, stt });

  // Trim and measure each chosen take.
  const tmp = path.join(cacheDir, 'chunk.tmp.wav');
  const parts = chunks.map((c) => {
    const { best, takes } = chosen.get(c.id);
    const samples = trimSilence(toFloat(readPcm16(best.file).data), rate, proc.trim);
    wavFile(tmp, [toPcm(samples)], rate);
    return { chunk: c, best, takes, samples, lufs: measureLoudness(tmp).integratedLufs, peak: peak(samples) };
  });
  // ebur128 reports -70 for clips too short to gate.
  const gains = levelGains(parts.map((p) => ({ lufs: p.lufs > -69 ? p.lufs : NaN, peak: p.peak })), proc);
  const words = chunks.reduce((n, c) => n + wordCount(c.spoken), 0);
  const pauseSec = chunks.reduce((n, c) => n + c.pauseMs, 0) / 1000;
  const speechSec = parts.reduce((n, p) => n + p.samples.length / rate, 0);
  const tempo = tempoFactor({ words, speechSec, pauseSec }, profile.wpm, proc.maxTempoChange);

  const silence = (ms) => Buffer.alloc(Math.round((rate * ms) / 1000) * 2);
  const out = [silence(preset.pacing.leadInMs)];
  let bytes = out[0].length;
  const push = (buf) => {
    out.push(buf);
    bytes += buf.length;
  };
  const chapters = [];
  parts.forEach((p, i) => {
    push(silence(p.chunk.pauseMs));
    const at = bytes / 2 / rate;
    let pcm = toPcm(p.samples, 10 ** (gains[i] / 20));
    if (tempo !== 1) {
      wavFile(tmp, [pcm], rate);
      const fast = `${tmp}.tempo.wav`;
      pcm = Buffer.from(readPcm16(convertWav(tmp, fast, rate, `atempo=${tempo}`)).data);
      fs.rmSync(fast);
    }
    push(pcm);
    chapters[p.chunk.chapter] ??= { startSec: at };
    chapters[p.chunk.chapter].endSec = bytes / 2 / rate;
  });
  const spokenSec = bytes / 2 / rate - preset.pacing.leadInMs / 1000;
  push(silence(preset.pacing.tailMs));
  const durationSec = wavFile(wav, out, rate);
  fs.rmSync(tmp, { force: true });

  const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
  const sentences = parts.map((p, i) => {
    const { file, ...best } = p.best;
    return {
      chapter: p.chunk.chapter,
      text: p.chunk.spoken,
      ...best,
      lufs: round(p.lufs),
      gainDb: gains[i],
      tried: p.takes.map(({ take, seed, wer, wpm, pitchHz, spreadSt, clipped, pass, fails, score }) => ({ take, seed, wer, wpm, pitchHz, spreadSt, clipped, pass, fails, score })),
    };
  });
  const levelled = parts.map((p, i) => (p.lufs > -69 ? p.lufs + gains[i] : null)).filter((v) => v !== null);
  const mid = median(levelled);
  const failed = sentences.filter((s) => !s.pass);
  if (failed.length) warn(TAG, `${failed.length} sentence(s) passed no take (${[...new Set(failed.flatMap((s) => s.fails))].join(', ')}); listen to them (see qa.json)`);
  const wers = sentences.map((s) => s.wer).filter((v) => v !== null);
  return {
    durationSec: round(durationSec),
    chapters,
    sentences,
    reference: ref,
    delivery: {
      words,
      wpm: Math.round((words * 60) / spokenSec),
      band: profile.wpm,
      tempo,
      pitchHz: round(median(sentences.map((s) => s.pitchHz).filter(Boolean)), 1),
      levelSpreadLu: levelled.length ? round(Math.max(...levelled.map((v) => Math.abs(v - mid)))) : null,
      failedSentences: failed.length,
    },
    transcript: stt
      ? {
          model: config.tts.sttModel,
          werMax: config.tts.werMax,
          meanWer: round(wers.reduce((n, v) => n + v, 0) / (wers.length || 1), 3),
          failed: sentences.filter((s) => s.fails.includes('wer')).length,
        }
      : { skipped: `model ${config.tts.sttModel} is not downloaded` },
  };
}
