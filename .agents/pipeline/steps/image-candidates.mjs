// `images` candidate flags: --revise, --candidates N, --import-candidates, --pick <id>@cNNN, --prune [id].
// Generating candidates never touches _assets/, frontmatter, plan.json or the lock; only --pick does.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { THEME } from '../config.mjs';
import { launchBrowser } from '../lib/browser.mjs';
import { candidateImageIds, candidatesDir, dropPrevious, listCandidates, nextCandidateId, previousVersion, restoreSources, savePrevious, saveRecord, writeContactSheet } from '../lib/candidates.mjs';
import { abs, artJob, artSet, comfyJob, comfySet, composeSocial, importHash, importVariant, INCOMING_EXT, incomingDir, incomingStem, label, lockKey, socialArt, socialCards } from '../lib/image-jobs.mjs';
import { record } from '../lib/lock.mjs';
import { completeEntry, imagePreset, readPlan, seriesStyle, writePlan } from '../lib/plan.mjs';
import { ensureDir, fileHash, genPath, hashOf } from '../lib/post.mjs';
import { logQa, publishItem, renderComfy } from '../lib/render-comfy.mjs';
import { seedFor } from '../lib/sets.mjs';
import { renderFigureTemplate, templateHash } from '../lib/templates.mjs';
import { log, warn } from '../lib/log.mjs';
import { deriveMobile, renderDiagrams, renderMermaid } from './diagrams.mjs';

const STEP = 'images';
export const CANDIDATE_FLAGS = ['revise', 'candidates', 'importCandidates', 'pick', 'prune'];

/** Plan fields a candidate may change; `--pick` copies them back. */
const ENTRY_FIELDS = ['renderer', 'style', 'scene', 'prompts', 'customPrompts', 'alt', 'text', 'art', 'template', 'data', 'mermaid', 'caption', 'description'];

const thumbs = (entry) => (entry.kind === 'social' ? entry.variants.filter((v) => v.layout === 'og').concat(entry.variants).slice(0, 1) : entry.variants.filter((v) => v.layout === 'desktop'));
const candidateName = (entry, v) => `${entry.kind === 'social' ? v.layout : [v.layout, v.theme].join('.')}${path.extname(v.file)}`;

/** The published files each candidate is compared against. */
function currentImages(target, plan, preset) {
  return Object.fromEntries(
    plan.images.map((e) => {
      const entry = completeEntry(e, { preset, authored: true });
      return [e.id, thumbs(entry).map((v) => ({ label: candidateName(entry, v), file: abs(target, v) }))];
    }),
  );
}

function sheet(target) {
  const plan = readPlan(target);
  const file = writeContactSheet(target, currentImages(target, plan, imagePreset()));
  if (file) log(STEP, `contact sheet: ${path.relative(process.cwd(), file)}`);
}

const newRecord = (target, entry, id, { renderer, seed = null, note, files, qa = {} }) => ({
  id,
  image: entry.id,
  kind: entry.kind,
  renderer,
  status: 'pending',
  createdAt: new Date().toISOString(),
  note: note ?? null,
  seed,
  files,
  qa,
  scene: entry.scene ?? null,
  prompts: entry.prompts ?? null,
  entry,
  previous: previousVersion(target, entry.id),
});

const qaOf = (item) => ({ passed: !item.issues.length, score: item.vision?.score ?? null, about: item.vision?.about ?? null, issues: item.issues, notes: item.notes ?? [], seed: item.seed, attempt: item.attempt });

// ---------------------------------------------------------------- generate

