// Step 4: write frontmatter `media:` from what exists in _assets/ (and drop entries whose files are gone).
// The site renders only what is linked here. Works on posts (index.md) and series groups (README.md).
import fs from 'node:fs';
import { isUndecided } from '../lib/candidates.mjs';
import { readPlan } from '../lib/plan.mjs';
import { assetPath, setFrontmatterKey } from '../lib/post.mjs';
import { log, warn } from '../lib/log.mjs';

export const name = 'link';
export const describe = 'Link generated assets into frontmatter (media.cover/thumbnail/social/audio/pdf/llms)';

const EXT = '(jpe?g|png|webp)';

function find(target, stem, sub = '') {
  const dir = assetPath(target, sub);
  if (!fs.existsSync(dir)) return null;
  const re = new RegExp(`^${stem.replace(/\./g, '\\.')}\\.${EXT}$`);
  const file = fs.readdirSync(dir).find((f) => re.test(f));
  return file ? `./_assets/${sub ? `${sub}/` : ''}${file}` : null;
}

const pair = (target, stem) => {
  const light = find(target, `${stem}.light`);
  const dark = find(target, `${stem}.dark`);
  return light && dark ? { light, dark } : null;
};

export function computeMedia(target) {
  let plan = null;
  try {
    plan = readPlan(target);
  } catch {
    /* reported by image-plan and check */
  }
  const current = target.data.media ?? {};
  const isGroup = target.type === 'group';
  const entry = (id) => plan?.images.find((e) => e.id === id) ?? (id === 'social' ? plan?.images.find((e) => e.id === 'og') ?? plan?.images.find((e) => e.kind === 'social') : undefined);
  // An entry being revised describes a picture that is not published yet.
  const planAlt = (id, key) => (current[key]?.alt && isUndecided(target, entry(id)?.id ?? id) ? undefined : entry(id)?.alt);
  const alt = (id, key) => planAlt(id, key) ?? current[key]?.alt ?? (isGroup ? target.title : target.data.title);
  const media = {};
  /** Never drop a linked entry just because the files still use the legacy names. */
  const keepLegacy = (key, legacy) => {
    if (current[key] && legacy) {
      media[key] = current[key];
      warn(name, `${target.id}: ${key} files use the legacy naming; migrate them to ${key === 'cover' ? 'cover.desktop.<theme>' : key} (kept as linked)`);
    }
  };

  const coverStem = isGroup ? 'series-cover' : 'cover';
  const desktop = pair(target, `${coverStem}.desktop`);
  if (desktop) {
    const mobile = pair(target, `${coverStem}.mobile`);
    media.cover = { desktop, ...(mobile ? { mobile } : {}), alt: alt(coverStem, 'cover') };
    // Caption and description follow the picture: an entry being revised keeps the published ones, and ones written
    // for a replaced picture (a new alt) are dropped.
    const held = current.cover && isUndecided(target, coverStem);
    const replaced = current.cover?.alt && media.cover.alt !== current.cover.alt;
    for (const key of ['caption', 'description']) {
      const value = held ? current.cover[key] : (entry(coverStem)?.[key]?.trim() || (replaced ? undefined : current.cover?.[key]));
      if (value) media.cover[key] = value;
    }
  } else keepLegacy('cover', pair(target, coverStem));

  if (!isGroup) {
    const thumbnail = pair(target, 'thumbnail');
    if (thumbnail) media.thumbnail = { ...thumbnail, alt: alt('thumbnail', 'thumbnail') };
  }

  const og = find(target, 'og', 'social');
  if (og) {
    media.social = { og };
    for (const size of ['portrait', 'square', 'landscape', 'story']) {
      const file = find(target, size, 'social');
      if (file) media.social[size] = file;
    }
    media.social.alt = alt('social', 'social');
  }

  if (!isGroup) {
    const mp3 = assetPath(target, 'audio', 'episode.mp3');
    const chapters = assetPath(target, 'audio', 'chapters.json');
    if (fs.existsSync(mp3) && fs.existsSync(chapters)) {
      const { durationSec } = JSON.parse(fs.readFileSync(chapters, 'utf8'));
      media.audio = { src: './_assets/audio/episode.mp3', chapters: './_assets/audio/chapters.json', durationSec };
    }
    if (fs.existsSync(assetPath(target, `${target.slug}.pdf`))) media.pdf = `./_assets/${target.slug}.pdf`;
    if (fs.existsSync(assetPath(target, 'llms.md'))) media.llms = './_assets/llms.md';
  }
  return media;
}

const ORDER = ['cover', 'thumbnail', 'social', 'audio', 'pdf', 'llms'];

export async function run(target, opts = {}) {
  const media = computeMedia(target);
  const keys = [...ORDER, ...Object.keys(target.data.media ?? {}).filter((k) => !ORDER.includes(k))];
  const sorted = Object.fromEntries(keys.filter((k) => media[k]).map((k) => [k, media[k]]));
  const before = JSON.stringify(target.data.media ?? {});
  const linked = Object.keys(sorted);
  if (JSON.stringify(sorted) === before || (!linked.length && !target.data.media)) return { status: 'skipped' };
  if (opts.dryRun) {
    log(name, `would link: ${linked.join(', ') || '(nothing)'}`);
    return { status: 'skipped' };
  }
  setFrontmatterKey(target.file, 'media', linked.length ? sorted : undefined);
  log(name, `${target.id}: media → ${linked.join(', ') || '(none)'}`);
  return { status: 'done' };
}
