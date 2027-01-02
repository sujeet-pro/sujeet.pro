// ComfyUI render sets: raw-render cache → finalize → deterministic checks → vision QA → retry the whole set with a new seed.
import fs from 'node:fs';
import path from 'node:path';
import { config, THEME } from '../config.mjs';
import { comfyUp, freeMemory, render, verifyModels } from './comfyui.mjs';
import { pipelinePrompt } from './guidelines.mjs';
import { edgeSteps, finalize, luminanceStats, matchBackdrop } from './imaging.mjs';
import { record } from './lock.mjs';
import { chat, hasModel, ollamaUp, unload, unloadAll } from './ollama.mjs';
import { renderSize } from './plan.mjs';
import { ensureDir, genPath, sha256 } from './post.mjs';
import { renderSets } from './sets.mjs';
import { fail, log, warn } from './log.mjs';

const STEP = 'images';

const QA_SCHEMA = {
  type: 'object',
  properties: {
    hasText: { type: 'boolean' },
    hasPeople: { type: 'boolean' },
    themeMatches: { type: 'boolean' },
    sceneMatches: { type: 'boolean' },
    hasBackdropEdge: { type: 'boolean' },
    artifacts: { type: 'array', items: { type: 'string' } },
    score: { type: 'number' },
    issues: { type: 'array', items: { type: 'string' } },
    about: { type: 'string' },
  },
  required: ['hasText', 'hasPeople', 'themeMatches', 'sceneMatches', 'hasBackdropEdge', 'artifacts', 'score', 'issues', 'about'],
};

/**
 * Size and theme brightness for every image. Plain-backdrop styles are also checked for seams: a backdrop
 * edge crosses the frame (two or more sides step), while a cast shadow leaves it on one side. Images that
 * `blend` into the page must also have page-like edges, and fail on a step on any side.
 */
export async function deterministicCheck(file, { width, height, theme, plain, blend }, qa) {
  const stats = await luminanceStats(file);
  const issues = [];
  if (stats.width !== width || stats.height !== height) issues.push(`size ${stats.width}x${stats.height}`);
  if (theme === 'light') {
    if (stats.mean < qa.light.minMeanLuminance) issues.push(`too dark for the light theme (mean ${stats.mean.toFixed(2)})`);
    if (blend && stats.edge < qa.light.minEdgeLuminance) issues.push(`edges too dark for the light page (edge ${stats.edge.toFixed(2)})`);
  } else if (theme === 'dark') {
    if (stats.mean > qa.dark.maxMeanLuminance) issues.push(`too bright for the dark theme (mean ${stats.mean.toFixed(2)})`);
    if (blend && stats.edge > qa.dark.maxEdgeLuminance) issues.push(`edges too bright for the dark page (edge ${stats.edge.toFixed(2)})`);
  }
  if (plain) {
    const sides = Object.entries(await edgeSteps(file)).filter(([, v]) => v > qa.maxEdgeStep);
    if (sides.length >= (blend ? 1 : 2)) issues.push(`backdrop edge or seam at ${sides.map(([k, v]) => `${k} (${v.toFixed(3)})`).join(', ')}`);
  }
  return { stats, issues };
}

/** Only the hard checks and the score decide; artifacts and nits are kept as notes in qa.json. */
export function visionVerdict(qa, job, minScore) {
  const issues = [];
  if (qa.hasText) issues.push('text detected');
  if (qa.hasPeople) issues.push('people detected');
  if (!qa.themeMatches) issues.push(`does not read as ${job.theme}`);
  if (!qa.sceneMatches) issues.push('does not match the intended scene');
  if (job.plain && qa.hasBackdropEdge) issues.push('visible backdrop edge');
  if (qa.score < minScore) issues.push(`score ${qa.score} < ${minScore}`);
  return { issues, notes: [...(qa.artifacts ?? []), ...(qa.issues ?? [])] };
}