async function generate(target, entries, preset, opts) {
  const count = opts.candidates;
  const comfy = [];
  const local = [];
  for (const entry of entries) {
    const socialTemplate = entry.kind === 'social' && entry.renderer === 'template';
    if (entry.renderer === 'comfyui' || socialTemplate) comfy.push(entry);
    else if (['template', 'mermaid'].includes(entry.renderer)) local.push(entry);
    else throw new Error(`${entry.id}: renderer "${entry.renderer}" cannot be rendered locally; generate the images and use --import-candidates`);
  }
  if (opts.dryRun) {
    for (const e of [...comfy, ...local]) log(STEP, `would render ${local.includes(e) ? 1 : count} candidate(s) of ${e.id}`);
    return { status: 'skipped' };
  }

  // One render batch for everything, so the image and vision models are loaded once per attempt.
  const plans = comfy.flatMap((entry) =>
    Array.from({ length: count }, () => {
      const cid = nextCandidateId(target, entry.id);
      const seed = seedFor(target.id, entry.id, cid, Date.now());
      // The pinned seed is for the published image; each candidate gets its own.
      const own = { ...entry, seed };
      const tag = (job) => ({ ...job, label: job.label.replace(entry.id, `${entry.id}@${cid}`) });
      let set = null;
      if (entry.kind === 'social') {
        if (socialArt(preset, entry).renderer === 'comfyui') set = artSet(own, tag(artJob(target, preset, own)));
        else if (socialArt(preset, entry).renderer !== 'gradient') throw new Error(`${entry.id}: art.renderer is not comfyui; use --import-candidates`);
      } else set = comfySet(own, thumbs(entry).map((v) => tag(comfyJob(target, preset, own, v))));
      if (set) Object.assign(set, { id: `${entry.id}@${cid}`, seedKey: `${entry.id}|${cid}` });
      return { entry, cid, set };
    }),
  );
  const results = await renderComfy(target, plans.map((p) => p.set).filter(Boolean), preset, opts);
  if (results.length) logQa(target, results);

  let browser = null;
  const getBrowser = async () => (browser ??= await launchBrowser());
  try {
    for (const { entry, cid, set } of plans) {
      const result = results.find((r) => r.set === set);
      const dir = ensureDir(candidatesDir(target, entry.id, cid));
      const files = {};
      const qa = {};
      if (entry.kind === 'social') {
        const art = result ? path.join(dir, 'art.png') : null;
        if (result) {
          fs.copyFileSync(result.items[0].file, art);
          files.art = 'art.png';
          qa.art = qaOf(result.items[0]);
        }
        const [card] = socialCards(target, preset, entry, thumbs(entry), art, 'candidate');
        files.og = candidateName(entry, card.v);
        await composeSocial(await getBrowser(), preset, card, path.join(dir, files.og));
      } else {
        for (const item of result.items) {
          files[item.job.variant] = `${item.job.variant}.${item.job.format}`;
          fs.copyFileSync(item.file, path.join(dir, files[item.job.variant]));
          qa[item.job.variant] = qaOf(item);
        }
      }
      saveRecord(target, newRecord(target, entry, cid, { renderer: 'comfyui', seed: result?.seed ?? null, note: opts.note, files, qa }));
      const passed = result?.passed ?? true;
      (passed ? log : warn)(STEP, `candidate ${entry.id}@${cid}${passed ? '' : ' (failed QA; kept for you to judge)'}`);
    }
    for (const entry of local) await localCandidate(target, entry, getBrowser, opts);
  } finally {
    await browser?.close();
  }
  sheet(target);
  return { status: 'done' };
}

const mermaidPair = (target, entry) => {
  const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
  const desktop = read(genPath(target, 'diagrams', `${entry.id}.mmd`)) ?? entry.mermaid;
  if (!desktop) throw new Error(`${entry.id}: no Mermaid source`);
  return { desktop, mobile: read(genPath(target, 'diagrams', `${entry.id}.mobile.mmd`)) ?? deriveMobile(desktop) };
};

