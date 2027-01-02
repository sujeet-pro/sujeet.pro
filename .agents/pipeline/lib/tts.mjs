// Local speech: mlx-audio synthesis and transcription workers, WAV I/O, loudness and mastering (ffmpeg).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config, PIPELINE_DIR } from '../config.mjs';
import { fileHash } from './post.mjs';
import { ttsPreset } from './voice-profiles.mjs';

export { ttsPreset };

/** The reference clip and its transcript for a cloning engine. */
export function loadReference(engine, refAudio = config.tts.refAudio) {
  if (!engine.clone) return { refAudio: null, refHash: null, refText: '' };
  const refHash = fileHash(refAudio);
  if (!refHash) throw new Error(`voice clone reference not found: ${refAudio} (set TTS_REF_AUDIO)`);
  const refText = fs.existsSync(config.tts.refText) ? fs.readFileSync(config.tts.refText, 'utf8').trim() : '';
  return { refAudio, refHash, refText };
}

/**
 * A long-lived JSON-lines Python worker: the model is loaded on the first request and reused.
 * `request(items)` resolves to Map(key → reply) once every item has replied.
 */
function startWorker(script, init, env = {}) {
  if (!fs.existsSync(config.tts.python)) throw new Error(`mlx-audio python not found: ${config.tts.python} (set MLX_AUDIO_PYTHON)`);
  const child = spawn(config.tts.python, [path.join(PIPELINE_DIR, 'python', script)], { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, HF_HUB_OFFLINE: '1', ...env } });
  let pending = null;
  let failure = null;
  let buf = '';
  const fail = (err) => {
    failure = err;
    pending?.reject(err);
    pending = null;
  };
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line || !pending) continue;
      const reply = JSON.parse(line);
      pending.results.set(reply.key, reply);
      if (pending.results.size === pending.count) {
        pending.resolve(pending.results);
        pending = null;
      }
    }
  });
  child.on('error', fail);
  child.stdin.on('error', () => {});
  const closed = new Promise((resolve) => child.on('close', (code) => {
    if (code !== 0 || pending) fail(new Error(`${script} exited with ${code}`));
    resolve();
  }));
  child.stdin.write(`${JSON.stringify(init)}\n`);
  return {
    request(items) {
      if (failure) return Promise.reject(failure);
      const unique = [...new Map(items.map((i) => [i.key, i])).values()];
      if (!unique.length) return Promise.resolve(new Map());
      return new Promise((resolve, reject) => {
        pending = { resolve, reject, results: new Map(), count: unique.length };
        child.stdin.write(`${JSON.stringify({ items: unique })}\n`);
      });
    },
    async close() {
      child.stdin.end();
      await closed;
    },
  };
}

/** items: [{ key, text, seed, params }] → <cacheDir>/<key>.wav */
export function startSynthesizer(engine, reference, cacheDir) {
  return startWorker('tts_mlx.py', {
    model: engine.model,
    clone: !!engine.clone,
    refAudio: engine.clone ? reference.refAudio : undefined,
    refAsPath: !!engine.refAsPath,
    refText: engine.refText ? reference.refText : undefined,
    voice: engine.voice,
    langCode: engine.langCode,
    sampleRateHz: ttsPreset().mastering.sampleRateHz,
    cacheDir,
  });
}

/** items: [{ key, path }] → { key, text } */
export const startTranscriber = () => startWorker('stt_mlx.py', { model: config.tts.sttModel, language: 'en' });

/** True when the speech-to-text model is a local folder or already in the Hugging Face cache. */
export function sttModelAvailable(model = config.tts.sttModel) {
  const hasWeights = (dir) => fs.existsSync(dir) && fs.readdirSync(dir).some((f) => /\.(safetensors|npz)$/.test(f));
  if (hasWeights(model)) return true;
  const hub = process.env.HF_HUB_CACHE ?? path.join(process.env.HF_HOME ?? path.join(os.homedir(), '.cache', 'huggingface'), 'hub');
  const snapshots = path.join(hub, `models--${model.replace(/\//g, '--')}`, 'snapshots');
  return fs.existsSync(snapshots) && fs.readdirSync(snapshots).some((s) => hasWeights(path.join(snapshots, s)));
}

