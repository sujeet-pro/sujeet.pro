// Step 3: .gen/audio/script.md → mlx-audio (voice clone, profile of the post's kind) per sentence → best of N
// takes → levelled, paced, mastered _assets/audio/episode.mp3 + chapters.json (times + transcript for the player).
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.mjs';
import { isFresh, record } from '../lib/lock.mjs';
import { loadPronunciations } from '../lib/pronunciations.mjs';
import { assetPath, ensureDir, genPath, hashOf } from '../lib/post.mjs';
import { parseScript, stripAudioTags } from '../lib/script.mjs';
import { loadReference, master, sttModelAvailable, ttsPreset } from '../lib/tts.mjs';
import { voiceSetup } from '../lib/voice-profiles.mjs';
import { planChunks, renderVoice } from '../lib/voice-render.mjs';
import { log, warn } from '../lib/log.mjs';
import { scriptFile } from './monologue.mjs';

export const name = 'audio';
export const describe = 'Voice the monologue with mlx-audio (voice clone), check it, into _assets/audio/episode.mp3';

export async function run(post, opts = {}) {
  const file = scriptFile(post);
  if (!fs.existsSync(file)) return { status: 'skipped', note: 'no .gen/audio/script.md (run monologue first)' };
  const tts = ttsPreset();
  const setup = voiceSetup(post, { engine: opts.engine?.[0], profile: opts.profile?.[0] });
  const { engine, profile, params } = setup;
  const reference = loadReference(engine);
  const pronunciations = loadPronunciations(post);

  const { meta, chapters } = parseScript(fs.readFileSync(file, 'utf8'));
  const stt = sttModelAvailable();
  const inputHash = hashOf('audio.v3', chapters, setup.engineName, engine, setup.profileName, profile, reference.refHash, reference.refText, pronunciations, tts.chunking, tts.pacing, tts.processing, tts.mastering, tts.qa, stt ? [config.tts.sttModel, config.tts.werMax] : null);
  if (!opts.force && isFresh(post, name, inputHash)) return { status: 'skipped' };
  if (opts.dryRun) {
    log(name, `would voice ${chapters.length} chapters with ${setup.engineName} (${setup.profileName} profile)`);
    return { status: 'skipped' };
  }
  if (!stt) warn(name, `transcript QA skipped: ${config.tts.sttModel} is not downloaded. To enable it: hf download ${config.tts.sttModel}`);

  const chunks = planChunks(chapters, { pronunciations, params, engine, profile });
  const cacheDir = ensureDir(genPath(post, 'cache', 'audio'));
  log(name, `${post.id}: ${chunks.length} sentences, ${setup.engineName} (${engine.model}), ${setup.profileName} profile…`);
  const t0 = Date.now();
  const wav = path.join(cacheDir, 'episode.wav');
  const render = await renderVoice({ chunks, engine, profile, reference, cacheDir, wav, stt });
  log(name, `  voiced in ${Math.round((Date.now() - t0) / 1000)}s: ${render.delivery.wpm} wpm (band ${profile.wpm.join('–')}, tempo ${render.delivery.tempo})`);
  const [lo, hi] = profile.wpm;
  if (render.delivery.wpm < lo || render.delivery.wpm > hi) warn(name, `pace ${render.delivery.wpm} wpm stays outside the ${lo}–${hi} band after the ±${tts.processing.maxTempoChange * 100} % correction`);

  const outDir = ensureDir(assetPath(post, 'audio'));
  const mp3 = path.join(outDir, 'episode.mp3');
  const loudness = master(wav, mp3);
  const chaptersJson = {
    schemaVersion: 1,
    title: meta.title ?? post.data.title,
    voice: engine.clone ? 'sujeet-clone' : setup.engineName,
    model: engine.model,
    durationSec: render.durationSec,
    sampleRateHz: tts.mastering.sampleRateHz,
    chapters: chapters.flatMap((c, i) =>
      render.chapters[i]
        ? [
            {
              id: c.id,
              title: c.title,
              startSec: Number(render.chapters[i].startSec.toFixed(2)),
              endSec: Number(render.chapters[i].endSec.toFixed(2)),
              ...(meta.sections?.[c.id] ? { targetSectionId: meta.sections[c.id] } : {}),
              transcript: c.paragraphs.map(stripAudioTags),
            },
          ]
        : [],
    ),
  };
  fs.writeFileSync(path.join(outDir, 'chapters.json'), `${JSON.stringify(chaptersJson, null, 2)}\n`);
  const qaFile = genPath(post, 'audio', 'qa.json');
  ensureDir(path.dirname(qaFile));
  const qa = {
    engine: setup.engineName,
    model: engine.model,
    profile: setup.profileName,
    params,
    reference: render.reference,
    delivery: render.delivery,
    transcript: render.transcript,
    loudness,
    sentences: render.sentences,
  };
  fs.writeFileSync(qaFile, `${JSON.stringify(qa, null, 2)}\n`);
  record(post, name, inputHash, ['./_assets/audio/episode.mp3', './_assets/audio/chapters.json'], { engine: setup.engineName, profile: setup.profileName, durationSec: render.durationSec });
  const { integratedLufs, truePeakDbtp, withinTarget } = loudness;
  (withinTarget ? log : warn)(name, `  loudness ${integratedLufs} LUFS, true peak ${truePeakDbtp} dBTP${withinTarget ? '' : ' (outside the target)'}`);
  log(name, `${post.id}: ${Math.floor(render.durationSec / 60)}m${Math.floor(render.durationSec % 60)}s → _assets/audio/episode.mp3`);
  return { status: 'done' };
}