/** Templates and Mermaid are deterministic: one candidate of the current plan data per run. */
async function localCandidate(target, entry, getBrowser, opts) {
  if (opts.candidates > 1) warn(STEP, `${entry.id}: ${entry.renderer} output is deterministic; one candidate (edit the ${entry.renderer === 'mermaid' ? 'source' : 'data'} and run again for another)`);
  const source = entry.renderer === 'mermaid' ? mermaidPair(target, entry) : null;
  const cid = nextCandidateId(target, entry.id);
  const dir = ensureDir(candidatesDir(target, entry.id, cid));
  const files = {};
  for (const v of thumbs(entry)) {
    const key = `${v.layout}.${v.theme}`;
    files[key] = candidateName(entry, v);
    const out = path.join(dir, files[key]);
    if (source) fs.writeFileSync(out, (await renderMermaid(await getBrowser(), source[v.layout], v)).png);
    else {
      const png = await renderFigureTemplate(await getBrowser(), entry.template, entry.data, v);
      await sharp(png).flatten({ background: THEME[v.theme].background }).png({ compressionLevel: 9 }).toFile(out);
    }
  }
  const own = source ? { ...entry, mermaid: source.desktop } : entry;
  saveRecord(target, { ...newRecord(target, own, cid, { renderer: entry.renderer, note: opts.note, files }), mermaidMobile: source?.mobile ?? null });
  log(STEP, `candidate ${entry.id}@${cid}`);
}

// ---------------------------------------------------------------- import (Nano Banana)

const IMPORT_RE = new RegExp(`^(.+?)(?:\\.(light|dark))?\\.(${INCOMING_EXT.join('|')})$`, 'i');

async function importCandidates(target, entries, preset, opts) {
  let made = 0;
  for (const entry of entries) {
    const from = candidatesDir(target, entry.id, 'incoming');
    if (!fs.existsSync(from)) continue;
    if (['mermaid', 'template'].includes(entry.renderer) && entry.kind !== 'social') throw new Error(`${entry.id}: ${entry.renderer} figures are not imported; edit the source and use --candidates 1`);
    const groups = new Map();
    for (const f of fs.readdirSync(from).sort()) {
      const m = IMPORT_RE.exec(f);
      if (m) groups.set(m[1], { ...groups.get(m[1]), [m[2] ?? 'any']: path.join(from, f) });
    }
    for (const [n, sources] of groups) {
      const variants = thumbs(entry);
      const sourceFor = (v) => (entry.kind === 'social' ? (sources.any ?? sources.dark) : sources[v.theme]);
      if (variants.some((v) => !sourceFor(v))) {
        warn(STEP, `${entry.id}: incoming "${n}" needs ${variants.map((v) => `${n}.${v.theme ?? 'dark'}.png`).join(' and ')}; skipped`);
        continue;
      }
      if (opts.dryRun) {
        log(STEP, `would import candidate "${n}" of ${entry.id}`);
        continue;
      }
      const cid = nextCandidateId(target, entry.id);
      const dir = ensureDir(candidatesDir(target, entry.id, cid));
      const files = {};
      const qa = {};
      // A template social card treats the incoming image as background art; other kinds are the image itself.
      const asArt = entry.kind === 'social' && entry.renderer === 'template';
      for (const v of variants) {
        const source = sourceFor(v);
        const key = entry.kind === 'social' ? v.layout : `${v.layout}.${v.theme}`;
        files[key] = candidateName(entry, v);
        const kept = asArt ? 'art.png' : `source.${entry.kind === 'social' ? 'any' : v.theme}${path.extname(source)}`;
        fs.copyFileSync(source, path.join(dir, kept));
        if (asArt) {
          files.art = kept;
          const [card] = socialCards(target, preset, entry, [v], path.join(dir, kept), 'candidate');
          const browser = await launchBrowser();
          try {
            await composeSocial(browser, preset, card, path.join(dir, files[key]));
          } finally {
            await browser.close();
          }
        } else {
          const { issues } = await importVariant(target, entry, v, source, preset, { noQa: true, out: path.join(dir, files[key]) });
          qa[key] = { passed: !issues.length, score: null, issues, notes: [] };
        }
      }
      for (const source of new Set(variants.map(sourceFor))) fs.rmSync(source);
      saveRecord(target, newRecord(target, entry, cid, { renderer: 'nano-banana', note: opts.note, files, qa }));
      log(STEP, `candidate ${entry.id}@${cid} (from incoming "${n}")`);
      made++;
    }
    if (fs.existsSync(from) && !fs.readdirSync(from).length) fs.rmdirSync(from);
  }
  if (!made) return { status: 'skipped', note: 'no complete files in .gen/images/candidates/<id>/incoming/' };
  sheet(target);
  return { status: 'done' };
}

