// Step 3: render every image in .gen/images/plan.json by its renderer (comfyui, nano-banana import,
// HTML template, Mermaid, manual) at the exact sizes, check it, and publish passes to _assets/.
// Candidate flags (--candidates, --import-candidates, --pick, --prune, --revise) are in image-candidates.mjs.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { THEME } from '../config.mjs';
import { launchBrowser } from '../lib/browser.mjs';
import { isUndecided } from '../lib/candidates.mjs';
import { abs, artJob, artSet, comfyJob, comfySet, composeSocial, importHash, importVariant, incoming, incomingDir, incomingFor, incomingStem, label, lockKey, socialArt, socialCards } from '../lib/image-jobs.mjs';
import { isFresh, lockEntry, record } from '../lib/lock.mjs';
import { completeEntry, imagePreset, readPlan, seriesStyle } from '../lib/plan.mjs';
import { assetPath, ensureDir, fileHash, genPath, hashOf, sha256 } from '../lib/post.mjs';
import { renderJobs } from '../lib/render-comfy.mjs';
import { renderFigureTemplate, templateHash } from '../lib/templates.mjs';
import { fail, log, warn } from '../lib/log.mjs';
import { renderDiagrams } from './diagrams.mjs';
import { CANDIDATE_FLAGS, runCandidates } from './image-candidates.mjs';

export const name = 'images';
export const describe = 'Render every plan.json image (ComfyUI, templates, Mermaid, Nano Banana --import) at exact sizes';

/** The long description next to a figure, for screen readers. Hand edits are never overwritten. */
function writeSidecar(target, entry, dryRun) {
  if (entry.kind !== 'figure' || !entry.description) return false;
  const file = assetPath(target, `${entry.id}.md`);
  const content = `${entry.description.trim()}\n`;
  const key = `sidecar:${entry.id}`;
  if (fs.existsSync(file)) {
    if (fs.readFileSync(file, 'utf8') === content) return false;
    if (lockEntry(target, key)?.outputs?.[`_assets/${entry.id}.md`] !== fileHash(file)) return false;
  }
  if (dryRun) return false;
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, content);
  record(target, key, sha256(content), [`./_assets/${entry.id}.md`]);
  log(name, `wrote _assets/${entry.id}.md`);
  return true;
}

function printPrompts(target, entries, bible) {
  console.log(`\n# Image prompts: ${target.id}\n`);
  if (bible?.referenceImages?.length) console.log(`Reference images for generate_image (relative to the series .gen/ folder): ${bible.referenceImages.join(', ')}\n`);
  for (const e of entries) {
    console.log(`## ${e.id} (${e.kind}, ${e.renderer}${e.template ? `:${e.template}` : ''}${e.style ? `, ${e.style}` : ''})`);
    for (const v of e.variants) {
      const size = v.height ? `${v.width}x${v.height}` : `${v.width} wide, height fits content (max ${v.maxHeight})`;
      console.log(`- ${v.file}  ${size}${v.aspect ? `  aspect ${v.aspect}` : ''}`);
      if (e.renderer === 'nano-banana') console.log(`  save as: .gen/images/incoming/${incomingStem(e, v)}.png`);
    }
    if (e.kind === 'social' && e.renderer === 'nano-banana' && e.variants.length > 1) console.log(`  (or one image for all sizes: .gen/images/incoming/${e.id}.png, cropped per size; check that no text is cut)`);
    if (e.text) console.log(`  text: ${JSON.stringify(e.text)}`);
    for (const [theme, prompt] of Object.entries(e.prompts ?? {})) console.log(`\nprompt (${theme}):\n${prompt}`);
    if (e.kind === 'social' && e.art?.prompt) {
      console.log(`\nbackground art (${e.art.renderer}), ${e.art.size.join('x')} aspect ${e.art.aspect}${e.art.renderer === 'nano-banana' ? `, save as: .gen/images/incoming/${e.id}.png` : ''}:\n${e.art.prompt}`);
    }
    console.log('');
  }
}

