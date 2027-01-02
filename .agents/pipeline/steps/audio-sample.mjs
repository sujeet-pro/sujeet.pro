// The same paragraph per engine and voice profile (A/B) → .gen/audio/samples/<engine>-<profile>.mp3
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.mjs';
import { loadPronunciations } from '../lib/pronunciations.mjs';
import { ensureDir, genPath } from '../lib/post.mjs';
import { parseScript, sentenceChunks, stripAudioTags, wordCount } from '../lib/script.mjs';
import { loadReference, master, sttModelAvailable, ttsPreset } from '../lib/tts.mjs';
import { profileName, voiceSetup } from '../lib/voice-profiles.mjs';
import { planChunks, renderVoice } from '../lib/voice-render.mjs';
import { log, warn } from '../lib/log.mjs';
import { scriptFile } from './monologue.mjs';

export const name = 'audio-sample';
export const describe = 'Voice ~20 s per engine and profile (A/B) into .gen/audio/samples/';

/** The opening sentences of the script, or the preset text. */
function sampleText(post) {
  const preset = ttsPreset().sample;
  if (!fs.existsSync(scriptFile(post))) return preset.text;
  const { chapters } = parseScript(fs.readFileSync(scriptFile(post), 'utf8'));
  const text = stripAudioTags(chapters.flatMap((c) => c.paragraphs).join(' '));
  let out = '';
  for (const s of sentenceChunks(text, 1)) {
    if (out && wordCount(`${out} ${s}`) > preset.maxWords) break;
    out = out ? `${out} ${s}` : s;
  }
  return out || preset.text;
}

export async function run(post, opts = {}) {
  const preset = ttsPreset();
  const text = sampleText(post);
  const engines = opts.engine ?? Object.entries(preset.engines).filter(([, e]) => e.clone).map(([k]) => k);
  const profiles = opts.profile ?? [profileName(post)];
  const runs = engines.flatMap((engine) => profiles.map((profile) => ({ engine, profile })));
  if (opts.dryRun) {
    log(name, `would voice ${wordCount(text)} words as ${runs.map((r) => `${r.engine}-${r.profile}`).join(', ')}`);
    return { status: 'skipped' };
  }
  const outDir = ensureDir(genPath(post, 'audio', 'samples'));
  const cacheDir = genPath(post, 'cache', 'audio-sample');
  if (opts.force) fs.rmSync(cacheDir, { recursive: true, force: true });
  ensureDir(cacheDir);
  const stt = sttModelAvailable();
  if (!stt) warn(name, `transcript QA skipped: ${config.tts.sttModel} is not downloaded`);
  const indexFile = path.join(outDir, 'samples.json');
  const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : {};
  for (const r of runs) {
    const setup = voiceSetup(post, r);
    const { engine, profile, params } = setup;
    const reference = loadReference(engine);
    const chunks = planChunks([{ paragraphs: [text] }], { pronunciations: loadPronunciations(post), params, engine, profile });
    const stem = `${r.engine}-${r.profile}`;
    const wav = path.join(cacheDir, `sample-${stem}.wav`);
    const render = await renderVoice({ chunks, engine, profile, reference, cacheDir, wav, stt });
    const loudness = master(wav, path.join(outDir, `${stem}.mp3`));
    index[stem] = { params, reference: reference.refAudio, durationSec: render.durationSec, delivery: render.delivery, transcript: render.transcript, loudness, sentences: render.sentences };
    log(name, `  ${stem}.mp3: ${render.durationSec.toFixed(0)}s, ${render.delivery.wpm} wpm, ${render.delivery.pitchHz} Hz, WER ${render.transcript.meanWer ?? 'n/a'}, ${loudness.integratedLufs} LUFS, ${loudness.truePeakDbtp} dBTP`);
  }
  fs.writeFileSync(indexFile, `${JSON.stringify(index, null, 2)}\n`);
  fs.writeFileSync(path.join(outDir, 'text.txt'), `${text}\n`);
  log(name, `${post.id}: compare the samples in .gen/audio/samples/, then set defaultEngine in presets/tts.json (or TTS_ENGINE)`);
  return { status: 'done' };
}