// ---------------------------------------------------------------- pick

/** The plan entry with the candidate's fields; `null` values in the snapshot are kept as written. */
function picked(current, candidate) {
  const next = { ...current };
  for (const key of ENTRY_FIELDS) {
    if (candidate.entry[key] === undefined) delete next[key];
    else next[key] = candidate.entry[key];
  }
  if (candidate.seed === null) delete next.seed;
  else next.seed = candidate.seed;
  next.pickedFrom = candidate.id;
  return next;
}

async function publishComfy(target, preset, entry, candidate, dir, opts) {
  const jobs = entry.variants.map((v) => comfyJob(target, preset, entry, v));
  const approved = jobs.filter((j) => candidate.files[j.variant]);
  const rest = jobs.filter((j) => !candidate.files[j.variant]);
  // The approved files stay as they are; the remaining variants are their own set, from the candidate's seed.
  const results = rest.length ? await renderComfy(target, [{ ...comfySet(entry, rest), seed: candidate.seed }], preset, { ...opts, reroll: false }) : [];
  if (results.length) logQa(target, results);
  if (results.some((r) => !r.passed)) throw new Error(`${entry.id}: the remaining variants failed QA (.gen/images/qa.json); nothing changed. Retry, pick another candidate or pass --no-qa`);
  for (const job of approved) {
    const q = candidate.qa[job.variant];
    if (q && !q.passed) warn(STEP, `${job.label}: publishing your pick although QA said: ${q.issues.join('; ')}`);
    publishItem(target, { job, file: path.join(dir, candidate.files[job.variant]), seed: candidate.seed, attempt: q?.attempt ?? 1, vision: q?.score === null ? null : { score: q?.score } }, opts);
  }
  for (const item of results.flatMap((r) => r.items)) publishItem(target, item, opts);
}

async function publishImported(target, preset, entry, candidate, dir) {
  const source = (v) => {
    const stem = `source.${entry.kind === 'social' ? 'any' : v.theme}.`;
    const file = fs.readdirSync(dir).find((f) => f.startsWith(stem));
    if (!file) throw new Error(`${entry.id}@${candidate.id}: ${stem}* is missing`);
    return path.join(dir, file);
  };
  const inbox = ensureDir(incomingDir(target));
  // Per-size files from an older round would win over the picked one.
  const stems = entry.variants.map((v) => incomingStem(entry, v)).concat(entry.id);
  for (const f of fs.readdirSync(inbox)) if (stems.includes(f.replace(/\.\w+$/, ''))) fs.rmSync(path.join(inbox, f));
  for (const v of entry.variants) {
    const src = source(v);
    const stem = entry.kind === 'social' ? entry.id : incomingStem(entry, v);
    const saved = path.join(inbox, `${stem}${path.extname(src)}`);
    fs.copyFileSync(src, saved);
    const { issues } = await importVariant(target, entry, v, saved, preset, { noQa: true });
    if (issues.length) warn(STEP, `${label(entry, v)}: ${issues.join('; ')}`);
    record(target, lockKey(entry, v), importHash(preset, v, saved), [v.file], { imported: path.basename(saved), pickedFrom: candidate.id });
  }
  if (entry.variants.some((v) => v.layout !== 'desktop' && entry.kind !== 'social')) warn(STEP, `${entry.id}: other layouts were cropped from the picked image; check them, or replace .gen/images/incoming/ and --import`);
}

