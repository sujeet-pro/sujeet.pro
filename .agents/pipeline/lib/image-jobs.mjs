// Turns plan entries into render work (ComfyUI jobs, social cards, imports), shared by `images` and its candidates.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { THEME } from '../config.mjs';
import { finalize, matchBackdrop } from './imaging.mjs';
import { seriesStyle } from './plan.mjs';
import { ensureDir, fileHash, genPath, hashOf } from './post.mjs';
import { deterministicCheck } from './render-comfy.mjs';
import { renderSocialTemplate, templateHash } from './templates.mjs';
import { fail, log, warn } from './log.mjs';

const STEP = 'images';

export const INCOMING_EXT = ['png', 'jpg', 'jpeg', 'webp'];
export const incomingDir = (target) => genPath(target, 'images', 'incoming');

/** A file the Antigravity agent saved: `<stem>.<png|jpg|webp>` under .gen/images/incoming/. */
export function incoming(target, ...stems) {
  for (const stem of stems) {
    for (const ext of INCOMING_EXT) {
      const f = path.join(incomingDir(target), `${stem}.${ext}`);
      if (fs.existsSync(f)) return f;
    }
  }
  return null;
}
export const incomingStem = (entry, v) => {
  if (entry.kind !== 'social') return `${entry.id}.${v.layout}.${v.theme}`;
  return entry.variants.length > 1 ? `${entry.id}.${v.layout}` : entry.id;
};
export const incomingFor = (target, entry, v) => (entry.kind === 'social' ? incoming(target, incomingStem(entry, v), entry.id) : incoming(target, incomingStem(entry, v)));

export const label = (entry, v) => [entry.id, v.layout, v.theme].filter(Boolean).join('.');
export const lockKey = (entry, v) => `images:${label(entry, v)}`;
export const abs = (target, v) => path.join(target.dir, v.file);

/** A pinned seed is part of the inputs; without one the hash is what it was before pinning existed. */
const pinned = (entry) => (entry.seed === undefined || entry.seed === null ? [] : [entry.seed]);

export function comfyJob(target, preset, entry, v) {
  const spec = preset.targets[entry.kind];
  const style = preset.styles[entry.style];
  const prompt = entry.prompts?.[v.theme];
  if (!prompt) throw new Error(`${entry.id}: no ${v.theme} prompt (run image-plan)`);
  const format = path.extname(v.file).slice(1);
  const job = {
    label: label(entry, v),
    variant: `${v.layout}.${v.theme}`,
    slug: `${target.slug}-${label(entry, v).replace(/\./g, '-')}`,
    prompt,
    scene: entry.scene ?? entry.alt,
    theme: v.theme,
    width: v.width,
    height: v.height,
    format,
    quality: spec.quality,
    matchBackdrop: !!spec.matchBackdrop && !!style?.plainBackdrop,
    plain: !!style?.plainBackdrop,
    out: abs(target, v),
    key: lockKey(entry, v),
  };
  job.inputHash = hashOf('images.v3', prompt, [v.width, v.height, format, job.quality, job.matchBackdrop, job.plain], preset.comfyui, preset.qa, preset.finish, preset.render, ...pinned(entry));
  return job;
}

/** One set per image: desktop and mobile, light and dark, from one seed (the desktop seed used before sets). */
export const comfySet = (entry, jobs) => ({ id: entry.id, seed: entry.seed, seedKey: `${entry.id}|desktop`, jobs });

export const socialArt = (preset, entry) => ({ ...preset.social.art, ...(entry.art ?? {}) });

export function artJob(target, preset, entry) {
  const art = socialArt(preset, entry);
  if (!art.prompt) throw new Error(`${entry.id}: no background art prompt (run image-plan, or set art.renderer to "gradient")`);
  const [width, height] = art.size;
  return {
    label: `${entry.id}.art`,
    slug: `${target.slug}-${entry.id}-art`,
    prompt: art.prompt,
    scene: entry.scene,
    theme: 'dark',
    width,
    height,
    format: 'png',
    matchBackdrop: false,
    plain: false,
    out: genPath(target, 'cache', 'images', `art-${entry.id}.png`),
    key: `images:${entry.id}.art`,
    inputHash: hashOf('art.v1', art.prompt, art.size, preset.comfyui, preset.render, ...pinned(entry)),
  };
}

