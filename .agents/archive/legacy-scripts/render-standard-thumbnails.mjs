#!/usr/bin/env node
// Renders thumbnails and LinkedIn cards for published `standard` articles without data/evolution.json.
//
//   node scripts/render-standard-thumbnails.mjs [--slug <slug> ...] [--all-standard] [--force]
//
// Outputs per article (paths relative to src/{blogs,ideas}/<slug>/):
//   social/thumbnail-light.webp   800x450
//   social/thumbnail-dark.webp    800x450
//   social/thumbnail.png          800x450 (light)
//   social/linkedin-card.png      1200x628 (light, < 5 MB)
//
// Uses site design tokens from src/styles/global.css via Playwright Chromium + Sharp.
// Does not touch scripts/render-visuals.mjs or evolution-article lock hashes.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';
import sharp from 'sharp';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), '..');
import { COLLECTION_DIRS, resolveArticleDir } from '../src/lib/articles/frontmatter.ts';
const WEBP_QUALITY = 82;
const DPR = 2;
const LINKEDIN_MAX_BYTES = 5 * 1024 * 1024;
const log = (msg) => process.stderr.write(`[render-std-thumbs] ${msg}\n`);

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function topicCode(slug) {
  const m = /^foundations-(f\d+-\d+)-/.exec(slug);
  return m ? m[1].toUpperCase().replace('-', '.') : 'FOUNDATION';
}