async function publishSocial(target, preset, entry, candidate, dir, getBrowser) {
  const art = socialArt(preset, entry);
  let artFile = null;
  let artKey = 'gradient';
  if (candidate.files.art) {
    const picked = path.join(dir, candidate.files.art);
    if (art.renderer === 'comfyui') {
      const job = artJob(target, preset, entry);
      ensureDir(path.dirname(job.out));
      fs.copyFileSync(picked, job.out);
      record(target, job.key, job.inputHash, [path.relative(target.dir, job.out)], { seed: candidate.seed, pickedFrom: candidate.id });
      artFile = job.out;
      artKey = job.inputHash;
    } else {
      artFile = path.join(ensureDir(incomingDir(target)), `${entry.id}.png`);
      fs.copyFileSync(picked, artFile);
      artKey = fileHash(artFile);
    }
  }
  for (const card of socialCards(target, preset, entry, entry.variants, artFile, artKey)) {
    await composeSocial(await getBrowser(), preset, card, abs(target, card.v));
    record(target, lockKey(entry, card.v), card.inputHash, [card.v.file]);
    log(STEP, `  → ${card.v.file}`);
  }
}

async function publishFigure(target, preset, entry, candidate, getBrowser, opts) {
  if (entry.renderer === 'mermaid') {
    const dir = ensureDir(genPath(target, 'diagrams'));
    fs.writeFileSync(path.join(dir, `${entry.id}.mmd`), `${entry.mermaid.trim()}\n`);
    if (candidate.mermaidMobile && candidate.mermaidMobile !== deriveMobile(entry.mermaid)) fs.writeFileSync(path.join(dir, `${entry.id}.mobile.mmd`), candidate.mermaidMobile);
    const r = await renderDiagrams(target, [entry.id], { ...opts, force: true, themes: undefined });
    if (r.failed.length) throw new Error(`${entry.id}: diagram failed to render`);
    return;
  }
  for (const v of entry.variants) {
    const png = await renderFigureTemplate(await getBrowser(), entry.template, entry.data, v);
    await sharp(png).flatten({ background: THEME[v.theme].background }).png({ compressionLevel: 9 }).toFile(abs(target, v));
    record(target, lockKey(entry, v), hashOf('figure-template.v1', entry.template, entry.data, v, templateHash(entry.template), THEME), [v.file]);
    log(STEP, `  → ${v.file}`);
  }
}

async function pick(target, spec, preset, opts) {
  const [imageId, cid] = spec.split('@');
  const plan = readPlan(target);
  const index = plan.images.findIndex((e) => e.id === imageId);
  if (index < 0 || !cid) throw new Error(`--pick takes <image id>@cNNN; got "${spec}"`);
  const all = listCandidates(target, imageId);
  const candidate = all.find((c) => c.id === cid);
  if (!candidate) throw new Error(`no candidate ${spec} (have: ${all.map((c) => c.id).join(', ') || 'none'})`);
  if (Object.values(candidate.files).some((f) => !fs.existsSync(path.join(candidate.dir, f)))) throw new Error(`${spec}: its images were pruned`);
  if (opts.dryRun) {
    log(STEP, `would publish ${spec}`);
    return;
  }
  const next = picked(plan.images[index], candidate);
  // An imported image replaces the renderer, except that a template card keeps its template and takes the art.
  if (candidate.renderer === 'nano-banana') {
    if (next.kind === 'social' && next.renderer === 'template') next.art = { ...next.art, renderer: 'nano-banana' };
    else next.renderer = 'nano-banana';
  }
  const { style: bible } = seriesStyle(target);
  const entry = completeEntry(next, { preset, bible, authored: true });

  let browser = null;
  const getBrowser = async () => (browser ??= await launchBrowser());
  try {
    if (entry.kind === 'social' && entry.renderer === 'template') await publishSocial(target, preset, entry, candidate, candidate.dir, getBrowser);
    else if (entry.renderer === 'nano-banana') await publishImported(target, preset, entry, candidate, candidate.dir);
    else if (entry.renderer === 'comfyui') await publishComfy(target, preset, entry, candidate, candidate.dir, opts);
    else await publishFigure(target, preset, entry, candidate, getBrowser, opts);
  } finally {
    await browser?.close();
  }

  // A pick is a decision by hand: lock the plan so image-plan never writes over it.
  plan.images[index] = next;
  if (!plan.locked) log(STEP, 'plan.json is now locked (keeps the picked image)');
  plan.locked = true;
  writePlan(target, plan);
  for (const c of listCandidates(target, imageId)) {
    const status = c.id === cid ? 'picked' : c.status === 'pending' ? 'rejected' : c.status;
    const { dir, images, ...data } = c;
    saveRecord(target, { ...data, status });
  }
  dropPrevious(target, imageId);
  log(STEP, `${target.id}: picked ${spec}; now run \`link\`, then \`images --prune ${imageId}\` before merging`);
}

