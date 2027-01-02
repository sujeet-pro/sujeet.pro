#!/usr/bin/env node
// Local AI cover + thumbnail (workflow: ai-guidelines/workflows/article-cover.md).
//
//   node scripts/cover.mjs prompts <slug> [--allow-draft] [--force] [--rating CODE]
//   node scripts/cover.mjs render  <slug> [--only cover|thumbnail] [--new-seed] [--seed N] [--count N] [--retries N] [--no-qa] [--rating CODE]
//
// prompts: asks the local Ollama model for a JSON answer and writes src/{blogs,ideas}/<slug>/social/cover-prompts.json
//          (cover 1200x628, thumbnail 800x450; seed null until rendered). Existing files are kept unless --force.
// render:  runs `ai-image --raw --no-lora --size WxH --chat blog-<slug> --out FILE --json` per entry, writes
//          social/ai-cover.png and social/ai-thumbnail.png (names the thumbnail pipeline, validate.mjs and
//          article-assets.ts never touch) and stores the used seed back into cover-prompts.json.
//
// Env: LOCAL_COVER_MODEL (default skyfall-story), OLLAMA_HOST / OLLAMA_BASE_URL (default http://127.0.0.1:11434),
//      AI_IMAGE_BIN (else PATH, else ~/installations/ai-cmd/ai-image).
// Dependency-free plain Node. Never run in CI.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveArticleDir } from '../src/lib/articles/frontmatter.ts';
import { GeneratedLockSchema } from '../src/lib/articles/schema.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODEL = process.env.LOCAL_COVER_MODEL || 'skyfall-story';
const HOST = (process.env.OLLAMA_HOST || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '').replace(/^(?!https?:\/\/)/, 'http://');
const NO_TEXT = 'No text, no letters, no logos.';
const ENTRIES = {
  cover: { size: '1200x628', file: 'social/ai-cover.png' },
  thumbnail: { size: '800x450', file: 'social/ai-thumbnail.png' },
};

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

export function computeCoverToolVersion() {
  const bin = process.env.AI_IMAGE_BIN || 'ai-image';
  return `ai-image+${path.basename(bin)}+cover.mjs.v2`;
}

export function computeCoverInputHash(entry, toolVersion) {
  return sha256(JSON.stringify([
    String(entry?.prompt ?? ''),
    String(entry?.size ?? ''),
    Number.isInteger(entry?.seed) ? entry.seed : null,
    String(entry?.file ?? ''),
    toolVersion,
  ]));
}

function readLock(lockPath) {
  if (!fs.existsSync(lockPath)) return { schemaVersion: 1, artifacts: {} };
  return GeneratedLockSchema.parse(JSON.parse(fs.readFileSync(lockPath, 'utf8')));
}

function upsertLock(lockPath, entries) {
  const lock = readLock(lockPath);
  for (const [rel, entry] of Object.entries(entries)) {
    const prev = lock.artifacts[rel];
    const same = prev && prev.pipeline === entry.pipeline && prev.inputHash === entry.inputHash && prev.outputHash === entry.outputHash && prev.toolVersion === entry.toolVersion;
    lock.artifacts[rel] = { ...entry, generatedAt: same ? prev.generatedAt : entry.generatedAt };
  }
  const sorted = { schemaVersion: 1, artifacts: Object.fromEntries(Object.entries(lock.artifacts).sort(([a], [b]) => (a < b ? -1 : 1))) };
  GeneratedLockSchema.parse(sorted);
  const text = JSON.stringify(sorted, null, 2) + '\n';
  if (fs.existsSync(lockPath) && fs.readFileSync(lockPath, 'utf8') === text) return false;
  fs.writeFileSync(lockPath, text);
  return true;
}

