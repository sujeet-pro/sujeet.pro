// `status`: per post and series, what is planned, rendered, voiced and linked in frontmatter.
import fs from 'node:fs';
import path from 'node:path';
import { candidateImageIds, listCandidates } from './candidates.mjs';
import { genPath } from './post.mjs';
import { imagePreset, isContentFit, readPlan, variantsOf } from './plan.mjs';
import { sourceInputHash } from '../steps/prep.mjs';
import { computeMedia } from '../steps/link.mjs';
import { parseScript } from './script.mjs';
import { bold, dim, green, red, yellow } from './log.mjs';

const mark = { ok: green('ok'), linked: green('linked'), ready: yellow('ready→link'), stale: yellow('stale'), locked: green('locked'), missing: red('missing'), none: dim('—') };

const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};

function planState(target) {
  try {
    const plan = readPlan(target);
    if (!plan) return { state: 'missing', plan };
    if (plan.locked) return { state: 'locked', plan };
    return { state: target.type !== 'group' && plan.sourceHash && plan.sourceHash !== sourceInputHash(target) ? 'stale' : 'ok', plan };
  } catch {
    return { state: 'stale', plan: null };
  }
}

function imageCounts(target, plan) {
  if (!plan) return mark.none;
  const preset = imagePreset();
  const cells = plan.images.map((e) => {
    const variants = variantsOf(e, preset);
    const have = variants.filter((v) => fs.existsSync(path.join(target.dir, v.file))).length;
    const colour = have === variants.length ? green : have ? yellow : red;
    return `${e.id} ${colour(`${have}/${variants.length}`)}${isContentFit(e) ? '' : e.renderer === 'nano-banana' && have < variants.length ? dim(' (nano)') : ''}`;
  });
  return cells.join('  ');
}

function candidateState(target) {
  return candidateImageIds(target)
    .map((id) => {
      const list = listCandidates(target, id).filter((c) => c.images.length);
      if (!list.length) return null;
      const pending = list.some((c) => c.status === 'pending');
      return `${id} ${list.map((c) => (c.status === 'picked' ? green(`${c.id}*`) : c.id)).join(' ')}${pending ? yellow(' (pick or prune)') : dim(' (prune)')}`;
    })
    .filter(Boolean)
    .join('  ');
}

function voiceState(target) {
  const file = genPath(target, 'audio', 'script.md');
  const script = fs.existsSync(file) ? (parseScript(fs.readFileSync(file, 'utf8')).meta.sourceHash === sourceInputHash(target) ? 'ok' : 'stale') : 'missing';
  const qa = readJson(genPath(target, 'audio', 'qa.json'));
  const parts = [`script ${mark[script]}`];
  parts.push(`pronunciations ${fs.existsSync(genPath(target, 'audio', 'pronunciations.json')) ? mark.ok : mark.none}`);
  parts.push(`elevenlabs ${fs.existsSync(genPath(target, 'audio', 'elevenlabs', 'README.md')) ? mark.ok : mark.none}`);
  if (qa?.transcript) {
    parts.push(
      qa.transcript.skipped
        ? `transcript-qa ${yellow('skipped')}`
        : `transcript-qa ${qa.transcript.failed ? yellow(`${qa.transcript.failed} failed`) : green(`WER ${qa.transcript.meanWer}`)}`,
    );
  }
  if (qa?.loudness) parts.push((qa.loudness.withinTarget ? green : yellow)(`${qa.loudness.integratedLufs} LUFS`));
  return parts.join('  ');
}

export function status(targets) {
  for (const target of targets) {
    const isGroup = target.type === 'group';
    const media = target.data.media ?? {};
    const available = computeMedia(target);
    const state = (key) => (media[key] ? (key === 'cover' && !media.cover.desktop ? mark.stale : mark.linked) : available[key] ? mark.ready : mark.missing);
    const { state: plan, plan: doc } = planState(target);
    console.log(`${bold(target.id)}  ${dim(isGroup ? (target.data.series ? 'series' : 'group') : (target.data.status ?? 'draft'))}`);
    console.log(`  plan    ${mark[plan]}`);
    console.log(`  images  ${imageCounts(target, doc)}`);
    const options = candidateState(target);
    if (options) console.log(`  options ${options}`);
    if (!isGroup) {
      const mmd = fs.existsSync(genPath(target, 'diagrams')) ? fs.readdirSync(genPath(target, 'diagrams')).filter((f) => f.endsWith('.mmd')).length : 0;
      console.log(`  voice   ${voiceState(target)}${mmd ? dim(`  (${mmd} mermaid source${mmd > 1 ? 's' : ''})`) : ''}`);
    }
    const keys = isGroup ? ['cover', 'social'] : ['cover', 'thumbnail', 'social', 'audio', 'pdf', 'llms'];
    console.log(`  media   ${keys.map((k) => `${k} ${state(k)}`).join('  ')}`);
  }
}
