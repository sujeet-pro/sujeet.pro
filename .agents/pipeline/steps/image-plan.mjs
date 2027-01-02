// Step 2 (AI): the image plan for a post or series → .gen/images/plan.json: concept, cover and thumbnail
// scenes, social card text, 2–4 simplified figures. The pipeline adds exact sizes and full prompts.
import fs from 'node:fs';
import path from 'node:path';
import GithubSlugger from 'github-slugger';
import { config } from '../config.mjs';
import { scanFigures } from '../lib/figures.mjs';
import { guidelinePath, systemPrompt } from '../lib/guidelines.mjs';
import { kindConfig, kindOf } from '../lib/kinds.mjs';
import { isFresh, lockEntry, record } from '../lib/lock.mjs';
import { chat } from '../lib/ollama.mjs';
import { sceneProblems } from '../lib/scene-check.mjs';
import { completeEntry, imagePreset, planFile, readPlan, seriesStyle, writePlan } from '../lib/plan.mjs';
import { findPosts, genPath, hashOf } from '../lib/post.mjs';
import { log, warn } from '../lib/log.mjs';
import { loadSource } from './prep.mjs';

export const name = 'image-plan';
export const describe = 'Plan every image (AI): cover, thumbnail, social, figures → .gen/images/plan.json';

const TEMPLATES = ['concept-2x2', 'flow-3step', 'compare'];
const str = { type: 'string' };
const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const arr = (items, extra = {}) => ({ type: 'array', items, ...extra });
const SCENE = obj({ scene: str, alt: str });

function schema(preset, slugs, isGroup) {
  const base = {
    concept: str,
    cover: SCENE,
    social: obj({ scene: str, alt: str, title: str, highlight: arr(str, { maxItems: 2 }), kicker: str }),
  };
  if (isGroup) return obj(base);
  const axis = obj({ label: str, low: str, high: str });
  const level = { type: 'string', enum: ['', 'low', 'high'] };
  const figure = obj(
    {
      name: str,
      renderer: { type: 'string', enum: ['mermaid', 'template', 'comfyui'] },
      template: { type: 'string', enum: TEMPLATES },
      afterHeading: slugs.length ? { type: 'string', enum: slugs } : str,
      alt: str,
      caption: str,
      description: str,
      mermaid: str,
      scene: str,
      data: obj({ items: arr(obj({ title: str, text: str, points: arr(str), x: level, y: level }), { maxItems: 5 }), xAxis: axis, yAxis: axis }),
    },
    // All required: a model skips optional fields, then a template has no data. Unused ones stay empty.
  );
  return obj({ ...base, thumbnail: SCENE, figures: arr(figure, { minItems: 2, maxItems: 4 }) });
}

const INSTRUCTIONS = `Fields to return:
- concept: one sentence: the post's core idea and the picture that shows it.
- cover.scene / thumbnail.scene: 3–5 sentences of plain prose describing an explanatory picture: recognisable objects arranged so that a reader who sees only the image can guess the topic. No lighting, colour or palette words. Nothing that needs people, faces, numbers or lettering. The thumbnail is a simpler, bolder version of the cover. alt: one sentence describing the picture.
- social.scene: an illustration of the concept for the link-preview card, same rules. social.title: at most 8 words. social.highlight: 1–2 words copied exactly from the title. social.kicker: a short label, or an empty string. social.alt: one sentence that includes the title.`;

const FIGURE_INSTRUCTIONS = `- figures: 2 to 4 simplified, high-level visuals a director understands in 10 seconds. 3–7 elements, plain words, one idea each, no implementation detail. Per figure:
  name (kebab-case), renderer, afterHeading (where it belongs), alt (what it shows, no "image of"), caption (the takeaway), description (2–6 sentences conveying everything the figure conveys).
  renderer "template" with template and data: "concept-2x2" (data.items: exactly 4, each title + short text + x and y saying whether the item is "low" or "high" on each axis; data.xAxis and data.yAxis with label, low, high), "flow-3step" (data.items: 3 steps, title + text), "compare" (data.items: 2 columns, each title + points of at most 8 words).
  renderer "mermaid" (only when arrows are real cause, order or hierarchy; never to list unrelated items) with mermaid: a flowchart of at most 7 nodes, starting "flowchart LR" or "flowchart TB", short quoted labels.
  renderer "comfyui" with scene, only when a picture explains better than boxes (no text).
  Titles are at most 5 words, texts at most 14 words. Fill template and data for "template", mermaid for "mermaid", scene for "comfyui"; leave the other fields empty.`;

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const words = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean);
const fence = (s) => String(s ?? '').replace(/^\s*```(?:mermaid)?\s*\n?/i, '').replace(/\n?```\s*$/, '').replace(/\\n/g, '\n').trim();