/** The real renderer and reviewer: ComfyUI (raw-render cache → finalize → deterministic checks), then vision QA. */
async function comfyDeps(target, preset, opts) {
  if (!(await comfyUp())) throw new Error(`ComfyUI is not reachable at ${config.comfyui.url} (set COMFYUI_URL)`);
  await verifyModels(preset.comfyui.model);
  const useVision = !opts.noQa;
  if (useVision) {
    if (!(await ollamaUp())) throw new Error(`Ollama is not reachable at ${config.ollama.url}; pass --no-qa to skip vision checks`);
    if (!(await hasModel(config.ollama.visionModel))) throw new Error(`vision model ${config.ollama.visionModel} is not installed in Ollama`);
  }
  const qaSystem = pipelinePrompt('vision-qa');
  const cacheDir = ensureDir(genPath(target, 'cache', 'images'));

  const renderOne = async (item) => {
    const { job, seed, attempt, maxAttempts } = item;
    const size = renderSize(job.width, job.height, preset.render.megapixels);
    log(STEP, `${job.label}: attempt ${attempt}/${maxAttempts}, ${size.width}x${size.height}, seed ${seed}…`);
    const t0 = Date.now();
    // Raw renders are cached by prompt + size + seed + model, so changing the finish never re-renders.
    const rawKey = sha256(JSON.stringify([job.prompt, size.width, size.height, seed, preset.comfyui])).slice(0, 16);
    const rawFile = path.join(cacheDir, `raw-${rawKey}.png`);
    const cached = fs.existsSync(rawFile);
    let png;
    if (cached) png = fs.readFileSync(rawFile);
    else {
      png = await render({ prompt: job.prompt, ...size, seed }, { ...preset.comfyui, filenamePrefix: `${preset.comfyui.filenamePrefix}/${job.slug}` });
      fs.writeFileSync(rawFile, png);
    }
    item.file = path.join(cacheDir, `${job.label}.a${attempt}.${job.format}`);
    const bg = THEME[job.theme].background;
    let out = await finalize(png, job, bg);
    if (job.matchBackdrop) out = await matchBackdrop(out, bg, job.theme, { format: job.format, quality: job.quality, maxGain: preset.finish.maxGain });
    fs.writeFileSync(item.file, out);
    const { stats, issues } = await deterministicCheck(item.file, { ...job, blend: job.matchBackdrop }, preset.qa);
    item.issues.push(...issues);
    log(STEP, `  ${cached ? 'cached render' : `rendered in ${Math.round((Date.now() - t0) / 1000)}s`} (edge ${stats.edge.toFixed(2)}, mean ${stats.mean.toFixed(2)})${issues.length ? ` — ${issues.join('; ')}` : ''}`);
  };

  return {
    async render(items) {
      // Text and vision models are unloaded first: the image model needs the memory.
      await unloadAll();
      for (const item of items) await renderOne(item);
      if (config.comfyui.freeAfterBatch) await freeMemory();
    },
    async review(items) {
      if (!useVision || !items.length) return;
      for (const item of items) {
        const qa = await chat({
          model: config.ollama.visionModel,
          system: qaSystem,
          prompt: `Intended theme: ${item.job.theme}\nPlain backdrop required: ${item.job.plain ? 'yes' : 'no'}\nIntended scene: ${item.job.scene}`,
          images: [item.file],
          format: QA_SCHEMA,
          temperature: 0,
        });
        const { issues, notes } = visionVerdict(qa, item.job, preset.qa.minVisionScore);
        item.issues.push(...issues);
        item.vision = qa;
        item.notes = notes;
        if (issues.length) warn(STEP, `  ✗ ${item.job.label}: ${issues.join('; ')}`);
        else log(STEP, `  ✓ ${item.job.label} (score ${qa.score})`);
        if (qa.about) log(STEP, `    reads as: ${qa.about}`);
      }
      await unload(config.ollama.visionModel);
    },
  };
}

/** Run render sets; writes nothing outside .gen/cache. `deps` is replaceable for tests. */
export async function renderComfy(target, sets, preset, opts = {}, deps) {
  if (!sets.length) return [];
  return renderSets(target.id, sets, deps ?? (await comfyDeps(target, preset, opts)), { maxAttempts: config.images.maxAttempts, reroll: opts.reroll });
}

export function logQa(target, results) {
  const file = genPath(target, 'images', 'qa.json');
  const qaLog = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  for (const i of results.flatMap((r) => r.history)) {
    (qaLog[i.job.label] ??= []).push({
      attempt: i.attempt,
      seed: i.seed,
      passed: !i.issues.length,
      issues: i.issues,
      notes: i.notes ?? [],
      vision: i.vision ?? null,
      at: new Date().toISOString(),
    });
  }
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, `${JSON.stringify(qaLog, null, 2)}\n`);
}

/** Copy one rendered variant to its output and lock it. */
export function publishItem(target, { job, file, seed, attempt, vision }, opts = {}) {
  ensureDir(path.dirname(job.out));
  fs.copyFileSync(file, job.out);
  record(target, job.key, job.inputHash, [path.relative(target.dir, job.out)], {
    seed,
    attempt,
    visionScore: vision?.score ?? null,
    visionModel: opts.noQa ? null : config.ollama.visionModel,
  });
  log(STEP, `  → ${path.relative(target.dir, job.out)}`);
}

/**
 * Render sets and publish the ones that pass, all variants or none. Returns the jobs of the failed sets.
 */
export async function renderJobs(target, sets, preset, opts = {}, deps) {
  const results = await renderComfy(target, sets, preset, opts, deps);
  if (!results.length) return [];
  logQa(target, results);
  const failed = [];
  for (const r of results) {
    if (r.passed) for (const item of r.items) publishItem(target, item, opts);
    else {
      failed.push(...r.set.jobs);
      fail(STEP, `${r.set.id}: no passing set after ${config.images.maxAttempts} attempts; nothing published (see .gen/images/qa.json and .gen/cache/images/)`);
    }
  }
  return failed;
}
