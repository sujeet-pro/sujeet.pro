// Signal measurements on mono PCM16: speech bounds, pitch (YIN), clipping. No dependencies, no models.

export const toFloat = (pcm) => Float32Array.from({ length: pcm.length >> 1 }, (_, i) => pcm.readInt16LE(i * 2) / 32768);

export function toPcm(samples, gain = 1) {
  const out = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * gain * 32768))), i * 2);
  return out;
}

export const peak = (samples) => samples.reduce((m, s) => Math.max(m, Math.abs(s)), 0);

/** `[start, end)` samples of the part louder than the threshold, in 10 ms frames. */
export function speechBounds(samples, rate, thresholdDb) {
  const frame = Math.max(1, Math.round(rate / 100));
  const min = 10 ** (thresholdDb / 20);
  const loud = (from) => {
    let sum = 0;
    const to = Math.min(samples.length, from + frame);
    for (let i = from; i < to; i++) sum += samples[i] ** 2;
    return Math.sqrt(sum / Math.max(1, to - from)) >= min;
  };
  let start = 0;
  while (start < samples.length && !loud(start)) start += frame;
  if (start >= samples.length) return [0, 0];
  let end = Math.floor((samples.length - 1) / frame) * frame;
  while (end > start && !loud(end)) end -= frame;
  return [start, Math.min(samples.length, end + frame)];
}

/** Cut edge silence, keeping a short padding with a fade on both sides. */
export function trimSilence(samples, rate, { thresholdDb, padMs, fadeMs }) {
  const [a, b] = speechBounds(samples, rate, thresholdDb);
  const pad = Math.round((rate * padMs) / 1000);
  const out = samples.slice(Math.max(0, a - pad), b ? Math.min(samples.length, b + pad) : 0);
  const fade = Math.min(Math.round((rate * fadeMs) / 1000), out.length >> 1);
  for (let i = 0; i < fade; i++) {
    out[i] *= i / fade;
    out[out.length - 1 - i] *= i / fade;
  }
  return out;
}

/** Three or more full-scale samples in a row. */
export function isClipped(samples) {
  let run = 0;
  for (const s of samples) {
    run = Math.abs(s) >= 0.999 ? run + 1 : 0;
    if (run >= 3) return true;
  }
  return false;
}

export function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const F0_MIN = 60;
const F0_MAX = 350;
const YIN_THRESHOLD = 0.15;

/** F0 of every voiced 40 ms frame (20 ms hop), by YIN on an ~8 kHz downsample. */
export function pitchTrack(samples, rate) {
  const step = Math.max(1, Math.round(rate / 8000));
  const sr = rate / step;
  const x = new Float32Array(Math.floor(samples.length / step));
  for (let i = 0; i < x.length; i++) {
    let sum = 0;
    for (let k = 0; k < step; k++) sum += samples[i * step + k];
    x[i] = sum / step;
  }
  const win = Math.round(sr * 0.04);
  const hop = Math.round(sr * 0.02);
  const tauMin = Math.floor(sr / F0_MAX);
  const tauMax = Math.ceil(sr / F0_MIN);
  const d = new Float64Array(tauMax + 1);
  const out = [];
  for (let at = 0; at + win + tauMax < x.length; at += hop) {
    let energy = 0;
    for (let i = 0; i < win; i++) energy += x[at + i] ** 2;
    if (Math.sqrt(energy / win) < 0.01) continue;
    let running = 0;
    let best = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      let diff = 0;
      for (let i = 0; i < win; i++) diff += (x[at + i] - x[at + i + tau]) ** 2;
      running += diff;
      d[tau] = running ? (diff * tau) / running : 1;
    }
    for (let tau = tauMin; tau < tauMax; tau++) {
      if (d[tau] >= YIN_THRESHOLD) continue;
      while (tau + 1 < tauMax && d[tau + 1] < d[tau]) tau++;
      best = tau;
      break;
    }
    if (!best) continue;
    // Parabolic interpolation around the dip.
    const [l, c, r] = [d[best - 1], d[best], d[best + 1]];
    const shift = l + r - 2 * c ? (l - r) / (2 * (l + r - 2 * c)) : 0;
    out.push(sr / (best + shift));
  }
  return out;
}

/** Median F0 (Hz) and its spread (standard deviation in semitones, octave errors dropped). */
export function pitchStats(samples, rate) {
  const track = pitchTrack(samples, rate);
  if (track.length < 5) return { pitchHz: null, spreadSt: null };
  const mid = median(track);
  const st = track.map((f) => 12 * Math.log2(f / mid)).filter((v) => Math.abs(v) < 9);
  const mean = st.reduce((n, v) => n + v, 0) / st.length;
  const spread = Math.sqrt(st.reduce((n, v) => n + (v - mean) ** 2, 0) / st.length);
  return { pitchHz: Number(mid.toFixed(1)), spreadSt: Number(spread.toFixed(2)) };
}