/** Figures the post already has: Mermaid sources, with the alt/caption used in the Markdown. */
function existingFigures(post) {
  const dir = genPath(post, 'diagrams');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.mmd') && !f.endsWith('.mobile.mmd'))
    .map((f) => {
      const id = f.slice(0, -4);
      const ref = new RegExp(`!\\[([^\\]]*)\\]\\(\\./_assets/${id}(?:\\.[a-z]+){1,3}(?:\\s+"([^"]*)")?\\)`).exec(post.body);
      const note = scanFigures(post.body).figures.find((f) => f.id === id)?.note;
      return {
        name: id,
        code: fs.readFileSync(path.join(dir, f), 'utf8').trim(),
        alt: ref?.[1] ?? null,
        caption: ref?.[2] ?? null,
        description: note?.text ?? null,
      };
    });
}

function socialText(reply, { title, series, bible, preset }) {
  let head = String(reply.title ?? '').trim().replace(/[.]+$/, '');
  if (!head || words(head).length > 8) head = words(title).length <= 8 ? title : words(head || title).slice(0, 8).join(' ');
  const highlight = (reply.highlight ?? []).filter((h) => h && head.toLowerCase().includes(h.toLowerCase())).slice(0, 2);
  // A kicker only exists for series parts (images.md).
  const pattern = series?.part ? (series.group.data.kicker ?? bible?.titleTreatment?.kicker) : null;
  const kicker = pattern ? pattern.replace('{n}', String(series.part).padStart(2, '0')) : null;
  const footer = bible?.titleTreatment?.footer ?? bible?.seriesLine ?? (series ? series.group.title : preset.social.footer);
  return { kicker, title: head, highlight, footer };
}

const coverEntry = (kind, id, renderer, style, part) => ({ id, kind, renderer, style, scene: part.scene, alt: part.alt });

function socialEntry(reply, ctx) {
  const text = socialText(reply.social, ctx);
  // The alt of a title card must carry the words on it.
  const alt = reply.social.alt?.toLowerCase().includes(text.title.toLowerCase()) ? reply.social.alt : `Title card: ${text.title}`;
  return {
    id: 'social',
    kind: 'social',
    renderer: 'template',
    style: ctx.style,
    scene: reply.social.scene,
    alt,
    text,
    art: { renderer: ctx.preset.social.art.renderer },
  };
}

function figureEntries(reply, ctx, existing) {
  const taken = new Set(['cover', 'thumbnail', 'social']);
  const proposed = [...(reply.figures ?? [])];
  const entries = [];
  const unique = (base) => {
    let id = base || 'figure';
    for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
    taken.add(id);
    return id;
  };
  for (const fig of existing) {
    const i = proposed.findIndex((p) => slugify(p.name) === fig.name);
    const hint = i >= 0 ? proposed.splice(i, 1)[0] : {};
    entries.push({
      id: unique(fig.name),
      kind: 'figure',
      renderer: 'mermaid',
      style: 'diagram',
      mermaid: fig.code,
      alt: fig.alt ?? hint.alt ?? fig.name.replace(/-/g, ' '),
      caption: fig.caption ?? hint.caption ?? null,
      description: fig.description ?? hint.description ?? null,
      placement: hint.afterHeading ? { afterHeading: hint.afterHeading } : null,
    });
  }
  for (const p of proposed) {
    if (entries.length >= 4) break;
    const e = {
      id: unique(slugify(p.name)),
      kind: 'figure',
      renderer: p.renderer,
      style: p.renderer === 'mermaid' ? 'diagram' : p.renderer === 'template' ? 'concept-card' : ctx.preset.figureStyle,
      alt: p.alt,
      caption: p.caption || null,
      description: p.description || null,
      placement: p.afterHeading ? { afterHeading: p.afterHeading } : null,
    };
    if (p.renderer === 'mermaid') {
      e.mermaid = fence(p.mermaid);
      if (!e.mermaid) continue;
    } else if (p.renderer === 'template') {
      e.template = TEMPLATES.includes(p.template) ? p.template : 'flow-3step';
      e.data = p.data ?? {};
      const need = { 'concept-2x2': 4, 'flow-3step': 3, compare: 2 }[e.template];
      if ((e.data.items?.length ?? 0) < need) {
        warn(name, `dropped figure "${e.id}": ${e.template} needs ${need} items`);
        continue;
      }
    } else {
      e.scene = p.scene;
      if (!e.scene) continue;
    }
    entries.push(e);
  }
  return entries;
}