export function readPcm16(file) {
  const buf = fs.readFileSync(file);
  let off = 12;
  let fmt = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { channels: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
    if (id === 'data') {
      if (!fmt || fmt.bits !== 16 || fmt.channels !== 1) throw new Error(`${file}: expected mono PCM16`);
      return { rate: fmt.rate, data: buf.subarray(off + 8, off + 8 + size) };
    }
    off += 8 + size + (size % 2);
  }
  throw new Error(`${file}: no data chunk`);
}

export function wavFile(file, pcmParts, rate) {
  const dataBytes = pcmParts.reduce((n, p) => n + p.length, 0);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + dataBytes, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(dataBytes, 40);
  fs.writeFileSync(file, Buffer.concat([h, ...pcmParts]));
  return dataBytes / 2 / rate;
}

function ffmpeg(args) {
  const r = spawnSync(config.tts.ffmpeg, ['-y', '-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${(r.stderr ?? r.error?.message ?? '').slice(-400)}`);
  return r.stderr;
}

/** Any audio file → mono PCM16 WAV, optionally through an audio filter. */
export function convertWav(input, output, rate, filter) {
  ffmpeg(['-i', input, ...(filter ? ['-af', filter] : []), '-ar', String(rate), '-ac', '1', '-c:a', 'pcm_s16le', output]);
  return output;
}

/** Integrated loudness (LUFS) and true peak (dBTP) of a file, measured with ebur128. */
export function measureLoudness(file) {
  const out = ffmpeg(['-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const summary = out.slice(out.lastIndexOf('Summary:'));
  const num = (re) => Number(re.exec(summary)?.[1]);
  return { integratedLufs: num(/I:\s+(-?[\d.]+) LUFS/), truePeakDbtp: num(/Peak:\s+(-?[\d.]+|-inf) dBFS/) };
}

const withinTarget = (m, l) => Math.abs(m.integratedLufs - l.targetLufs) <= l.toleranceLu && m.truePeakDbtp <= l.truePeakDbtp;

/**
 * WAV → mono MP3: tone filters, two-pass loudnorm, then a verified ebur128 measurement. Speech with sharp
 * peaks can leave loudnorm short of the target; in that case gain into a limiter is adjusted until it fits.
 */
export function master(wav, mp3) {
  const m = ttsPreset().mastering;
  const l = m.loudness;
  const pre = `${wav}.pre.wav`;
  ffmpeg(['-i', wav, '-af', m.filter, '-c:a', 'pcm_f32le', pre]);
  const encode = (af) => {
    ffmpeg(['-i', pre, '-af', af, '-ar', String(m.sampleRateHz), '-ac', '1', '-c:a', 'libmp3lame', '-b:a', `${m.bitrateKbps}k`, '-map_metadata', '-1', '-write_xing', '1', mp3]);
    return measureLoudness(mp3);
  };
  // Lossy encoding raises true peaks a little, so aim below the ceiling.
  const norm = `loudnorm=I=${l.targetLufs}:TP=${l.truePeakDbtp - 0.5}:LRA=${l.lra}`;
  const first = ffmpeg(['-i', pre, '-af', `${norm}:print_format=json`, '-f', 'null', '-']);
  const p = JSON.parse(first.slice(first.lastIndexOf('{'), first.lastIndexOf('}') + 1));
  let method = 'loudnorm';
  let result = encode(`${norm}:measured_I=${p.input_i}:measured_TP=${p.input_tp}:measured_LRA=${p.input_lra}:measured_thresh=${p.input_thresh}:offset=${p.target_offset}:linear=true`);
  let gain = l.targetLufs - Number(p.input_i);
  let margin = 0.7;
  for (let i = 0; i < 6 && !withinTarget(result, l); i++) {
    method = 'gain+limiter';
    result = encode(`volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=${(10 ** ((l.truePeakDbtp - margin) / 20)).toFixed(4)}:attack=3:release=60:level=disabled`);
    gain += l.targetLufs - result.integratedLufs;
    if (result.truePeakDbtp > l.truePeakDbtp) margin += result.truePeakDbtp - l.truePeakDbtp + 0.2;
  }
  fs.rmSync(pre, { force: true });
  return { ...result, targetLufs: l.targetLufs, maxTruePeakDbtp: l.truePeakDbtp, method, withinTarget: withinTarget(result, l) };
}
