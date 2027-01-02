// Content checks (no AI, safe in CI): folder rules, image naming and variants, sizes, opacity and page colour
// for figures, figure captions and descriptions, linked media, inline images,
// the Sujeet's Notes panel and leftover image candidates. `--fix` flattens transparent images.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { MAX_DEPTH, THEME } from '../config.mjs';
import { candidateFiles } from '../lib/candidates.mjs';
import { scanFigures } from '../lib/figures.mjs';
import { colourDistance, cornerColour, flattenTo, hasTransparency, hexToRgb, luminanceStats } from '../lib/imaging.mjs';
import { imagePreset, readPlan } from '../lib/plan.mjs';
import { assetPath, genPath } from '../lib/post.mjs';
import { fail, log, warn } from '../lib/log.mjs';
import { checkPanel } from '../lib/panel.mjs';

export const name = 'check';
export const describe = 'Validate content folders and images (naming, variants, sizes, descriptions, links)';

const IMG_RE = /\.(png|jpe?g|webp)$/i;
const NAMED_RE = /^(.+)\.(desktop|mobile)\.(light|dark)\.(png|jpe?g|webp)$/;
const THUMB_RE = /^thumbnail\.(light|dark)\.(png|jpe?g|webp)$/;
const LEGACY_RE = /\.(light|dark)\.(png|jpe?g|webp)$/i;
const COVERS = new Set(['cover', 'series-cover']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, d.name);
    if (d.isDirectory()) walk(abs, out);
    else out.push(abs);
  }
  return out;
}

const size = async (file) => {
  const { width, height } = await sharp(file).metadata();
  return { width, height };
};

function mediaPaths(value, key = '', out = []) {
  if (typeof value === 'string') {
    if (key !== 'alt') out.push(value);
  } else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) mediaPaths(v, k, out);
  return out;
}