/** Ask the model once to rewrite scenes that would render as faces or lettering (they cannot pass vision QA). */
async function reviseScenes(reply, system) {
  const scenes = [
    ...['cover', 'thumbnail', 'social'].map((key) => ({ key, part: reply[key] })),
    ...(reply.figures ?? []).filter((f) => f.renderer === 'comfyui').map((f) => ({ key: f.name, part: f })),
  ].filter((s) => s.part?.scene);
  const flagged = scenes.map((s) => ({ ...s, problems: sceneProblems(s.part.scene) })).filter((s) => s.problems.length);
  if (!flagged.length) return;
  log(name, `revising scene(s): ${flagged.map((s) => `${s.key}: ${s.problems.join(', ')}`).join('; ')}`);
  const answer = await chat({
    system,
    prompt: [
      'These scenes would fail image QA. Rewrite each with recognisable objects and simple shapes: no people, faces, hands, emoji, screens that show anything, signs, numbers, labels or anything that invites lettering. Keep the idea easy to guess.',
      ...flagged.map((s) => `${s.key} (problem: ${s.problems.join(', ')}):\n${s.part.scene}\nalt: ${s.part.alt}`),
    ].join('\n\n'),
    format: obj({ scenes: arr(obj({ key: { type: 'string', enum: flagged.map((s) => s.key) }, scene: str, alt: str })) }),
    temperature: 0.5,
  });
  for (const s of flagged) {
    const next = answer.scenes?.find((r) => r.key === s.key);
    if (next?.scene) Object.assign(s.part, { scene: next.scene, alt: next.alt || s.part.alt });
    const left = sceneProblems(s.part.scene);
    if (left.length) warn(name, `${s.key}: scene still mentions ${left.join(', ')}; edit it in plan.json if renders fail`);
  }
}

/** Carry a schemaVersion 1 prompts.json (cover/thumbnail scenes) into the new plan. */
function legacyEntries(target, preset) {
  const file = genPath(target, 'images', 'prompts.json');
  if (!fs.existsSync(file)) return null;
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  const style = preset.styles[old.style] ? old.style : 'editorial-studio';
  return {
    locked: !!old.locked,
    concept: old.concept,
    images: Object.entries(old.targets ?? {}).map(([id, t]) => coverEntry(id, id, 'comfyui', style, t)),
  };
}

function groupSource(group) {
  const posts = findPosts().filter((p) => p.dir.startsWith(`${group.dir}${path.sep}`));
  return {
    title: group.title,
    description: group.description,
    tags: [...new Set(posts.flatMap((p) => p.data.tags ?? []))],
    sections: posts.map((p) => ({ title: p.data.title, slug: '' })),
    sourceHash: hashOf('group', group.title, group.description, posts.map((p) => [p.slug, p.data.title])),
  };
}

function system() {
  if (fs.existsSync(guidelinePath('image-plan'))) return systemPrompt('image-plan');
  warn(name, '.agents/guidelines/image-plan.md not found; using image-prompts.md');
  return systemPrompt('image-prompts');
}

/** A hand-edited scene with its prompts removed is recomposed from the presets (no AI call), even in a locked plan. */
const needsPrompt = (e) =>
  !!e.scene && ((['comfyui', 'nano-banana'].includes(e.renderer) && !e.prompts?.light) || (!!e.art?.renderer && !e.art.prompt));