export async function run(target, opts = {}) {
  const preset = imagePreset();
  const plan = readPlan(target);
  if (!plan) return { status: 'skipped', note: 'no .gen/images/plan.json (run image-plan first)' };
  const { style: bible } = seriesStyle(target);
  const wanted = (e) => (!opts.ids || opts.ids.includes(e.id)) && (!opts.targets || opts.targets.includes(e.id) || opts.targets.includes(e.kind));
  const entries = plan.images.filter(wanted).map((e) => {
    // A hand-written plan may omit sizes or prompts; fill them in memory without touching the file.
    return completeEntry(e, { preset, bible, authored: true });
  });
  if (opts.printPrompts) {
    printPrompts(target, entries, bible);
    return { status: 'skipped' };
  }
  if (CANDIDATE_FLAGS.some((f) => opts[f])) return runCandidates(target, { plan, entries, preset }, opts);

  const comfy = [];
  const imports = [];
  const figures = [];
  const socials = [];
  const diagrams = [];
  const waiting = [];
  let wrote = 0;

  /** A revised entry with undecided candidates must not overwrite the published image. */
  const held = (entry) => {
    if (opts.force || !isUndecided(target, entry.id)) return false;
    warn(name, `${target.id}: ${entry.id} is being revised; not re-rendered (images --pick ${entry.id}@cNNN or --prune ${entry.id})`);
    return true;
  };

  for (const entry of entries) {
    const variants = entry.variants.filter((v) => !v.theme || !opts.themes || opts.themes.includes(v.theme));
    if (writeSidecar(target, entry, opts.dryRun)) wrote++;

    if (entry.renderer === 'mermaid') {
      if (!held(entry)) diagrams.push(entry);
    }
    else if (entry.renderer === 'manual') {
      for (const v of variants) if (!fs.existsSync(abs(target, v))) waiting.push(`${v.file} (manual)`);
    } else if (entry.renderer === 'comfyui') {
      // Every variant, whatever --themes says: they share one composition.
      const jobs = entry.variants.map((v) => comfyJob(target, preset, entry, v));
      if ((opts.force || jobs.some((j) => !isFresh(target, j.key, j.inputHash))) && !held(entry)) {
        if (variants.length < entry.variants.length) warn(name, `${entry.id}: --themes ignored; all variants are rendered together`);
        comfy.push(comfySet(entry, jobs));
      }
    } else if (entry.renderer === 'nano-banana') {
      for (const v of variants) {
        const source = incomingFor(target, entry, v);
        if (!source) {
          if (!fs.existsSync(abs(target, v))) waiting.push(`.gen/images/incoming/${incomingStem(entry, v)}.png`);
          continue;
        }
        const inputHash = importHash(preset, v, source);
        if ((opts.force || !isFresh(target, lockKey(entry, v), inputHash)) && !held(entry)) imports.push({ entry, v, source, inputHash });
      }
    } else if (entry.renderer === 'template' && entry.kind === 'social') {
      const art = socialArt(preset, entry);
      let artKey = 'gradient';
      let artFile = null;
      let job = null;
      if (art.renderer === 'comfyui') {
        job = artJob(target, preset, entry);
        artFile = job.out;
        artKey = job.inputHash;
      } else if (art.renderer === 'nano-banana') {
        artFile = incoming(target, entry.id);
        if (!artFile) {
          waiting.push(`.gen/images/incoming/${entry.id}.png`);
          continue;
        }
        artKey = fileHash(artFile);
      }
      const todo = socialCards(target, preset, entry, variants, artFile, artKey).filter((j) => opts.force || opts.reroll || !isFresh(target, lockKey(entry, j.v), j.inputHash));
      if (!todo.length || held(entry)) continue;
      socials.push(...todo);
      // The art is a cache file: render it only when a card needs it and the cached one is not current.
      if (job && (opts.reroll || !isFresh(target, job.key, artKey))) comfy.push(artSet(entry, job));
    } else if (entry.renderer === 'template') {
      const todo = variants
        .map((v) => ({ entry, v, inputHash: hashOf('figure-template.v1', entry.template, entry.data, v, templateHash(entry.template), THEME) }))
        .filter((j) => opts.force || !isFresh(target, lockKey(entry, j.v), j.inputHash));
      if (todo.length && !held(entry)) figures.push(...todo);
    } else throw new Error(`${entry.id}: unknown renderer "${entry.renderer}"`);
  }

  if (opts.import) comfy.length = figures.length = diagrams.length = 0;
  const pendingSocial = opts.import ? socials.filter((j) => !j.artFile || j.artFile.startsWith(incomingDir(target))) : socials;
  if (waiting.length) warn(name, `${target.id}: waiting for ${waiting.length} file(s) (images --print-prompts shows what to make): ${waiting.join(', ')}`);

  if (opts.dryRun) {
    for (const j of comfy.flatMap((s) => s.jobs)) log(name, `would render ${j.label} with ComfyUI (${j.width}x${j.height})`);
    for (const j of [...figures, ...pendingSocial]) log(name, `would render ${label(j.entry, j.v)} from a template`);
    for (const j of imports) log(name, `would import ${label(j.entry, j.v)} from ${path.basename(j.source)}`);
    if (diagrams.length) await renderDiagrams(target, diagrams.map((e) => e.id), opts, {});
    return { status: 'skipped' };
  }

  let failed = 0;
  ensureDir(assetPath(target));
  if (diagrams.length) {
    const r = await renderDiagrams(target, diagrams.map((e) => e.id), opts, Object.fromEntries(diagrams.map((e) => [e.id, e.mermaid])));
    wrote += r.rendered;
    failed += r.failed.length;
  }
  for (const j of imports) {
    if ((await importVariant(target, j.entry, j.v, j.source, preset, opts)).ok) {
      record(target, lockKey(j.entry, j.v), j.inputHash, [j.v.file], { imported: path.basename(j.source) });
      wrote++;
    } else failed++;
  }

  let browser = null;
  const getBrowser = async () => (browser ??= await launchBrowser());
  try {
    for (const j of figures) {
      try {
        const png = await renderFigureTemplate(await getBrowser(), j.entry.template, j.entry.data, j.v);
        await sharp(png).flatten({ background: THEME[j.v.theme].background }).png({ compressionLevel: 9 }).toFile(abs(target, j.v));
        record(target, lockKey(j.entry, j.v), j.inputHash, [j.v.file]);
        log(name, `  ✓ ${label(j.entry, j.v)} (${j.entry.template}) → ${j.v.file}`);
        wrote++;
      } catch (err) {
        fail(name, `${label(j.entry, j.v)}: ${err.message}`);
        failed++;
      }
    }

    const lost = await renderJobs(target, comfy, preset, opts);
    failed += lost.length;
    wrote += comfy.flatMap((s) => s.jobs).length - lost.length;
    const lostArt = new Set(lost.map((j) => j.out));

    for (const j of pendingSocial) {
      // Keep the published card when its new art failed QA (an older cached art file may still be there).
      if (j.artFile && (!fs.existsSync(j.artFile) || lostArt.has(j.artFile))) {
        fail(name, `${label(j.entry, j.v)}: background art is missing`);
        failed++;
        continue;
      }
      await composeSocial(await getBrowser(), preset, j, abs(target, j.v));
      record(target, lockKey(j.entry, j.v), j.inputHash, [j.v.file]);
      log(name, `  ✓ ${label(j.entry, j.v)} → ${j.v.file}`);
      wrote++;
    }
  } finally {
    await browser?.close();
  }

  if (failed) return { status: 'failed', note: `${failed} image(s) failed` };
  if (!wrote && waiting.length) return { status: 'skipped', note: `waiting for ${waiting.length} file(s)` };
  return { status: wrote ? 'done' : 'skipped' };
}