function fail(msg) {
  console.error(`cover: ${msg}`);
  process.exit(1);
}

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const o = { cmd, slug: null, allowDraft: false, force: false, newSeed: false, seed: null, only: null, count: 1, retries: 3, noQa: false, intensity: null };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--allow-draft') o.allowDraft = true;
    else if (a === '--force') o.force = true;
    else if (a === '--new-seed') o.newSeed = true;
    else if (a === '--no-qa') o.noQa = true;
    else if (a === '--count') {
      o.count = Math.max(1, Math.min(8, Number(rest[++i]) || 1));
    } else if (a === '--retries') {
      o.retries = Math.max(1, Math.min(15, Number(rest[++i]) || 3));
    } else if (a === '--rating' || a === '--intensity') {
      o.intensity = String(rest[++i] || '').trim().toLowerCase();
    } else if (a === '--seed') {
      o.seed = Number(rest[++i]);
      if (!Number.isInteger(o.seed) || o.seed < 0) fail('--seed needs a non-negative integer');
    } else if (a === '--only') {
      o.only = rest[++i];
      if (!ENTRIES[o.only]) fail('--only must be cover or thumbnail');
    } else if (a.startsWith('-')) fail(`unknown argument: ${a}`);
    else if (!o.slug) o.slug = a;
    else fail(`unexpected argument: ${a}`);
  }
  if (!['prompts', 'render'].includes(cmd) || !o.slug) {
    fail('usage: npm run cover:prompts -- <slug> [--force] | npm run cover:render -- <slug> [--only cover|thumbnail] [--new-seed] [--seed N] [--allow-draft] [--force]');
  }
  return o;
}

function loadManifest(slug) {
  const found = resolveArticleDir(REPO_ROOT, slug);
  if (!found) fail(`unknown slug "${slug}"`);
  const mf = path.join(found.dir, 'article.json');
  return { dir: found.dir, manifest: JSON.parse(fs.readFileSync(mf, 'utf8')) };
}

