// Script: everything deterministic in .gen/social/ — the exact copies for Hashnode, Dev.to and Medium (only what
// the platform needs changes), a preview of every piece and the README index (guidelines/crosspost.md).
// Nothing is posted.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { COPIES, WRITTEN, copyBlock, copyPreview, countText, index, measure, settings, writtenPiece } from '../lib/crosspost-preview.mjs';
import { genPath, seriesOf, writeIfChanged } from '../lib/post.mjs';
import { log, warn } from '../lib/log.mjs';

export const name = 'crosspost';
export const describe = 'Previews, index and Hashnode/Dev.to/Medium copies → .gen/social/';

const ALERT_TITLES = { NOTE: 'Note', TIP: 'Tip', IMPORTANT: 'Important', WARNING: 'Warning', CAUTION: 'Caution' };
const CODE_SPAN = /(^[ \t>]*(`{3,}|~{3,})[\s\S]*?^[ \t>]*\2[`~]*[ \t]*$|(?<!`)(`+)(?!`)(?:(?!\3)[^\n])+\3(?!`))/gm;

/** Apply `fn` to the Markdown outside fenced code and code spans. */
function outsideCode(markdown, fn) {
  let out = '';
  let last = 0;
  for (const m of markdown.matchAll(CODE_SPAN)) {
    out += fn(markdown.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  return out + fn(markdown.slice(last));
}

const isRelative = (url) => !/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(url);

/** Absolute URL of a link or image; figures switch to the light variant, which suits light platforms. */
function absolute(url, post, notes) {
  let href = url;
  const figure = /^(.*_assets\/[^?#]+)\.desktop\.dark\.(png|jpe?g|webp)$/i.exec(href);
  if (figure) {
    const light = `${figure[1]}.desktop.light.${figure[2]}`;
    if (fs.existsSync(path.resolve(post.dir, decodeURI(light)))) href = light;
    else notes.add(`no light variant, kept the dark figure: ${url}`);
  }
  if (!isRelative(href)) return href;
  const page = /(^|\/)(index|README)\.md(?=$|#)/;
  if (page.test(href)) {
    const file = path.resolve(post.dir, decodeURI(href.replace(/#.*$/, '')));
    if (fs.existsSync(file) && /^status:\s*draft\s*$/m.test(fs.readFileSync(file, 'utf8'))) notes.add(`links a draft post: ${url}`);
    href = href.replace(page, '$1') || './';
  }
  return new URL(href, post.url).href;
}

export function absoluteLinks(markdown, post, notes = new Set()) {
  return outsideCode(markdown, (text) =>
    text
      .replace(/(\]\(\s*)(<[^>\n]+>|[^()\s]+(?:\([^()\s]*\)[^()\s]*)*)/g, (_m, open, url) => open + absolute(url.replace(/^<|>$/g, ''), post, notes))
      .replace(/^([ \t]{0,3}\[(?!\^)[^\]\n]+\]:[ \t]*)(\S+)/gm, (_m, open, url) => open + absolute(url, post, notes)),
  );
}

const DESCRIPTION_TITLE = /^\*\*Image description:?\*\*:?\s*/i;

/** The text of an "Image description" alert: a DEV collapsible block, elsewhere a quote that says what it is. */
function description(inner, style) {
  const body = [inner[0].replace(DESCRIPTION_TITLE, ''), ...inner.slice(1)];
  while (body.length && !body[0].trim()) body.shift();
  while (body.length && !body.at(-1).trim()) body.pop();
  if (style === 'devto') return ['{% details Image description %}', '', ...body, '', '{% enddetails %}'];
  const block = /^\s*([-*+]\s|\d+[.)]\s|\||```|~~~)/.test(body[0] ?? '');
  const lines = block ? ['*Image description:*', '', ...body] : [`*Image description:* ${body[0] ?? ''}`, ...body.slice(1)];
  return lines.map((l) => (l ? `> ${l}` : '>'));
}

/**
 * GFM alerts → plain blockquotes that open with a bold title (content.md#custom-alert-titles).
 * Figure "Image description" alerts take the platform's form (`style`: 'devto' or 'quote').
 */
export function alertsToQuotes(markdown, style = 'quote') {
  const lines = markdown.split('\n');
  const out = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(lines[i])?.[1];
    if (mark && (!fence || mark.startsWith(fence))) fence = fence ? null : mark;
    const alert = !fence && /^ {0,3}>\s?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i.exec(lines[i]);
    if (!alert) {
      out.push(lines[i]);
      continue;
    }
    const inner = [];
    while (i + 1 < lines.length && /^ {0,3}>/.test(lines[i + 1])) inner.push(lines[++i].replace(/^ {0,3}> ?/, ''));
    while (inner.length && !inner[0].trim()) inner.shift();
    if (DESCRIPTION_TITLE.test(inner[0] ?? '')) {
      out.push(...description(inner, style));
      continue;
    }
    let title = ALERT_TITLES[alert[1].toUpperCase()];
    const custom = /^\*\*([^*]+)\*\*\s*$/.exec(inner[0] ?? '');
    if (custom && !inner[1]?.trim() && inner.slice(1).some((l) => l.trim())) {
      title = custom[1];
      inner.shift();
      while (inner.length && !inner[0].trim()) inner.shift();
    }
    out.push(...[`**${title}**`, '', ...inner].map((l) => (l ? `> ${l}` : '>')));
  }
  return out.join('\n');
}

// Hashnode renders `$…$` as LaTeX.
const escapeDollars = (markdown) =>
  outsideCode(markdown, (text) => text.replace(/^.*(?<!\\)\$.*(?<!\\)\$.*$/gm, (line) => line.replace(/(?<!\\)\$/g, '\\$')));

const hasTable = (markdown) => {
  let found = false;
  outsideCode(markdown, (text) => {
    found ||= /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*\|/m.test(text);
    return text;
  });
  return found;
};

function coverImage(post) {
  const media = post.data.media ?? {};
  const found = [media.social?.landscape, media.social?.og, media.cover?.desktop?.light].find((p) => p && fs.existsSync(path.join(post.dir, p)));
  return found ? new URL(found, post.url).href : undefined;
}

const tagList = (tags, max, clean) => [...new Set(tags.map(clean).filter(Boolean))].slice(0, max);

const frontMatter = (data) => `---\n${YAML.stringify(Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== '')), { lineWidth: 0 })}---\n`;

/** The three files of a post as `{ hashnode, devto, medium }`, their fields and preview body, plus remarks. */
export function copies(post) {
  const notes = new Set();
  const d = post.data;
  const tags = d.tags ?? [];
  const cover = coverImage(post);
  if (!cover) notes.add('no social or cover image on disk: cover field left out');
  const source = post.body.replace(/\r\n/g, '\n').replace(/^\s*#\s+.+\n+/, '').trim();
  const body = absoluteLinks(alertsToQuotes(source), post, notes);
  const devtoBody = absoluteLinks(alertsToQuotes(source, 'devto'), post, notes);
  const origin = `Originally published at <${post.url}>`;
  if (hasTable(body)) notes.add("Medium's editor has no tables: medium.md needs its tables as images or lists (or use Medium's import tool and check them)");
  const series = seriesOf(post)?.group?.title;

  const devto = {
    title: d.title,
    published: false,
    description: d.description,
    tags: tagList(tags, 4, (t) => t.toLowerCase().replace(/[^a-z0-9]/g, '')).join(', '),
    canonical_url: post.url,
    cover_image: cover,
    series,
  };
  const hashnode = {
    title: d.title,
    slug: post.slug,
    subtitle: d.subtitle,
    tags: tagList(tags, 15, (t) => t.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')).join(', '),
    cover,
    canonical: post.url,
    saveAsDraft: true,
  };
  const medium = [`# ${d.title}`, ...(d.subtitle ? [`## ${d.subtitle}`] : [])].join('\n\n');
  return {
    files: {
      hashnode: `${frontMatter(hashnode)}\n${origin}\n\n${escapeDollars(body)}\n`,
      devto: `${frontMatter(devto)}\n${origin}\n\n${devtoBody}\n`,
      medium: `${medium}\n\n${origin}\n\n${body}\n`,
    },
    fields: { hashnode, devto, medium: { title: d.title, subtitle: d.subtitle, canonical: post.url } },
    preview: `${origin}\n\n${body}`,
    notes: [...notes],
  };
}

const logTemplate = (post) => `# Cross-post log: ${post.data.title}

Canonical: ${post.url}

| Date | Platform | File | URL | Note |
| :--- | :--- | :--- | :--- | :--- |
`;

const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);

/** `--counts`: measure the written pieces and report; writes nothing. */
function counts(post, cfg) {
  const problems = [];
  let seen = 0;
  for (const { id } of WRITTEN) {
    const text = read(genPath(post, 'social', `${id}.md`));
    if (text === null) continue;
    seen++;
    const copy = copyBlock(text);
    if (copy === null) {
      problems.push(`${id}: no sp:copy markers`);
      continue;
    }
    const m = measure(id, copy, post, cfg);
    log(name, `${post.id} ${id}: ${countText(m)}${m.tags.length ? ` · ${m.tags.length} hashtags` : ''}`);
    problems.push(...m.problems.map((p) => `${id}: ${p}`));
  }
  for (const p of problems) warn(name, `${post.id} ${p}`);
  if (!seen) return { status: 'skipped', note: 'no written pieces' };
  return problems.length ? { status: 'failed', note: problems.join('; ') } : { status: 'done' };
}

export async function run(post, opts = {}) {
  const cfg = settings();
  if (opts.counts) return counts(post, cfg);
  const draft = post.data.status !== 'published';
  if (draft && opts.all && !opts.allowDraft) return { status: 'skipped', note: 'draft: cross-post published posts only' };
  const exact = !draft || opts.allowDraft;
  if (!exact) warn(name, `${post.id}: draft, previews only; exact copies come after publishing (--allow-draft to test)`);
  if (draft) warn(name, `${post.id}: the canonical URL is not live. Do not post.`);

  const files = new Map();
  const entries = [];
  const logFile = genPath(post, 'social', 'log.md');

  for (const piece of WRITTEN) {
    const file = `${piece.id}.md`;
    const existing = read(genPath(post, 'social', file));
    const hand = existing !== null && copyBlock(existing) === null;
    const built = await writtenPiece(piece, post, cfg, hand ? null : existing);
    if (hand) warn(name, `${post.id}: ${file} has no sp:copy markers, left as is (move its text into a new scaffold)`);
    else files.set(file, built.content);
    for (const p of hand ? [] : built.measured.problems) warn(name, `${post.id} ${piece.id}: ${p}`);
    entries.push({ ...piece, file, status: hand ? 'fix' : built.status, count: hand ? 'unknown' : countText(built.measured), image: built.image });
  }

  if (exact) {
    const made = copies(post);
    for (const n of made.notes) warn(name, `${post.id}: ${n}`);
    for (const piece of COPIES) {
      const built = await copyPreview(piece, post, made.fields[piece.id], made.preview);
      files.set(`${piece.id}.md`, made.files[piece.id]);
      files.set(`${piece.id}.preview.md`, built.content);
      entries.push({ ...piece, file: `${piece.id}.preview.md`, paste: `${piece.id}.md`, status: built.status, count: built.chars.toLocaleString('en-US'), image: built.image });
    }
  }
  files.set('README.md', index(post, cfg, entries));

  if (opts.dryRun) {
    log(name, `would write .gen/social/{${[...files.keys()].join(',')}}`);
    return { status: 'skipped' };
  }
  const changed = [...files].filter(([file, content]) => writeIfChanged(genPath(post, 'social', file), content)).map(([file]) => file);
  if (!fs.existsSync(logFile)) {
    writeIfChanged(logFile, logTemplate(post));
    changed.push('log.md');
  }
  if (!changed.length) return { status: 'skipped' };
  log(name, `${post.id}: wrote .gen/social/{${changed.join(',')}}`);
  return { status: 'done' };
}
