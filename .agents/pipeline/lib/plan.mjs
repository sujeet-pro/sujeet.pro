// .gen/images/plan.json (schemaVersion 2): read/write, exact variants from presets/image.json, composed prompts.
import fs from 'node:fs';
import path from 'node:path';
import { config, readPreset } from '../config.mjs';
import { genPath, seriesOf, writeIfChanged } from './post.mjs';

export const ASPECTS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];

export const imagePreset = () => readPreset(config.images.presetFile);
export const planFile = (target) => genPath(target, 'images', 'plan.json');

export function readPlan(target) {
  const f = planFile(target);
  if (!fs.existsSync(f)) return null;
  const plan = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (plan.schemaVersion !== 2 || !Array.isArray(plan.images)) throw new Error(`${f}: expected schemaVersion 2 with an images array`);
  return plan;
}

export const writePlan = (target, plan) => writeIfChanged(planFile(target), `${JSON.stringify(plan, null, 2)}\n`);

/** The supported aspect closest to width:height (what an image model is asked for before the exact crop). */
export function nearestAspect(width, height) {
  const want = Math.log(width / height);
  const dist = (a) => Math.abs(Math.log(a.split(':').reduce((w, h) => w / h)) - want);
  return ASPECTS.reduce((best, a) => (dist(a) < dist(best) ? a : best));
}

/** Render size for ComfyUI: the target aspect at about `megapixels`, both sides multiples of 16. */
export function renderSize(width, height, megapixels = 1.05) {
  const scale = Math.sqrt((megapixels * 1_000_000) / (width * height));
  const snap = (v) => Math.max(16, Math.round((v * scale) / 16) * 16);
  return { width: snap(width), height: snap(height) };
}

/** Diagrams and HTML templates fit their height to the content; everything else has an exact size. */
export const isContentFit = (entry) => entry.kind === 'figure' && ['mermaid', 'template'].includes(entry.renderer);

/** Every output file of one plan entry, with explicit sizes (plan §1). */
export function variantsFor(entry, preset = imagePreset(), { story = false } = {}) {
  const target = preset.targets[entry.kind];
  if (!target) throw new Error(`unknown image kind "${entry.kind}" (presets/image.json targets)`);
  if (entry.kind === 'social') {
    const keepStory = story || entry.variants?.some((v) => v.layout === 'story');
    const sizes = { ...target.variants, ...(keepStory ? target.optional : {}) };
    return Object.entries(sizes).map(([layout, [width, height]]) => ({
      layout,
      theme: null,
      width,
      height,
      file: `./_assets/social/${layout}.${target.format}`,
      aspect: nearestAspect(width, height),
    }));
  }
  const fit = isContentFit(entry);
  const format = entry.kind === 'figure' && !fit ? target.artFormat : target.format;
  return Object.entries(target.variants).flatMap(([layout, [width, height]]) =>
    target.themes.map((theme) => {
      const stem = entry.kind === 'thumbnail' ? `thumbnail.${theme}` : `${entry.id}.${layout}.${theme}`;
      const file = `./_assets/${stem}.${format}`;
      return fit
        ? { layout, theme, width, height: null, maxHeight: target.maxHeight[layout], file, aspect: null }
        : { layout, theme, width, height, file, aspect: nearestAspect(width, height) };
    }),
  );
}

/** Explicit variants win (a hand-written plan may hold one social size per entry); diagram heights always come from the preset. */
export const variantsOf = (entry, preset) => (entry.variants?.length && !isContentFit(entry) ? entry.variants : variantsFor(entry, preset));

/** Series style bible (<group>/.gen/series-style.json) for a post or group, if it belongs to a series. */
export function seriesStyle(target) {
  const series = seriesOf(target);
  if (!series) return { series: null, style: null, file: null };
  const file = path.join(series.group.dir, '.gen', 'series-style.json');
  return {
    series,
    style: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null,
    file: fs.existsSync(file) ? path.relative(target.dir, file).split(path.sep).join('/') : null,
  };
}

const text = (v) => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : '');

function seriesSentences(bible, theme) {
  if (!bible) return [];
  const palette = typeof bible.palette === 'object' && !Array.isArray(bible.palette) ? bible.palette?.[theme] : bible.palette;
  return [
    text(bible.setting) && `The recurring setting of this series: ${text(bible.setting)}.`,
    text(bible.motif ?? bible.mascot) && `The recurring motif, present in the scene: ${text(bible.motif ?? bible.mascot)}.`,
    text(palette) && `Palette: ${text(palette)}.`,
  ].filter(Boolean);
}

export function composePrompt(scene, styleName, theme, preset, bible = null, extra = '') {
  const style = preset.styles[styleName];
  if (!style) throw new Error(`unknown image style "${styleName}" (presets/image.json styles: ${Object.keys(preset.styles).join(', ')})`);
  return [style.lead, scene.trim(), ...seriesSentences(bible, theme), extra, style[theme], style.constraints, preset.constraints].filter(Boolean).join(' ');
}

const isArt = (e) => ['comfyui', 'nano-banana'].includes(e.renderer);
const filled = (o) => !!o && Object.values(o).some(Boolean);

/**
 * Fill what the pipeline owns: variants and full prompts. In an `authored` plan (written by an agent or by
 * hand) existing variants and prompts are kept; in a generated one they follow the presets, except prompts
 * written for Nano Banana or marked `customPrompts: true`.
 */
export function completeEntry(entry, { preset, bible, story = false, authored = false } = {}) {
  const e = { ...entry };
  e.variants = authored ? variantsOf(e, preset) : variantsFor(e, preset, { story });
  const keep = filled(e.prompts) && (authored || e.customPrompts || e.renderer === 'nano-banana' || !e.scene);
  if (isArt(e) && e.scene && !keep) {
    const style = preset.styles[e.style] ? e.style : e.kind === 'figure' ? preset.figureStyle : preset.defaultStyle;
    e.style = style;
    if (e.kind === 'social') {
      // Nano Banana draws art and text in one theme-less image.
      const t = e.text ?? {};
      const words = [
        t.kicker && `a small pill label reading "${t.kicker}"`,
        t.title && `the large bold title "${t.title}"${t.highlight?.length ? ` with "${t.highlight.join('", "')}" in an accent colour` : ''}`,
        t.footer && `a small footer line reading "${t.footer}"`,
      ].filter(Boolean);
      const look = composePrompt(e.scene, style, 'dark', preset, bible).replace(preset.constraints, '').trim();
      e.prompts = { dark: `${look} Social media card with ${words.join(', ')}. Spell every word exactly; no other text, no logos, no people. Keep all text inside the central 80% of the frame.` };
    } else {
      e.prompts = { light: composePrompt(e.scene, style, 'light', preset, bible), dark: composePrompt(e.scene, style, 'dark', preset, bible) };
    }
  }
  if (e.kind === 'social' && e.renderer === 'template') {
    const art = { ...preset.social.art, ...(entry.art ?? {}) };
    const style = preset.styles[e.style] ? e.style : preset.defaultStyle;
    const keepArt = art.prompt && (authored || art.customPrompt);
    if (art.renderer !== 'gradient' && e.scene && !keepArt) art.prompt = composePrompt(e.scene, style, 'dark', preset, bible, preset.social.artHint);
    art.aspect = nearestAspect(...art.size);
    e.art = art;
  }
  return e;
}