// ---------------------------------------------------------------- prune

function prune(target, ids, opts) {
  const targets = ids.length ? ids : candidateImageIds(target);
  for (const imageId of targets) {
    const dir = candidatesDir(target, imageId);
    if (!fs.existsSync(dir)) {
      warn(STEP, `${target.id}: no candidates for ${imageId}`);
      continue;
    }
    if (opts.dryRun) {
      log(STEP, `would prune ${imageId}`);
      continue;
    }
    // A revision nobody picked goes back, so a later run cannot re-render the published image from it.
    const previous = previousVersion(target, imageId);
    const plan = readPlan(target);
    const index = plan.images.findIndex((e) => e.id === imageId);
    if (previous && index >= 0) {
      plan.images[index] = previous.entry;
      restoreSources(target, previous);
      writePlan(target, plan);
      log(STEP, `${imageId}: nothing picked; restored the previous plan entry`);
    }
    if (opts.allCandidates) fs.rmSync(dir, { recursive: true, force: true });
    else {
      for (const name of fs.readdirSync(dir)) {
        const keep = listCandidates(target, imageId).find((c) => c.id === name && c.status === 'picked');
        if (!keep) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
        else for (const image of keep.images) fs.rmSync(path.join(keep.dir, image));
      }
      if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
    }
    log(STEP, `pruned ${imageId}`);
  }
  const root = candidatesDir(target);
  if (opts.allCandidates && !ids.length) fs.rmSync(root, { recursive: true, force: true });
  if (!opts.dryRun && fs.existsSync(root)) sheet(target);
}

export async function runCandidates(target, { plan, entries, preset }, opts) {
  if (opts.prune) {
    prune(target, opts.prune === true ? (opts.ids ?? []) : opts.prune, opts);
    return { status: opts.dryRun ? 'skipped' : 'done' };
  }
  if (opts.pick) {
    for (const spec of opts.pick) await pick(target, spec, preset, opts);
    if (!opts.dryRun) sheet(target);
    return { status: opts.dryRun ? 'skipped' : 'done' };
  }
  if (!opts.ids && !opts.targets) throw new Error('name the images with --ids (candidates are made one image at a time or a few)');
  const unknown = (opts.ids ?? []).filter((id) => !plan.images.some((e) => e.id === id));
  if (unknown.length) throw new Error(`not in plan.json: ${unknown.join(', ')} (have: ${plan.images.map((e) => e.id).join(', ')})`);
  if (opts.revise) {
    for (const e of entries) {
      const raw = plan.images.find((x) => x.id === e.id);
      log(STEP, savePrevious(target, raw) ? `${e.id}: saved the current plan entry; now edit it in plan.json (delete its prompts)` : `${e.id}: a previous version is already saved`);
    }
    return { status: 'done' };
  }
  if (opts.importCandidates) return importCandidates(target, entries, preset, opts);
  if (!Number.isInteger(opts.candidates) || opts.candidates < 1 || opts.candidates > 12) throw new Error('--candidates takes a number from 1 to 12');
  return generate(target, entries, preset, opts);
}