export async function run(target, opts = {}) {
  const preset = imagePreset();
  const isGroup = target.type === 'group';
  const source = isGroup ? groupSource(target) : await loadSource(target);
  const { series, style: bible, file: bibleFile } = seriesStyle(target);
  const existing = readPlan(target);
  const kind = kindOf(target.dir);
  const kindStyle = kindConfig(kind).imageStyle;
  if (existing?.locked && !opts.force && !existing.images.some(needsPrompt)) return { status: 'skipped', note: 'plan.json is locked' };

  const prompt = system();
  const inputHash = hashOf('image-plan.v1', source.sourceHash, prompt, preset.styles, preset.constraints, preset.targets, preset.social, bible, config.ollama.textModel, kindStyle);
  const outRel = '.gen/images/plan.json';
  const save = (plan, extra = {}) => {
    const authored = !plan.model;
    plan.images = plan.images.map((e) => {
      const restyled = opts.style && e.scene;
      const style = restyled ? opts.style : e.style || (e.scene ? kindStyle : e.style);
      return completeEntry(style ? { ...e, style } : e, { preset, bible, story: opts.story, authored: authored && !restyled });
    });
    writePlan(target, plan);
    record(target, name, inputHash, [outRel], extra);
  };

  // A plan that already matches the post (or was written by an agent: no `model`) is completed, never re-written by AI.
  const keep = existing && !opts.force && (!existing.model || !existing.sourceHash || existing.sourceHash === source.sourceHash);
  if (keep) {
    const restyle = opts.style || (opts.story && !existing.images.some((e) => e.variants?.some((v) => v.layout === 'story')));
    const incomplete = existing.images.some((e) => !e.variants?.length || needsPrompt(e));
    if (!restyle && !incomplete && lockEntry(target, name)?.inputHash === inputHash) return { status: 'skipped' };
    if (existing.sourceHash && existing.sourceHash !== source.sourceHash) warn(name, `${target.id}: content changed since plan.json was written; review it, or --force to redo`);
    if (opts.dryRun) return { status: 'skipped', note: 'would recompute sizes and prompts from the existing plan' };
    existing.sourceHash ||= source.sourceHash;
    save(existing);
    log(name, `${target.id}: completed sizes and prompts from the existing plan (no AI call)`);
    return { status: 'done' };
  }
  if (!opts.force && existing && isFresh(target, name, inputHash)) return { status: 'skipped' };
  if (opts.dryRun) {
    log(name, `would write ${outRel} with ${config.ollama.textModel}`);
    return { status: 'skipped' };
  }
  if (existing) warn(name, `${target.id}: content changed since the plan was written; regenerating (set "locked": true to keep hand edits)`);

  const legacy = existing ? null : legacyEntries(target, preset);
  const figures = isGroup ? [] : existingFigures(target);
  const slugger = new GithubSlugger();
  const slugs = isGroup ? [] : source.sections.map((s) => s.slug || slugger.slug(s.title));
  const ask = [
    `Content kind: ${kind}`,
    `${isGroup ? 'Series' : 'Post'} title: ${source.title}`,
    source.subtitle && `Subtitle: ${source.subtitle}`,
    `Description: ${source.description}`,
    source.tldr && `TL;DR: ${source.tldr}`,
    source.keyTakeaways?.length && `Key takeaways:\n${source.keyTakeaways.map((k) => `- ${k}`).join('\n')}`,
    source.tags.length && `Tags: ${source.tags.join(', ')}`,
    `${isGroup ? 'Posts in the series' : 'Section headings (slug: title)'}: ${source.sections.map((s) => (isGroup ? s.title : `${s.slug}: ${s.title}`)).join(' | ')}`,
    !isGroup && `Sections:\n${source.sections.map((s) => `## ${s.title}\n${s.text.slice(0, 900)}`).join('\n\n')}`,
    figures.length && `Existing figures (include each under the same name with alt, caption and description of exactly what it shows):\n${figures.map((f) => `### ${f.name}\n${f.code}`).join('\n')}`,
    bible && `Series style bible (follow it):\n${JSON.stringify(bible)}`,
    series?.part && `This post is part ${series.part} of ${series.total} in the series "${series.group.title}".`,
    `Image style (added to every scene by the pipeline): ${preset.styles[opts.style ?? kindStyle]?.description}`,
    isGroup ? INSTRUCTIONS : `${INSTRUCTIONS}\n${FIGURE_INSTRUCTIONS}`,
  ]
    .filter(Boolean)
    .join('\n');

  log(name, `${target.id}: planning images with ${config.ollama.textModel}…`);
  const reply = await chat({ system: prompt, prompt: ask, format: schema(preset, slugs, isGroup), temperature: 0.7, numCtx: 24576 });
  await reviseScenes(reply, prompt);
  const style = opts.style ?? kindStyle;
  const ctx = { title: source.title, series, bible, preset, style };
  const images = isGroup
    ? [coverEntry('series-cover', 'series-cover', 'comfyui', style, reply.cover), socialEntry(reply, ctx)]
    : [
        legacy?.images.find((e) => e.id === 'cover') ?? coverEntry('cover', 'cover', 'comfyui', style, reply.cover),
        legacy?.images.find((e) => e.id === 'thumbnail') ?? coverEntry('thumbnail', 'thumbnail', 'comfyui', style, reply.thumbnail),
        socialEntry(reply, ctx),
        ...figureEntries(reply, ctx, figures),
      ];
  const plan = {
    schemaVersion: 2,
    locked: legacy?.locked ?? false,
    sourceHash: source.sourceHash,
    model: config.ollama.textModel,
    concept: legacy?.concept ?? reply.concept,
    ...(bibleFile ? { seriesStyle: bibleFile } : {}),
    images,
  };
  save(plan, { model: config.ollama.textModel });
  if (legacy) log(name, `${target.id}: migrated cover/thumbnail from prompts.json (you can delete that file)`);
  log(name, `${target.id}: concept — ${plan.concept}`);
  for (const e of plan.images) log(name, `  ${e.id} (${e.renderer}${e.template ? `:${e.template}` : ''}) ${e.placement?.afterHeading ? `after #${e.placement.afterHeading}` : ''}`);
  return { status: 'done' };
}

export { planFile };
