#!/usr/bin/env node
// Unified post-publish media pipeline orchestrator.
//
//   npm run media -- --slug <slug> [--only images|audio|pdf] [--dry-run] [--force] [--allow-draft] [--step]
//   npm run media -- --all         [--only images|audio|pdf] [--dry-run] [--force]
//
// Runs sequentially (never overlaps heavy LLM + image models in unified memory):
//   1. images -> social/cover-prompts.json (cover + thumbnail) via scripts/cover.mjs
//   2. audio  -> audio/script.json -> audio/episode.mp3 + chapters.json via scripts/render-audio.mjs
//   3. pdf    -> exports/<slug>.pdf via scripts/render-pdf.mjs
//
// Safety rules:
// - Never generates binaries for unpublished articles unless --allow-draft is passed (outputs not committable).
// - Skips resources whose inputHash + outputHash match generated.lock.json (unless --force).
// - Never passes --force to audio implicitly when --all is used (Kokoro synthesis is non-deterministic).
// - One failing step does not abort remaining steps; exits non-zero if any step failed.
// - Never runs in CI.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

import { spConfig } from '../sp.config.ts';
import { COLLECTION_DIRS, resolveArticleDir } from '../src/lib/articles/frontmatter.ts';
import { GeneratedLockSchema } from '../src/lib/articles/schema.ts';
import { computeCoverInputHash, computeCoverToolVersion, sha256 } from './cover.mjs';
import { computeAudioInputHash, computeToolVersion as computeAudioToolVersion } from './render-audio.mjs';
import { computePdfInputHash, computeToolVersion as computePdfToolVersion } from './render-pdf.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PIPELINES = ['images', 'audio', 'pdf'];
const OLLAMA_HOST = (process.env.OLLAMA_HOST || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434')
  .replace(/\/+$/, '')
  .replace(/^(?!https?:\/\/)/, 'http://');

function fail(msg) {
  console.error(`[media] ERROR: ${msg}`);
  process.exit(1);
}

function parseArgs(argv) {
  const o = { slug: null, all: false, only: null, dryRun: false, force: false, allowDraft: false, step: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--slug') o.slug = argv[++i];
    else if (a === '--all') o.all = true;
    else if (a === '--only') {
      o.only = argv[++i];
      if (!PIPELINES.includes(o.only)) fail(`--only must be one of: ${PIPELINES.join(', ')}`);
    } else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--force') o.force = true;
    else if (a === '--allow-draft') o.allowDraft = true;
    else if (a === '--step') o.step = true;
    else if (a === '-h' || a === '--help') {
      console.log('Usage: npm run media -- (--slug <slug> | --all) [--only images|audio|pdf] [--dry-run] [--force] [--allow-draft] [--step]');
      process.exit(0);
    } else fail(`unknown argument: ${a}`);
  }
  if (!o.slug && !o.all) fail('specify --slug <slug> or --all');
  if (o.slug && o.all) fail('use either --slug or --all, not both');
  if (o.all && o.allowDraft) fail('--allow-draft is only allowed with --slug');
  return o;
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function readLock(dir) {
  const p = path.join(dir, 'generated.lock.json');
  if (!fs.existsSync(p)) return { schemaVersion: 1, artifacts: {} };
  try {
    return GeneratedLockSchema.parse(readJson(p));
  } catch {
    return { schemaVersion: 1, artifacts: {} };
  }
}

function fileMatches(dir, rel, lock, pipeline, inputHash) {
  const e = lock.artifacts[rel];
  const abs = path.join(dir, rel);
  return Boolean(e && e.pipeline === pipeline && e.inputHash === inputHash && fs.existsSync(abs) && sha256(fs.readFileSync(abs)) === e.outputHash);
}

function planImages(dir, manifest, lock, opts) {
  if (manifest.phase !== 'published' && !opts.allowDraft) {
    return { action: 'skip', reason: `phase is "${manifest.phase}" (post-publish only)` };
  }
  if (opts.all && !manifest.features?.thumbnails) {
    return { action: 'skip', reason: 'features.thumbnails is false' };
  }
  const promptsPath = path.join(dir, 'social/cover-prompts.json');
  if (!fs.existsSync(promptsPath)) {
    return { action: 'skip', reason: `missing social/cover-prompts.json (run npm run cover:prompts -- ${manifest.slug})` };
  }
  const doc = readJson(promptsPath);
  const toolVersion = computeCoverToolVersion();
  const stale = [];
  let enabledCount = 0;
  for (const name of ['cover', 'thumbnail']) {
    const e = doc[name];
    if (!e || e.enabled === false) continue;
    enabledCount++;
    const rel = e.file ?? (name === 'cover' ? 'social/ai-cover.png' : 'social/ai-thumbnail.png');
    const hash = computeCoverInputHash({ ...e, file: rel }, toolVersion);
    if (opts.force || !fileMatches(dir, rel, lock, 'cover', hash)) stale.push(name);
  }
  if (enabledCount === 0) return { action: 'skip', reason: 'all image entries disabled (enabled: false)' };
  if (stale.length === 0) return { action: 'skip', reason: 'up to date' };
  return { action: 'run', reason: opts.force ? `forced (${stale.join(', ')})` : `missing/stale (${stale.join(', ')})` };
}

function planAudio(dir, manifest, lock, opts) {
  if (manifest.phase !== 'published' && !opts.allowDraft) {
    return { action: 'skip', reason: `phase is "${manifest.phase}" (post-publish only)` };
  }
  if (opts.all && !manifest.features?.audio) {
    return { action: 'skip', reason: 'features.audio is false' };
  }
  const scriptPath = path.join(dir, 'audio/script.json');
  if (!fs.existsSync(scriptPath)) {
    return { action: 'skip', reason: 'missing audio/script.json' };
  }
  if (opts.force && opts.slug) return { action: 'run', reason: 'forced' };
  const inputHash = computeAudioInputHash(fs.readFileSync(scriptPath, 'utf8'), spConfig.audio, computeAudioToolVersion());
  const fresh =
    fileMatches(dir, 'audio/episode.mp3', lock, 'audio', inputHash) &&
    fileMatches(dir, 'audio/chapters.json', lock, 'audio', inputHash);
  return fresh ? { action: 'skip', reason: 'up to date' } : { action: 'run', reason: 'missing/stale' };
}

function planPdf(dir, manifest, lock, opts) {
  if (manifest.phase !== 'published' && !opts.allowDraft) {
    return { action: 'skip', reason: `phase is "${manifest.phase}" (post-publish only)` };
  }
  if (opts.all && !manifest.features?.pdf) {
    return { action: 'skip', reason: 'features.pdf is false' };
  }
  if (opts.force) return { action: 'run', reason: 'forced' };
  const inputHash = computePdfInputHash(dir, computePdfToolVersion());
  const fresh = fileMatches(dir, `exports/${manifest.slug}.pdf`, lock, 'pdf', inputHash);
  return fresh ? { action: 'skip', reason: 'up to date' } : { action: 'run', reason: 'missing/stale' };
}

async function askStep(slug, pipeline, reason) {
  if (!process.stdin.isTTY) return 'y';
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ans = await new Promise((resolve) => {
    rl.question(`[media] Next: ${slug} / ${pipeline} (${reason}). Run? [Y/s=skip/q=quit] `, resolve);
  });
  rl.close();
  const c = String(ans).trim().toLowerCase();
  if (c === 'q') return 'q';
  if (c === 's' || c === 'n') return 's';
  return 'y';
}

async function checkPrereqs(pipeline) {
  if (pipeline === 'images') {
    const bin = process.env.AI_IMAGE_BIN || path.join(process.env.HOME || '', 'installations/ai-cmd/ai-image');
    const onPath = spawnSync('which', ['ai-image'], { encoding: 'utf8' }).status === 0;
    if (!onPath && !fs.existsSync(bin)) return 'ai-image not found (set AI_IMAGE_BIN or add ~/installations/ai-cmd to PATH)';
  }
  if (pipeline === 'audio') {
    for (const tool of ['uv', 'ffmpeg']) {
      if (spawnSync('which', [tool], { encoding: 'utf8' }).status !== 0) return `${tool} not found on PATH (run: bash scripts/setup-audio.sh)`;
    }
  }
  return null;
}

function runPipeline(slug, pipeline, opts) {
  let script = '';
  let args = [];
  if (pipeline === 'images') {
    script = 'scripts/cover.mjs';
    args = ['render', slug];
    if (opts.allowDraft) args.push('--allow-draft');
    if (opts.force) args.push('--force');
  } else if (pipeline === 'audio') {
    script = 'scripts/render-audio.mjs';
    args = ['--slug', slug];
    if (opts.allowDraft) args.push('--allow-draft');
    // Never pass --force implicitly with --all (Kokoro synthesis is non-deterministic).
    if (opts.force && opts.slug) args.push('--force');
  } else {
    script = 'scripts/render-pdf.mjs';
    args = ['--slug', slug];
    if (opts.allowDraft) args.push('--allow-draft');
    if (opts.force) args.push('--force');
  }
  const res = spawnSync(process.execPath, [path.join(REPO_ROOT, script), ...args], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });
  return res.status === 0;
}

function printOllamaHint() {
  return spawnSync('curl', ['-sf', '--max-time', '1', `${OLLAMA_HOST}/api/version`], { stdio: 'ignore' }).status === 0;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const targetPipelines = opts.only ? [opts.only] : PIPELINES;
  const resolved = opts.slug ? resolveArticleDir(REPO_ROOT, opts.slug) : undefined;
  if (opts.slug && !resolved) {
    fail(`unknown slug "${opts.slug}"`);
  }
  const dirs = opts.slug
    ? [resolved.dir]
    : COLLECTION_DIRS.flatMap((col) => {
        const colDir = path.join(REPO_ROOT, 'src', col);
        if (!fs.existsSync(colDir)) return [];
        return fs
          .readdirSync(colDir, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => path.join(colDir, d.name));
      }).sort();

  const plan = [];
  for (const dir of dirs) {
    const mf = path.join(dir, 'article.json');
    if (!fs.existsSync(mf)) continue;
    const manifest = readJson(mf);
    const lock = readLock(dir);
    for (const pipeline of targetPipelines) {
      const decision =
        pipeline === 'images'
          ? planImages(dir, manifest, lock, opts)
          : pipeline === 'audio'
            ? planAudio(dir, manifest, lock, opts)
            : planPdf(dir, manifest, lock, opts);
      // In --all mode keep the plan output focused on published articles or actionable runs.
      if (opts.all && decision.action === 'skip' && manifest.phase !== 'published') continue;
      plan.push({ slug: manifest.slug, pipeline, ...decision });
    }
  }

  const toRun = plan.filter((p) => p.action === 'run');
  if (opts.dryRun || opts.slug || toRun.length > 0) {
    console.log('\n[media] Plan:');
    for (const p of plan) {
      const mark = p.action === 'run' ? 'RUN ' : 'skip';
      console.log(`  ${mark}  ${p.slug}  ${p.pipeline.padEnd(6)}  ${p.reason}`);
    }
    console.log(`[media] ${toRun.length} step(s) to run, ${plan.length - toRun.length} skipped.\n`);
  } else {
    console.log('[media] all published opted-in media is up to date.');
  }

  if (opts.dryRun || toRun.length === 0) return;

  if (opts.allowDraft) {
    console.error('[media] WARNING: --allow-draft is active; outputs must not be committed.');
  }
  if (!printOllamaHint() && targetPipelines.includes('images')) {
    console.error(`[media] note: Ollama at ${OLLAMA_HOST} is not reachable (only needed for cover:prompts, not cover:render).`);
  }

  const results = [];
  for (const step of toRun) {
    if (opts.step) {
      const ans = await askStep(step.slug, step.pipeline, step.reason);
      if (ans === 'q') {
        results.push({ ...step, status: 'stopped' });
        break;
      }
      if (ans === 's') {
        results.push({ ...step, status: 'skipped' });
        continue;
      }
    }
    const missing = await checkPrereqs(step.pipeline);
    if (missing) {
      console.error(`[media] FAIL ${step.slug} / ${step.pipeline}: ${missing}`);
      results.push({ ...step, status: 'failed' });
      continue;
    }
    console.log(`\n[media] Running ${step.slug} / ${step.pipeline} (${step.reason})...`);
    const ok = runPipeline(step.slug, step.pipeline, opts);
    results.push({ ...step, status: ok ? 'ok' : 'failed' });
  }

  console.log('\n[media] Summary:');
  let failed = 0;
  for (const r of results) {
    if (r.status === 'failed') failed++;
    console.log(`  ${r.status.padEnd(7)}  ${r.slug}  ${r.pipeline}`);
  }
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  fail(e.message);
});