function buildHtml(manifest, seriesTitle) {
  const code = topicCode(manifest.slug);
  const takeaways = (manifest.quickRead?.keyTakeaways ?? []).slice(0, 3);
  const tags = (manifest.tags ?? []).slice(0, 4);
  const reading = manifest.quickRead?.readingMinutes ? `${manifest.quickRead.readingMinutes} min summary` : 'Foundations';

  return `<!doctype html>
<html lang="en" data-sp-scheme="light">
<head>
<meta charset="utf-8" />
<style>
  :root, [data-sp-scheme="light"] {
    --sp-bg: #FAFAF9;
    --sp-surface: #FFFFFF;
    --sp-surface-subtle: #F4F4F2;
    --sp-border: #E7E5E4;
    --sp-ink: #111827;
    --sp-ink-secondary: #4B5563;
    --sp-ink-muted: #6B7280;
    --sp-accent: #2563EB;
    --sp-accent-soft: rgba(37, 99, 235, 0.08);
    --sp-accent-border: rgba(37, 99, 235, 0.28);
    --sp-font-sans: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    --sp-font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  [data-sp-scheme="dark"] {
    --sp-bg: #0B0F17;
    --sp-surface: #111827;
    --sp-surface-subtle: #161F30;
    --sp-border: #1F2937;
    --sp-ink: #F3F4F6;
    --sp-ink-secondary: #9CA3AF;
    --sp-ink-muted: #7C8798;
    --sp-accent: #60A5FA;
    --sp-accent-soft: rgba(96, 165, 250, 0.13);
    --sp-accent-border: rgba(96, 165, 250, 0.34);
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: var(--sp-bg); }
  body { display: flex; flex-direction: column; gap: 20px; padding: 20px; font-family: var(--sp-font-sans); color: var(--sp-ink); }
  .card {
    display: flex; flex-direction: column; overflow: hidden;
    background: var(--sp-surface);
    background-image: linear-gradient(135deg, var(--sp-accent-soft), transparent 58%);
    border: 1px solid var(--sp-border);
  }
  .top { display: flex; justify-content: space-between; align-items: baseline; }
  .brand { font-family: var(--sp-font-mono); font-weight: 700; color: var(--sp-accent); }
  .meta { font-family: var(--sp-font-mono); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--sp-ink-muted); }
  .title { margin: 0; font-weight: 750; line-height: 1.15; letter-spacing: -0.015em; color: var(--sp-ink); }
  .sub { margin: 0; color: var(--sp-ink-secondary); line-height: 1.32; }
  .points {
    list-style: none; margin: auto 0 0; padding: 0;
    border: 1px solid var(--sp-border); border-radius: 7px; background: var(--sp-surface);
    overflow: hidden;
  }
  .points li {
    display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: baseline;
    border-bottom: 1px solid var(--sp-border); color: var(--sp-ink-secondary);
  }
  .points li:last-child { border-bottom: 0; }
  .num { font-family: var(--sp-font-mono); font-weight: 700; color: var(--sp-accent); }
  .pt { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--sp-ink); font-weight: 500; }
  .tags { display: flex; gap: 6px; flex-wrap: nowrap; overflow: hidden; margin-top: 8px; }
  .tag {
    font-family: var(--sp-font-mono); font-weight: 600; color: var(--sp-accent);
    background: var(--sp-accent-soft); border: 1px solid var(--sp-accent-border);
    border-radius: 999px; white-space: nowrap;
  }
  /* 400x225 CSS -> 800x450 at DPR 2 */
  .thumb { width: 400px; height: 225px; padding: 14px 16px; gap: 7px; }
  .thumb .brand, .thumb .meta { font-size: 9px; }
  .thumb .title { font-size: 16px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .thumb .sub { font-size: 10px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .thumb .points li { gap: 7px; padding: 4px 8px; font-size: 9px; }
  .thumb .num { font-size: 8.5px; }
  /* 600x314 CSS -> 1200x628 at DPR 2 */
  .li { width: 600px; height: 314px; padding: 20px 24px; gap: 8px; }
  .li .brand { font-size: 13px; }
  .li .meta { font-size: 10px; }
  .li .title { font-size: 22px; margin-top: 2px; }
  .li .sub { font-size: 12px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .li .points li { gap: 10px; padding: 6px 12px; font-size: 11px; }
  .li .num { font-size: 10px; }
  .li .tag { font-size: 9px; padding: 2px 8px; }
</style>
</head>
<body>
  <div class="card thumb" data-shot="thumb">
    <div class="top">
      <span class="brand">sujeet.pro</span>
      <span class="meta">${esc(seriesTitle)} · ${esc(code)}</span>
    </div>
    <p class="title">${esc(manifest.title)}</p>
    <p class="sub">${esc(manifest.subtitle)}</p>
    <ol class="points">
      ${takeaways.map((t, i) => `<li><span class="num">0${i + 1}</span><span class="pt">${esc(t)}</span></li>`).join('')}
    </ol>
  </div>
  <div class="card li" data-shot="li">
    <div class="top">
      <span class="brand">sujeet.pro</span>
      <span class="meta">${esc(seriesTitle)} · ${esc(code)} · ${esc(reading)}</span>
    </div>
    <p class="title">${esc(manifest.title)}</p>
    <p class="sub">${esc(manifest.subtitle)}</p>
    <ol class="points">
      ${takeaways.map((t, i) => `<li><span class="num">0${i + 1}</span><span class="pt">${esc(t)}</span></li>`).join('')}
    </ol>
    ${tags.length ? `<div class="tags">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
  </div>
</body>
</html>`;
}

function parseArgs(argv) {
  const slugs = [];
  let allStandard = false;
  let force = false;
  let allowDraft = false;
  let forceThumbnails = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--slug') slugs.push(argv[++i]);
    else if (a === '--all-standard') allStandard = true;
    else if (a === '--force') force = true;
    else if (a === '--allow-draft') allowDraft = true;
    else if (a === '--force-thumbnails') forceThumbnails = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  return { slugs, allStandard, force, allowDraft, forceThumbnails };
}

function selectSlugs({ slugs, allStandard, allowDraft, forceThumbnails }) {
  if (slugs.length) {
    return slugs.filter((slug) => {
      const found = resolveArticleDir(REPO_ROOT, slug);
      if (!found) throw new Error(`${slug}: no article.json found under src/blogs`);
      const m = JSON.parse(fs.readFileSync(path.join(found.dir, 'article.json'), 'utf8'));
      if (m.phase !== 'published' && !allowDraft) {
        throw new Error(`${slug}: phase is "${m.phase}" (thumbnails are post-publish opt-in only; publish first or pass --allow-draft)`);
      }
      if (m.features?.thumbnails !== true && !forceThumbnails) {
        throw new Error(`${slug}: features.thumbnails is not true (opt in via article.json or pass --force-thumbnails)`);
      }
      return true;
    });
  }
  if (!allStandard) throw new Error('pass --slug <slug> or --all-standard');
  return COLLECTION_DIRS.flatMap((col) => {
    const colDir = path.join(REPO_ROOT, 'src', col);
    if (!fs.existsSync(colDir)) return [];
    return fs
      .readdirSync(colDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .filter((slug) => {
        const dir = path.join(colDir, slug);
        const mf = path.join(dir, 'article.json');
        if (!fs.existsSync(mf)) return false;
        if (fs.existsSync(path.join(dir, 'data/evolution.json'))) return false;
        const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
        return m.phase === 'published' && m.features?.thumbnails === true;
      });
  }).sort();
}

async function encode(png, format, w, h) {
  const img = sharp(png);
  const meta = await img.metadata();
  if (meta.width !== w || meta.height !== h) {
    throw new Error(`unexpected size ${meta.width}x${meta.height}, expected ${w}x${h}`);
  }
  return format === 'webp'
    ? img.webp({ quality: WEBP_QUALITY, effort: 6 }).toBuffer()
    : img.png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const slugs = selectSlugs(opts);
  if (!slugs.length) {
    log('no matching articles');
    return;
  }
  const seriesData = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'src/series/series.json'), 'utf8'));
  const seriesBySlug = new Map(seriesData.map((s) => [s.slug, s.title]));

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 800 }, deviceScaleFactor: DPR });
    for (const slug of slugs) {
      const found = resolveArticleDir(REPO_ROOT, slug);
      if (!found) throw new Error(`${slug}: no article.json found under src/blogs`);
      const dir = found.dir;
      const mf = path.join(dir, 'article.json');
      const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
      const socialDir = path.join(dir, 'social');
      const targets = [
        path.join(socialDir, 'thumbnail-light.webp'),
        path.join(socialDir, 'thumbnail-dark.webp'),
        path.join(socialDir, 'thumbnail.png'),
        path.join(socialDir, 'linkedin-card.png'),
      ];
      if (!opts.force && targets.every((t) => fs.existsSync(t))) {
        log(`${slug}: up to date, skipping`);
        continue;
      }
      fs.mkdirSync(socialDir, { recursive: true });
      const seriesTitle = seriesBySlug.get(manifest.primarySeries) ?? 'Foundations';
      await page.setContent(buildHtml(manifest, seriesTitle), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);

      // Light
      await page.evaluate(() => { document.documentElement.dataset.spScheme = 'light'; });
      const thumbLightPng = await page.locator('[data-shot="thumb"]').screenshot({ type: 'png', animations: 'disabled', scale: 'device' });
      const liLightPng = await page.locator('[data-shot="li"]').screenshot({ type: 'png', animations: 'disabled', scale: 'device' });

      // Dark
      await page.evaluate(() => { document.documentElement.dataset.spScheme = 'dark'; });
      const thumbDarkPng = await page.locator('[data-shot="thumb"]').screenshot({ type: 'png', animations: 'disabled', scale: 'device' });

      const thumbLightWebp = await encode(thumbLightPng, 'webp', 800, 450);
      const thumbDarkWebp = await encode(thumbDarkPng, 'webp', 800, 450);
      const thumbPng = await encode(thumbLightPng, 'png', 800, 450);
      const liPng = await encode(liLightPng, 'png', 1200, 628);
      if (liPng.length >= LINKEDIN_MAX_BYTES) throw new Error(`${slug}: linkedin-card.png exceeds 5 MB`);

      fs.writeFileSync(targets[0], thumbLightWebp);
      fs.writeFileSync(targets[1], thumbDarkWebp);
      fs.writeFileSync(targets[2], thumbPng);
      fs.writeFileSync(targets[3], liPng);
      log(`${slug}: wrote 4 social assets`);
    }
    await page.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  log(`ERROR: ${err.message}`);
  process.exit(1);
});