export async function checkPost(target, opts = {}) {
  const errors = [];
  const warnings = [];
  const preset = imagePreset();
  const isGroup = target.type === 'group';
  const segs = target.id.split('/').slice(1);
  if (segs.length > MAX_DEPTH) errors.push(`post sits ${segs.length} levels deep (max ${MAX_DEPTH})`);
  if (segs.some((s) => !/^[a-z0-9][a-z0-9-]*$/.test(s))) errors.push('folder names must be lowercase kebab-case');
  if (!isGroup) {
    for (const f of fs.readdirSync(target.dir)) {
      if (!['index.md', '_assets', '.gen'].includes(f) && !f.startsWith('.')) warnings.push(`unexpected "${f}" in post folder (keep used files in _assets/, working files in .gen/)`);
    }
  }

  let plan = null;
  try {
    plan = readPlan(target);
  } catch (err) {
    errors.push(err.message);
  }
  const mmd = new Set(
    fs.existsSync(genPath(target, 'diagrams')) ? fs.readdirSync(genPath(target, 'diagrams')).filter((f) => f.endsWith('.mmd')).map((f) => f.replace(/(\.mobile)?\.mmd$/, '')) : [],
  );
  const planned = new Map((plan?.images ?? []).map((e) => [e.id, e]));
  /** Diagrams and text figures: blend into the page and need a long description. */
  const isDiagram = (id) => mmd.has(id) || ['mermaid', 'template'].includes(planned.get(id)?.renderer) || !!planned.get(id)?.text;

  const figures = new Map();
  let cover = null;
  for (const file of walk(assetPath(target)).filter((f) => IMG_RE.test(f))) {
    const rel = path.relative(assetPath(target), file).split(path.sep).join('/');
    const named = NAMED_RE.exec(rel);
    if (rel.startsWith('social/')) {
      const layout = path.basename(rel).replace(IMG_RE, '');
      const want = { ...preset.targets.social.variants, ...preset.targets.social.optional }[layout];
      if (!want) errors.push(`_assets/${rel}: unknown social image (expected ${Object.keys(preset.targets.social.variants).join(', ')}, story)`);
      else {
        const got = await size(file);
        if (got.width !== want[0] || got.height !== want[1]) errors.push(`_assets/${rel}: ${got.width}x${got.height}, must be exactly ${want.join('x')}`);
      }
      continue;
    }
    if (THUMB_RE.test(rel)) {
      const got = await size(file);
      const [w, h] = preset.targets.thumbnail.variants.desktop;
      if (got.width !== w || got.height !== h) warnings.push(`_assets/${rel}: ${got.width}x${got.height}, expected ${w}x${h}`);
      (cover ??= new Set()).add(rel.replace(IMG_RE, ''));
      continue;
    }
    if (!named) {
      if (LEGACY_RE.test(rel)) errors.push(`_assets/${rel}: legacy naming; use <name>.<desktop|mobile>.<light|dark>.<ext>`);
      continue;
    }
    const [, id, layout, theme] = named;
    if (COVERS.has(id)) {
      (cover ??= new Set()).add(`${id}.${layout}.${theme}`);
      const got = await size(file);
      const [w, h] = preset.targets[id].variants[layout];
      if (got.width !== w || got.height !== h) warnings.push(`_assets/${rel}: ${got.width}x${got.height}, expected ${w}x${h}`);
      const s = await luminanceStats(file);
      if (theme === 'light' && s.mean < 0.3) warnings.push(`_assets/${rel}: looks dark for a light image (mean ${s.mean.toFixed(2)})`);
      if (theme === 'dark' && s.mean > 0.5) warnings.push(`_assets/${rel}: looks bright for a dark image (mean ${s.mean.toFixed(2)})`);
      continue;
    }

    if (!figures.has(id)) figures.set(id, new Set());
    figures.get(id).add(`${layout}.${theme}`);
    const bg = THEME[theme].background;
    if (await hasTransparency(file)) {
      if (opts.fix) {
        fs.writeFileSync(file, await flattenTo(fs.readFileSync(file), bg, /\.png$/i.test(file) ? 'png' : 'jpg'));
        log(name, `flattened _assets/${rel} onto ${bg}`);
      } else errors.push(`_assets/${rel} has transparency (run check --fix to flatten onto ${bg})`);
    }
    const d = colourDistance(await cornerColour(file), hexToRgb(bg));
    if (d > 12) (isDiagram(id) ? errors : warnings).push(`_assets/${rel}: background is not the ${theme} page colour ${bg} (distance ${d.toFixed(0)})`);
    const got = await size(file);
    const want = preset.targets.figure.variants[layout][0];
    if (got.width !== want) warnings.push(`_assets/${rel}: ${got.width}px wide, expected ${want}`);
    if (got.height > preset.targets.figure.maxHeight[layout]) warnings.push(`_assets/${rel}: ${got.height}px tall, max ${preset.targets.figure.maxHeight[layout]}`);
  }

  for (const [id, have] of figures) {
    if (!have.has('desktop.dark')) errors.push(`figure ${id}: missing ${id}.desktop.dark (required)`);
    const missing = ['desktop.light', 'mobile.dark', 'mobile.light'].filter((v) => !have.has(v));
    if (missing.length) warnings.push(`figure ${id}: missing ${missing.join(', ')} variant(s)`);
  }
  if (cover) {
    const coverId = isGroup ? 'series-cover' : 'cover';
    if ([...cover].some((c) => c.startsWith(`${coverId}.`))) {
      for (const v of ['desktop.light', 'desktop.dark']) if (!cover.has(`${coverId}.${v}`)) errors.push(`${coverId}: missing ${coverId}.${v}`);
      for (const v of ['mobile.light', 'mobile.dark']) if (!cover.has(`${coverId}.${v}`)) warnings.push(`${coverId}: missing ${v} variant`);
    }
    if (cover.has('thumbnail.light') !== cover.has('thumbnail.dark')) errors.push('thumbnail: needs both light and dark');
  }

  /** Diagrams, charts, text figures and screenshots need the note (content.md#figures). */
  const needsDescription = (id) => isDiagram(id) || /diagram|chart|screenshot/.test(id);
  if (!isGroup) {
    const { figures: shown, orphans } = scanFigures(target.body);
    for (const f of shown) {
      if (!f.caption) warnings.push(`figure ${f.id}: no caption (the Markdown image title)`);
      if (!f.note && needsDescription(f.id)) errors.push(`figure ${f.id}: missing the "**Image description**" note directly under the image`);
    }
    for (const line of orphans) errors.push(`"Image description" note on body line ${line} is not directly after an image`);
  }
  for (const file of walk(assetPath(target))) {
    const rel = path.relative(assetPath(target), file).split(path.sep).join('/');
    if (rel.endsWith('.md') && rel !== 'llms.md') errors.push(`_assets/${rel}: a description goes in the note under the image in index.md, not in a sidecar file`);
  }

  const media = target.data.media ?? {};
  if (media.cover && !media.cover.description) warnings.push('cover has no description (media.cover.description)');
  if (media.cover && !media.cover.desktop) errors.push('media.cover uses the legacy shape; expected cover.desktop.{light,dark} (migrate the files, then run link)');
  if (media.social && !media.social.og) errors.push('media.social needs og');
  for (const l of mediaPaths(media)) {
    if (!l.startsWith('./')) continue;
    if (!l.startsWith('./_assets/')) errors.push(`media path must start with ./_assets/: ${l}`);
    if (!fs.existsSync(path.join(target.dir, l))) errors.push(`linked media missing: ${l}`);
  }

  // Code blocks and inline code show the syntax; they are not images.
  const prose = target.body.replace(/^(\s*)(```|~~~)[\s\S]*?^\1\2/gm, '').replace(/`[^`\n]*`/g, '');
  for (const [, alt, u] of prose.matchAll(/!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g)) {
    if (/^[a-z]+:/i.test(u)) continue;
    const file = path.join(target.dir, decodeURI(u));
    if (!fs.existsSync(file)) errors.push(`inline image missing: ${u}`);
    else if (!u.startsWith('./_assets/')) warnings.push(`inline image outside _assets/: ${u}`);
    if (!alt.trim()) errors.push(`inline image without alt text: ${u}`);
    if (/#gh-(light|dark)-mode-only/.test(u)) errors.push(`deprecated GitHub theme fragment in ${u}: link the .desktop.dark image only`);
    const named = NAMED_RE.exec(path.basename(u));
    if (named && (named[2] !== 'desktop' || named[3] !== 'dark')) errors.push(`link the desktop dark variant, not ${u}; the site picks the others`);
    if (!named && LEGACY_RE.test(u)) errors.push(`legacy image reference ${u}; link <name>.desktop.dark.<ext>`);
  }
  const pending = candidateFiles(target).length;
  if (pending) {
    const message = `${pending} candidate image(s) in .gen/images/candidates/ (images --prune before merging)`;
    (opts.strict && target.data.status === 'published' ? errors : warnings).push(message);
  }
  if (!isGroup) errors.push(...checkPanel(target));
  return { errors, warnings };
}

export async function run(target, opts = {}) {
  const { errors, warnings } = await checkPost(target, opts);
  for (const w of warnings) warn(name, `${target.id}: ${w}`);
  for (const e of errors) fail(name, `${target.id}: ${e}`);
  if (!errors.length) log(name, `${target.id}: ok${warnings.length ? ` (${warnings.length} warning${warnings.length > 1 ? 's' : ''})` : ''}`);
  return { status: errors.length ? 'failed' : 'done' };
}