async function ollamaJson(system, user) {
  let res;
  try {
    const tags = await fetch(`${HOST}/api/tags`, { signal: AbortSignal.timeout(5000) });
    if (!tags.ok) fail(`Ollama at ${HOST} answered HTTP ${tags.status} on /api/tags`);
    const names = ((await tags.json()).models ?? []).map((m) => m.name);
    if (!names.includes(MODEL) && !names.includes(`${MODEL}:latest`)) {
      fail(`model "${MODEL}" is not installed on ${HOST}. Installed: ${names.join(', ') || '(none)'}. Set LOCAL_COVER_MODEL.`);
    }
    res = await fetch(`${HOST}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        stream: false,
        think: false,
        format: 'json',
        options: { temperature: 0.7, num_ctx: 8192 },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
  } catch (e) {
    fail(`Ollama is unreachable at ${HOST} (${e.cause?.code ?? e.message}). Start Ollama or set OLLAMA_HOST / OLLAMA_BASE_URL.`);
  }
  if (!res.ok) fail(`Ollama /api/chat answered HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const content = (await res.json()).message?.content ?? '';
  try {
    return JSON.parse(content);
  } catch {
    fail(`the model did not return valid JSON: ${content.slice(0, 300)}`);
  }
}

function headings(dir, manifest) {
  const entries = manifest.pages?.length ? manifest.pages.map((p) => p.entry) : ['pages/index.mdx'];
  const out = [];
  for (const e of entries) {
    const abs = path.join(dir, e);
    if (!fs.existsSync(abs)) continue;
    let fence = false;
    for (const line of fs.readFileSync(abs, 'utf8').split('\n')) {
      if (/^\s*```/.test(line)) fence = !fence;
      if (!fence && /^#{2,3}\s/.test(line)) out.push(line.replace(/^#+\s*/, '').trim());
    }
  }
  return out.slice(0, 40);
}

/** Collapses whitespace and drops pixel sizes ("1200x628") the model tends to echo into prompts. */
const oneLine = (s) =>
  String(s ?? '')
    .replace(/\b\d{3,4}\s*[x×]\s*\d{3,4}\b\s*(px|pixel)?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

function finishPrompt(p) {
  let t = oneLine(p);
  if (!/no text/i.test(t) || !/no logos/i.test(t)) t = `${t.replace(/[.\s]*$/, '.')} ${NO_TEXT}`;
  return t;
}

async function runPrompts(o) {
  const { dir, manifest } = loadManifest(o.slug);
  // Text prompts are authoring artifacts and allowed in any phase (GATE-6 / IMG-1).
  if (manifest.phase !== 'published') {
    console.error(`cover: note — ${o.slug} is "${manifest.phase}"; writing text-only prompts (do not render binaries before publish)`);
  }
  const target = path.join(dir, 'social/cover-prompts.json');
  if (fs.existsSync(target) && !o.force) {
    fail(`${path.relative(REPO_ROOT, target)} exists and may be hand-edited; pass --force to overwrite`);
  }
  const system = [
    'You write strictly SFW, artistic text-to-image prompts for technical software engineering blog covers and thumbnails.',
    'Style direction: futuristic, software-inspired, semi-realistic anime or sleek abstract concept art that artistically represents the core engineering idea. Never draw people in suggestive clothing, never produce NSFW content, and never draw UI screenshots or code text.',
    'Use natural-language sentences, no negative prompts. Describe ONE concrete visual metaphor (geometric architecture, flowing data ribbons, glowing optical bridges, crystalline nodes, stylized landscapes, lighting, depth, camera mood).',
    'Return JSON only with keys: "style" (one sentence of shared look: palette, futuristic/anime-inspired lighting, lens/depth, mood), "cover" (prompt for a wide 1200x628 hero image, rich depth and balance), "thumbnail" (prompt for an 800x450 image that reads at small size: one bold focal metaphor, uncluttered background, strong contrast).',
    'Both prompts must express the same metaphor, stay 100% SFW, and end with the exact sentence "No text, no letters, no logos." Do not name any brand.',
  ].join('\n');
  const user = [
    `Title: ${manifest.title}`,
    `Subtitle: ${manifest.subtitle ?? ''}`,
    `Summary: ${manifest.summary ?? ''}`,
    `Section headings: ${headings(dir, manifest).join(' | ')}`,
  ].join('\n');
  const started = Date.now();
  const j = await ollamaJson(system, user);
  const style = oneLine(j.style);
  if (!style || !oneLine(j.cover) || !oneLine(j.thumbnail)) fail(`the model answer lacks style/cover/thumbnail: ${JSON.stringify(j).slice(0, 300)}`);
  const withStyle = (p) => (p.includes(style) ? p : finishPrompt(p).replace(NO_TEXT, `${style} ${NO_TEXT}`));
  const doc = {
    version: 1,
    slug: o.slug,
    generatedAt: new Date().toISOString(),
    model: MODEL,
    style,
    cover: { prompt: withStyle(oneLine(j.cover)), size: ENTRIES.cover.size, seed: null, file: ENTRIES.cover.file },
    thumbnail: { prompt: withStyle(oneLine(j.thumbnail)), size: ENTRIES.thumbnail.size, seed: null, file: ENTRIES.thumbnail.file },
  };
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(doc, null, 2)}\n`);
  console.log(JSON.stringify(doc, null, 2));
  console.error(`cover: wrote ${path.relative(REPO_ROOT, target)} in ${((Date.now() - started) / 1000).toFixed(1)} s. Edit it, then run: npm run cover:render -- ${o.slug}`);
}

function resolveImageBin() {
  if (process.env.AI_IMAGE_BIN) return process.env.AI_IMAGE_BIN;
  const which = spawnSync('which', ['ai-image'], { encoding: 'utf8' });
  if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  const fallback = path.join(os.homedir(), 'installations/ai-cmd/ai-image');
  if (fs.existsSync(fallback)) return fallback;
  return fail('ai-image not found: set AI_IMAGE_BIN, put it on PATH, or install it at ~/installations/ai-cmd/ai-image');
}

function findSeed(recipe) {
  for (const k of ['seed', 'Seed']) if (Number.isInteger(recipe?.[k])) return recipe[k];
  for (const v of Object.values(recipe ?? {})) {
    if (v && typeof v === 'object') {
      const s = findSeed(v);
      if (s !== null) return s;
    }
  }
  return null;
}

function parseRecipe(stdout) {
  const t = stdout.trim();
  try {
    return JSON.parse(t);
  } catch {
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(t.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
  }
  return fail(`could not parse the ai-image --json output: ${t.slice(0, 300)}`);
}

function runRender(o) {
  const { dir, manifest } = loadManifest(o.slug);
  if (manifest.phase !== 'published') {
    if (!o.allowDraft) {
      fail(`${o.slug}: phase is "${manifest.phase}" (cover is post-publish only; publish first or pass --allow-draft)`);
    }
    console.error(`cover: WARNING — ${o.slug} is "${manifest.phase}"; outputs written with --allow-draft must not be committed`);
  }
  const promptsPath = path.join(dir, 'social/cover-prompts.json');
  if (!fs.existsSync(promptsPath)) fail(`missing ${path.relative(REPO_ROOT, promptsPath)}; run: npm run cover:prompts -- ${o.slug}`);
  const doc = JSON.parse(fs.readFileSync(promptsPath, 'utf8'));
  const lockPath = path.join(dir, 'generated.lock.json');
  const lock = readLock(lockPath);
  const toolVersion = computeCoverToolVersion();
  const lockUpdates = {};
  let bin = null;
  for (const name of o.only ? [o.only] : Object.keys(ENTRIES)) {
    const e = doc[name];
    if (!e || e.enabled === false) {
      console.error(`cover: ${name} disabled (enabled: false); skipping`);
      continue;
    }
    if (!e?.prompt || !/^\d+x\d+$/.test(e.size ?? '')) fail(`${name}: needs "prompt" and "size" (WxH) in cover-prompts.json`);
    if (!/no text/i.test(e.prompt)) fail(`${name}: prompt must state "no text, no letters, no logos"`);
    const relFile = e.file ?? ENTRIES[name].file;
    const outFile = path.join(dir, relFile);
    const seed = o.seed !== null ? o.seed : o.newSeed ? null : Number.isInteger(e.seed) ? e.seed : null;
    const inputHash = computeCoverInputHash({ ...e, file: relFile, seed }, toolVersion);
    const prevLock = lock.artifacts[relFile];
    if (
      !o.force && !o.newSeed && o.seed === null &&
      prevLock && prevLock.pipeline === 'cover' && prevLock.inputHash === inputHash &&
      fs.existsSync(outFile) && sha256(fs.readFileSync(outFile)) === prevLock.outputHash
    ) {
      console.error(`cover: ${name} up to date (inputHash ${inputHash.slice(0, 12)}); skipping`);
      continue;
    }
    if (!bin) bin = resolveImageBin();
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    const args = [e.prompt, '--pipeline', 'blog', '--size', e.size, '--chat', `blog-${o.slug}`, '--count', String(o.count), '--retries', String(o.retries), '--out', outFile, '--json'];
    if (o.intensity || e.rating || e.intensity) args.push('--rating', String(o.intensity || e.rating || e.intensity));
    if (o.noQa) args.push('--no-qa');
    if (seed !== null && o.count === 1) args.push('--seed', String(seed));
    console.error(`cover: rendering ${name} ${e.size} (pipeline=blog, count=${o.count}, qa=${o.noQa ? 'off' : `${o.retries} retries`}, ${seed === null ? 'new seed' : `seed ${seed}`}) ...`);
    const started = Date.now();
    const r = spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error) fail(`could not run ${bin}: ${r.error.message}`);
    if (r.status !== 0) fail(`ai-image failed for ${name} (exit ${r.status}): ${(r.stderr || r.stdout).slice(-600)}`);
    if (!fs.existsSync(outFile)) fail(`ai-image reported success but ${path.relative(REPO_ROOT, outFile)} is missing`);
    const parsed = parseRecipe(r.stdout);
    const chosen = Array.isArray(parsed) ? parsed[0] : parsed;
    if (Array.isArray(parsed) && parsed.length > 1) {
      console.error(`cover: generated ${parsed.length} candidates under ~/ai-gen/chats/blog-${o.slug}/thumbs/ — pick another with: npm run cover:render -- ${o.slug} --only ${name} --seed <SEED>`);
    }
    const used = findSeed(chosen);
    if (used === null) fail(`no seed found in the ai-image recipe for ${name}; image written but seed not stored`);
    e.seed = used;
    fs.writeFileSync(promptsPath, `${JSON.stringify(doc, null, 2)}\n`);
    const finalHash = computeCoverInputHash({ ...e, file: relFile, seed: used }, toolVersion);
    lockUpdates[relFile] = {
      pipeline: 'cover',
      inputHash: finalHash,
      outputHash: sha256(fs.readFileSync(outFile)),
      toolVersion,
      generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    console.error(`cover: ${path.relative(REPO_ROOT, outFile)} done in ${((Date.now() - started) / 1000).toFixed(1)} s (seed ${used})`);
  }
  if (Object.keys(lockUpdates).length) {
    const changed = upsertLock(lockPath, lockUpdates);
    console.error(`cover: lock ${changed ? 'updated' : 'unchanged'}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.cmd === 'prompts') await runPrompts(opts);
  else runRender(opts);
}
