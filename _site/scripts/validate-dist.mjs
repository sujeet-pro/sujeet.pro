#!/usr/bin/env node
// Post-build checks for dist/ (npm run validate:dist, after `npm run build`).
//
//   node scripts/validate-dist.mjs [--dist <dir>]
//
// - Internal href/src/srcset targets exist; #fragments exist on their page; no duplicate ids.
// - Figures and covers: alt text, <figcaption> last, figures numbered in order, description wired to the image;
//   every aria-describedby target exists; every <source srcset> URL (checked with the other references) and og:image resolves.
// - Every zoom link (a.sp-zoom) and its theme targets are AVIF files that exist, with a full-size <template>.
// - No original raster image in _assets/ (outside _opt/ and social/) that no page or Markdown file links to.
// - Every page has exactly one canonical link.
// - Draft posts and /drafts/ are noindex; published pages never link to a draft.
// - No draft URL in sitemap, RSS, llms.txt or search-index.json.
// - No pipeline working files (.gen/) in dist.
// - Linked PDFs start with %PDF; chapters.json targetSectionId values exist on their post.
//
// Exit 1 on any error.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';

const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(SITE_DIR, '..');
const argv = process.argv.slice(2);
const DIST = path.resolve(process.cwd(), argv.includes('--dist') ? argv[argv.indexOf('--dist') + 1] : 'dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error(`validate-dist: ${DIST} has no index.html (build first)`);
  process.exit(2);
}
const { spConfig } = await import('../sp.config.ts');
const { assetRefs, isOriginalRaster } = await import('../src/lib/media/asset-refs.ts');
const SITE = new URL(spConfig.siteUrl);

const errors = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);

// Posts and their tier, straight from the content folders.
function findPosts(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith('.') || d.name.startsWith('_')) continue;
    const abs = path.join(dir, d.name);
    if (fs.existsSync(path.join(abs, 'index.md'))) out.push(abs);
    else findPosts(abs, out);
  }
  return out;
}
const drafts = new Set();
for (const s of spConfig.sections) {
  for (const dir of findPosts(path.join(REPO_ROOT, s.dir))) {
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(path.join(dir, 'index.md'), 'utf8'))?.[1] ?? '';
    const status = /^status:\s*["']?(\w+)/m.exec(fm)?.[1] ?? 'draft';
    const url = `/${path.relative(REPO_ROOT, dir).split(path.sep).join('/')}/`;
    if (status !== 'published') drafts.add(url);
  }
}
const isDraftPath = (p) => [...drafts].some((d) => p === d || p.startsWith(d));