export const artSet = (entry, job) => ({ id: `${entry.id}.art`, seed: entry.seed, seedKey: `${entry.id}|art`, jobs: [job] });

/** The card jobs of a template social entry. `artKey` identifies the background art. */
export function socialCards(target, preset, entry, variants, artFile, artKey) {
  const { style: bible, series } = seriesStyle(target);
  const data = { ...entry.text, accent: bible?.accent ?? preset.social.accent };
  if (!data.title) throw new Error(`${entry.id}: social text.title is missing`);
  data.footer ||= series?.group.title ?? preset.social.footer;
  const safe = preset.social.safeArea;
  return variants.map((v) => {
    const job = { entry, v, data: { ...data, safe: safe[v.layout] ?? safe.default }, artFile, artKey };
    return { ...job, inputHash: hashOf('social.v1', job.data, job.v, job.artKey, templateHash('social'), THEME, preset.targets.social.quality) };
  });
}

export async function composeSocial(browser, preset, job, out) {
  const art = job.artFile ? `data:image/jpeg;base64,${(await sharp(job.artFile).resize(1600, 1600, { fit: 'inside', withoutEnlargement: false }).jpeg({ quality: 92 }).toBuffer()).toString('base64')}` : null;
  const png = await renderSocialTemplate(browser, { ...job.data, art }, job.v);
  const jpg = await sharp(png).flatten({ background: THEME.dark.background }).jpeg({ quality: preset.targets.social.quality, mozjpeg: true }).toBuffer();
  if (jpg.length > preset.social.maxBytes) warn(STEP, `${job.v.file} is ${Math.round(jpg.length / 1e6)} MB; platforms cap social images at 5 MB`);
  ensureDir(path.dirname(out));
  fs.writeFileSync(out, jpg);
}

export const importHash = (preset, v, source) => hashOf('import.v1', fileHash(source), v, preset.qa, preset.finish);

/**
 * Crop and resize an incoming file to the exact variant, then run the deterministic checks.
 * Writes `opts.out` (default: the variant's file) and returns { ok, issues }.
 */
export async function importVariant(target, entry, v, source, preset, opts = {}) {
  const spec = preset.targets[entry.kind];
  const format = path.extname(v.file).slice(1);
  // Social cards are theme-less even when a hand-written variant names a theme.
  const lookTheme = entry.kind === 'social' ? null : v.theme;
  const theme = lookTheme ?? 'dark';
  const out = opts.out ?? abs(target, v);
  const meta = await sharp(source).metadata();
  const height = v.height ?? Math.min(v.maxHeight, Math.round((meta.height * v.width) / meta.width));
  const drift = Math.abs(Math.log(meta.width / meta.height / (v.width / height)));
  if (meta.width < v.width * 0.6) warn(STEP, `${label(entry, v)}: source is ${meta.width}x${meta.height}, upscaled to ${v.width}x${height}`);
  if (drift > 0.12) warn(STEP, `${label(entry, v)}: source aspect differs from ${v.width}x${height}; check the crop${entry.text ? ' (text may be cut)' : ''}`);
  const bg = THEME[theme].background;
  let buffer = await finalize(source, { width: v.width, height, format, quality: spec.quality }, bg);
  const plain = !!preset.styles[entry.style]?.plainBackdrop;
  const blend = !!spec.matchBackdrop && plain;
  if (blend) buffer = await matchBackdrop(buffer, bg, theme, { format, quality: spec.quality, maxGain: preset.finish.maxGain });
  const tmp = path.join(ensureDir(genPath(target, 'cache', 'images')), `import-${label(entry, v)}.${format}`);
  fs.writeFileSync(tmp, buffer);
  const { issues } = await deterministicCheck(tmp, { width: v.width, height, theme: lookTheme, plain, blend }, preset.qa);
  if (issues.length && !opts.noQa) {
    fail(STEP, `${label(entry, v)}: ${issues.join('; ')} (regenerate it, or --no-qa to publish anyway)`);
    return { ok: false, issues };
  }
  ensureDir(path.dirname(out));
  fs.copyFileSync(tmp, out);
  log(STEP, `  ✓ ${path.basename(source)} → ${path.relative(target.dir, out)} (${v.width}x${height})`);
  return { ok: true, issues };
}
