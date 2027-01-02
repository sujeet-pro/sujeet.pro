// Image candidates: .gen/images/candidates/<id>/<cNNN>/{images, candidate.json} and a contact sheet index.html.
// Candidate ids only ever increase (.gen/images/candidate-ids.json), also after pruning.
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, genPath } from './post.mjs';

const IMG_RE = /\.(png|jpe?g|webp)$/i;

export const candidatesDir = (target, ...parts) => genPath(target, 'images', 'candidates', ...parts);
const counterFile = (target) => genPath(target, 'images', 'candidate-ids.json');

const readJson = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
const writeJson = (file, value) => {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
};

const dirs = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : []);

/** Image ids that have a candidates folder. */
export const candidateImageIds = (target) => dirs(candidatesDir(target)).sort();

export function nextCandidateId(target, imageId) {
  const counters = readJson(counterFile(target)) ?? {};
  const existing = dirs(candidatesDir(target, imageId)).map((d) => Number(/^c(\d+)$/.exec(d)?.[1] ?? 0));
  const n = Math.max(counters[imageId] ?? 0, ...existing) + 1;
  writeJson(counterFile(target), { ...counters, [imageId]: n });
  return `c${String(n).padStart(3, '0')}`;
}

export const saveRecord = (target, record) => writeJson(candidatesDir(target, record.image, record.id, 'candidate.json'), record);

export function listCandidates(target, imageId) {
  return dirs(candidatesDir(target, imageId))
    .filter((d) => /^c\d+$/.test(d))
    .sort()
    .map((d) => {
      const dir = candidatesDir(target, imageId, d);
      const record = readJson(path.join(dir, 'candidate.json'));
      if (!record) return null;
      return { ...record, dir, images: fs.readdirSync(dir).filter((f) => IMG_RE.test(f)) };
    })
    .filter(Boolean);
}

/** Candidates nobody has decided on yet. */
export const pendingCandidates = (target, imageId) => listCandidates(target, imageId).filter((c) => c.status === 'pending' && c.images.length);

/** Every image file still under candidates/ (finished candidates and unimported incoming files). */
export function candidateFiles(target, dir = candidatesDir(target)) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const file = path.join(dir, d.name);
    if (d.isDirectory()) return candidateFiles(target, file);
    return IMG_RE.test(d.name) ? [file] : [];
  });
}

const previousFile = (target, imageId) => candidatesDir(target, imageId, 'previous.json');
/** `{ entry, sources }`: the plan entry and any diagram sources (file name → text) saved by --revise. */
export const previousVersion = (target, imageId) => readJson(previousFile(target, imageId));
export const dropPrevious = (target, imageId) => fs.rmSync(previousFile(target, imageId), { force: true });

const diagramFiles = (imageId) => [`${imageId}.mmd`, `${imageId}.mobile.mmd`];

/** Remember an image before it is revised (first call wins until the next pick or prune). */
export function savePrevious(target, entry) {
  if (previousVersion(target, entry.id)) return false;
  const files = diagramFiles(entry.id).map((f) => [f, genPath(target, 'diagrams', f)]);
  const sources = Object.fromEntries(files.filter(([, file]) => fs.existsSync(file)).map(([f, file]) => [f, fs.readFileSync(file, 'utf8')]));
  writeJson(previousFile(target, entry.id), { entry, sources });
  return true;
}

export function restoreSources(target, previous) {
  for (const [f, text] of Object.entries(previous.sources)) fs.writeFileSync(genPath(target, 'diagrams', f), text);
}

/** True while a revision or its candidates wait for a decision: the published image must not be re-rendered. */
export const isUndecided = (target, imageId) => !!previousVersion(target, imageId) || pendingCandidates(target, imageId).length > 0;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const CSS = `body{margin:0;padding:24px;font:15px/1.45 system-ui,sans-serif;background:#808080;color:#111}
section{margin-bottom:32px}h1{font-size:20px}h2{font-size:17px}
article{background:#fff;border-radius:10px;padding:12px;margin-bottom:14px}
.row{display:flex;flex-wrap:wrap;gap:12px}figure{margin:0;flex:1 1 360px;max-width:640px}
img{width:100%;height:auto;display:block;border-radius:6px}figcaption{font-size:12px;color:#555}
.meta{margin:0 0 8px}code{background:#eee;border-radius:4px;padding:1px 5px}`;

/** `current`: { <image id>: [{ label, file }] } with the published files to compare against. */
export function writeContactSheet(target, current = {}) {
  const sheet = candidatesDir(target, 'index.html');
  const figure = (label, file) =>
    `<figure><img src="${esc(path.relative(candidatesDir(target), file).split(path.sep).map(encodeURIComponent).join('/'))}" alt="${esc(label)}" loading="lazy"><figcaption>${esc(label)}</figcaption></figure>`;
  const sections = candidateImageIds(target).flatMap((id) => {
    const list = listCandidates(target, id).filter((c) => c.images.length);
    if (!list.length) return [];
    const published = (current[id] ?? []).filter((c) => fs.existsSync(c.file));
    const cards = list.map((c) => {
      const scores = Object.entries(c.qa ?? {}).map(([v, q]) => `${v} ${q.passed ? '✓' : '✗'}${q.score === null || q.score === undefined ? '' : ` ${q.score}/10`}${q.about ? ` reads as “${q.about}”` : ''}${q.issues?.length ? ` (${q.issues.join('; ')})` : ''}`);
      const shown = c.images.filter((f) => !/^(source\.|art\.)/.test(f)).sort((a, b) => Number(a.includes('dark')) - Number(b.includes('dark')));
      return `<article><p class="meta"><code>${esc(id)}@${esc(c.id)}</code> ${esc(c.status)} · ${esc(c.renderer)}${c.seed === null ? '' : ` · seed ${c.seed}`}${c.note ? ` · “${esc(c.note)}”` : ''}${scores.length ? `<br>QA: ${esc(scores.join(', '))}` : ''}</p><div class="row">${shown.map((f) => figure(f, path.join(c.dir, f))).join('')}</div></article>`;
    });
    const now = published.length ? `<article><p class="meta"><strong>Current (published)</strong></p><div class="row">${published.map((c) => figure(c.label, c.file)).join('')}</div></article>` : '';
    return [`<section><h2>${esc(id)}</h2>${now}${cards.join('')}</section>`];
  });
  if (!sections.length) {
    fs.rmSync(sheet, { force: true });
    return null;
  }
  ensureDir(candidatesDir(target));
  fs.writeFileSync(sheet, `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Image candidates: ${esc(target.id)}</title><style>${CSS}</style></head><body><h1>Image candidates: ${esc(target.id)}</h1>\n${sections.join('\n')}\n</body></html>\n`);
  return sheet;
}