// Files.
function walk(dir, out = []) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const rel = (f) => path.relative(DIST, f).split(path.sep).join('/');
const files = walk(DIST);
const fileSet = new Set(files.map(rel));
for (const f of fileSet) if (/(^|\/)\.gen\//.test(f)) err(f, 'pipeline working file (.gen/) published');

const urlOf = (r) => (r === 'index.html' ? '/' : r.endsWith('/index.html') ? `/${r.slice(0, -10)}` : `/${r}`);
function fileFor(pathname) {
  let p;
  try {
    p = decodeURIComponent(pathname).replace(/^\//, '');
  } catch {
    return undefined;
  }
  if (p === '' || p.endsWith('/')) p += 'index.html';
  if (fileSet.has(p)) return p;
  if (fileSet.has(`${p}/index.html`)) return `${p}/index.html`;
  if (fileSet.has(`${p}.html`)) return `${p}.html`;
  return undefined;
}

// HTML pages.
const pages = new Map();
for (const f of files.filter((x) => x.endsWith('.html'))) {
  const r = rel(f);
  const root = parse(fs.readFileSync(f, 'utf8'));
  const ids = new Map();
  for (const el of root.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
  pages.set(r, { root, ids });
}

// Pagefind and site-generated endpoints that are not HTML pages but are fine to link to.
const IGNORE_PREFIX = ['/pagefind/', '/cdn-cgi/'];
for (const [r, { root, ids }] of pages) {
  const url = urlOf(r);
  const draftPage = isDraftPath(url) || url === '/drafts/';
  for (const [id, n] of ids) if (n > 1) err(r, `duplicate id "${id}" (${n}×)`);
  const canon = root.querySelectorAll('link[rel="canonical"]');
  if (r !== '404.html' && canon.length !== 1) err(r, `expected 1 canonical link, found ${canon.length}`);
  const robots = root.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '';
  if (draftPage && !/noindex/.test(robots)) err(r, 'draft page without noindex');

  let number = 0;
  for (const fig of root.querySelectorAll('figure.sp-figure, figure.sp-article-cover')) {
    const img = fig.querySelector('img');
    if (!img?.getAttribute('alt')?.trim()) err(r, `figure "${fig.id}" has no image alt text`);
    if (!fig.querySelector('picture source[srcset]')) err(r, `figure "${fig.id}" has no <source srcset>`);
    const children = fig.childNodes.filter((n) => n.nodeType === 1);
    const caption = fig.querySelector('figcaption');
    if (caption && children.at(-1) !== caption) err(r, `figure "${fig.id}": <figcaption> is not the last child`);
    if (fig.classList.contains('sp-figure')) {
      const label = caption?.querySelector('.sp-figure__num')?.text;
      if (!label?.startsWith(`Figure ${++number}`)) err(r, `figure "${fig.id}" is not numbered ${number}`);
    }
    const details = fig.querySelector('details.sp-figure__desc');
    const describedBy = img?.getAttribute('aria-describedby');
    if (!!details !== !!describedBy) err(r, `figure "${fig.id}": description and aria-describedby do not match`);
    if (details && !details.querySelector('summary')?.text.trim()) err(r, `figure "${fig.id}": <summary> has no text`);
    if (describedBy && !fig.querySelector(`#${describedBy}`)?.text.trim()) err(r, `figure "${fig.id}": empty description`);
  }
  for (const link of root.querySelectorAll('a.sp-zoom')) {
    for (const name of ['href', 'data-sp-href-dark', 'data-sp-href-light']) {
      const v = link.getAttribute(name);
      if (v === undefined && name !== 'href') continue;
      if (!v?.endsWith('.avif') || !fileFor(v)) err(r, `zoom link ${name} is not an existing AVIF: ${v}`);
    }
    if (link.nextElementSibling?.tagName !== 'TEMPLATE') err(r, `zoom link without a full-size <template>: ${link.getAttribute('href')}`);
  }
  for (const el of root.querySelectorAll('[aria-describedby]')) {
    // React islands describe dialogs with ids they create on the client.
    if (el.closest('astro-island')) continue;
    for (const id of el.getAttribute('aria-describedby').split(/\s+/).filter(Boolean)) {
      if (!ids.has(id)) err(r, `aria-describedby target "${id}" does not exist`);
    }
  }

  const refs = [];
  const ogImage = root.querySelector('meta[property="og:image"]')?.getAttribute('content');
  if (ogImage) refs.push({ v: ogImage, attr: 'og:image' });
  for (const el of root.querySelectorAll('[href],[src],[srcset],[poster]')) {
    // The 404 page is served for every missing URL; its canonical points at a path with no file.
    if (r === '404.html' && el.getAttribute('rel') === 'canonical') continue;
    for (const attr of ['href', 'src', 'poster']) {
      const v = el.getAttribute(attr);
      if (v) refs.push({ v, attr, tag: el.tagName.toLowerCase() });
    }
    const srcset = el.getAttribute('srcset');
    if (srcset) for (const part of srcset.split(',')) refs.push({ v: part.trim().split(/\s+/)[0], attr: 'srcset' });
  }
  for (const { v, attr, tag } of refs) {
    if (!v || /^(mailto:|tel:|data:|javascript:)/.test(v)) continue;
    let u;
    try {
      u = new URL(v, new URL(url, SITE));
    } catch {
      err(r, `bad ${attr} "${v}"`);
      continue;
    }
    if (u.origin !== SITE.origin) continue;
    if (IGNORE_PREFIX.some((p) => u.pathname.startsWith(p))) continue;
    if (!draftPage && tag === 'a' && isDraftPath(u.pathname)) err(r, `published page links to draft ${u.pathname}`);
    const target = fileFor(u.pathname);
    if (!target) {
      err(r, `broken ${attr} ${u.pathname}`);
      continue;
    }
    if (u.hash && u.hash.length > 1 && target.endsWith('.html')) {
      const id = decodeURIComponent(u.hash.slice(1));
      if (!pages.get(target)?.ids.has(id)) err(r, `missing anchor ${u.pathname}${u.hash}`);
    }
  }
}

// Originals ship only when something links to them.
const referenced = new Set();
for (const f of [...fileSet].filter((x) => /\.(html|md|txt)$/.test(x))) {
  for (const ref of assetRefs(fs.readFileSync(path.join(DIST, f), 'utf8'), `/${f}`, SITE.origin)) referenced.add(ref);
}
for (const f of fileSet) {
  if (isOriginalRaster(`/${f}`) && !referenced.has(`/${f}`)) err(f, 'unreferenced original image published');
}

// Feeds and indexes must not mention drafts.
function checkUrls(file, urls) {
  for (const raw of urls) {
    try {
      const p = new URL(raw, SITE).pathname;
      if (isDraftPath(p) || p === '/drafts/') err(file, `lists draft ${p}`);
    } catch {
      /* not a URL */
    }
  }
}
const read = (f) => (fileSet.has(f) ? fs.readFileSync(path.join(DIST, f), 'utf8') : null);
for (const f of [...fileSet].filter((x) => /^sitemap.*\.xml$/.test(x))) checkUrls(f, [...read(f).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
const rss = read('rss.xml');
if (rss) checkUrls('rss.xml', [...rss.matchAll(/<(?:link|guid)[^>]*>([^<]+)<\/(?:link|guid)>/g)].map((m) => m[1]));
const llms = read('llms.txt');
if (llms) checkUrls('llms.txt', [...llms.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]));
for (const f of [...fileSet].filter((x) => /^search-index\.json/.test(x))) {
  checkUrls(f, (JSON.parse(read(f)).posts ?? []).map((p) => p.url));
}

// Media files.
for (const f of [...fileSet].filter((x) => x.endsWith('.pdf'))) {
  const head = Buffer.alloc(5);
  const fd = fs.openSync(path.join(DIST, f), 'r');
  fs.readSync(fd, head, 0, 5, 0);
  fs.closeSync(fd);
  if (head.toString('latin1') !== '%PDF-') err(f, 'not a PDF');
}
for (const f of [...fileSet].filter((x) => x.endsWith('/_assets/audio/chapters.json'))) {
  const postPage = `${f.replace(/_assets\/audio\/chapters\.json$/, '')}index.html`;
  const ids = pages.get(postPage)?.ids;
  for (const c of JSON.parse(read(f)).chapters ?? []) {
    if (c.targetSectionId && ids && !ids.has(c.targetSectionId)) err(f, `targetSectionId "${c.targetSectionId}" not found on ${urlOf(postPage)}`);
  }
}

if (errors.length) {
  for (const e of errors) console.error(`✗ ${e}`);
  console.error(`\nvalidate-dist: ${errors.length} error(s) in ${pages.size} pages`);
  process.exit(1);
}
console.log(`validate-dist: ok — ${pages.size} pages, ${fileSet.size} files, ${drafts.size} draft post(s)`);
