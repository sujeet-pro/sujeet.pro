// Preview files in <post>/.gen/social/: one per piece plus the README index. The agent writes only what sits
// between the `sp:copy` markers; everything around it is regenerated (guidelines/crosspost.md#preview-files).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { AGENTS_DIR } from '../config.mjs';
import { LIMITS, bannedIn, hashtags, xWeighted } from './crosspost-count.mjs';
import { genPath } from './post.mjs';

export const SETTINGS_FILE = path.join(AGENTS_DIR, 'crosspost.json');

const PLACEMENTS = {
  'linkedin-article': ['end'],
  'linkedin-post': ['comment', 'post', 'article'],
  'x-post': ['post', 'reply'],
  instagram: ['bio'],
  hashnode: ['canonical'],
  devto: ['canonical'],
  medium: ['canonical'],
};

export function settings(file = SETTINGS_FILE) {
  const all = JSON.parse(fs.readFileSync(file, 'utf8')).platforms ?? {};
  for (const [id, allowed] of Object.entries(PLACEMENTS)) {
    if (!allowed.includes(all[id]?.linkPlacement)) throw new Error(`${path.basename(file)}: ${id}.linkPlacement must be ${allowed.join(' | ')}`);
  }
  return all;
}

/** In posting order. `images`: social image keys, first is the default. */
export const WRITTEN = [
  { id: 'linkedin-article', label: 'LinkedIn article', images: ['landscape'], role: 'Cover image' },
  { id: 'linkedin-post', label: 'LinkedIn post', images: ['portrait', 'square'], role: 'Image to upload' },
  { id: 'x-post', label: 'X post', images: ['landscape', 'og'], role: 'Image to upload' },
  { id: 'instagram', label: 'Instagram', images: ['portrait'], role: 'Image to upload' },
];
export const COPIES = [
  { id: 'hashnode', label: 'Hashnode', how: 'Paste the body into the editor (not the front matter), then set title, subtitle, tags, cover and the original URL under "Are you republishing?".' },
  { id: 'devto', label: 'Dev.to', how: 'Paste the whole file into the Markdown editor, preview, then set `published: true`.' },
  { id: 'medium', label: 'Medium', how: 'Preferred: Stories → Import a story → the post URL (sets the canonical link). Fallback: paste the rendered text, then Advanced settings → "This story was originally published elsewhere".' },
];

const COPY_OPEN = '<!-- sp:copy — the agent writes between these markers; `crosspost` rebuilds everything else -->';
const COPY_CLOSE = '<!-- /sp:copy -->';
const COPY_RE = /^<!-- sp:copy.*-->\n([\s\S]*?)^<!-- \/sp:copy -->$/m;

export function copyBlock(text) {
  return COPY_RE.exec(text.replace(/\r\n/g, '\n'))?.[1].trim() ?? null;
}

const block = (text) => {
  const fence = text.includes('```') ? '````' : '```';
  return `${fence}text\n${text}\n${fence}`;
};

const blocks = (text) => [...text.matchAll(/^(`{3,})text\n([\s\S]*?)\n\1$/gm)].map((m) => m[2]);

function placeholder(id, post) {
  const write = (what) => block(`WRITE: ${what}`);
  if (id === 'linkedin-article') {
    return `Headline:\n\n${block(post.data.title)}\n\nWRITE: replace this line with the article in Markdown (no code fence). Copy it from the rendered view into LinkedIn. Figures: ![alt](../../_assets/<name>.desktop.light.png)`;
  }
  if (id === 'x-post') return `### Single post\n\n${write('one post, at most 280 weighted characters')}\n\n### Thread (optional, instead of the single post)\n\n${write('first post of the thread, or delete this heading and block')}`;
  return write(id === 'instagram' ? 'the caption' : 'the post');
}

/** `[{ name, count, limit }]` and what to fix, for the text between the markers. */
export function measure(id, copy, post, cfg) {
  const counts = [];
  const problems = [];
  if (!copy || /^WRITE:/m.test(copy)) return { todo: true, counts, problems, tags: [] };
  const limit = LIMITS[id];
  const add = (name, count, max) => {
    counts.push({ name, count, limit: max });
    if (count > max) problems.push(`${name}: ${count} is over ${max}`);
  };
  const placement = cfg[id].linkPlacement;
  const hasUrl = (text) => text.includes(post.url.replace(/^https:\/\//, ''));
  const noExternal = (text) => {
    if (/https?:\/\//.test(text)) problems.push(`linkPlacement is "${placement}": remove the link from the text`);
  };
  let text;

  if (id === 'linkedin-article') {
    const body = copy.replace(/^Headline:\s*\n+(`{3,})text\n[\s\S]*?\n\1$/m, '').trim();
    const plain = body
      .replace(/^!\[[^\n]*$/gm, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^[#>]+\s*/gm, '')
      .replace(/\*\*|`/g, '')
      .trim();
    add('characters', plain.length, limit.chars);
    if (/^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*\|/m.test(body)) problems.push('has a table: the LinkedIn editor has none, use a list');
    if (!hasUrl(body)) problems.push('missing the canonical link ("Originally published at …")');
    for (const [, target] of body.matchAll(/!\[[^\]]*\]\(\s*([^\s)]+)/g)) {
      if (!/^https?:/.test(target) && !fs.existsSync(path.resolve(genPath(post, 'social'), target))) problems.push(`missing image ${target}`);
    }
    text = body;
  } else if (id === 'x-post') {
    const [head, thread = ''] = copy.split(/^#{2,4} .*thread.*$/im);
    const single = blocks(head)[0];
    const posts = blocks(thread);
    if (!single) problems.push('no ```text block under "Single post"');
    else add('single post', xWeighted(single), limit.chars);
    posts.forEach((p, i) => add(`thread ${i + 1}/${posts.length}`, xWeighted(p), limit.chars));
    if (posts.length > limit.thread) problems.push(`thread has ${posts.length} posts (max ${limit.thread})`);
    for (const [name, value] of [['single post', single], ['thread', posts.join('\n')]]) {
      if (!value) continue;
      if (placement === 'post' && !hasUrl(value)) problems.push(`${name}: linkPlacement is "post", add the canonical link`);
      if (placement === 'reply') noExternal(value);
    }
    text = [single, ...posts].join('\n');
  } else {
    text = blocks(copy)[0];
    if (!text) return { todo: false, counts, problems: ['no ```text block to paste'], tags: [] };
    add('characters', text.length, limit.chars);
    if (placement === 'post') {
      if (!hasUrl(text)) problems.push('linkPlacement is "post": add the canonical link');
    } else noExternal(text);
  }

  const tags = id === 'linkedin-article' ? [] : hashtags(text);
  if (limit.hashtags !== undefined && tags.length > limit.hashtags) problems.push(`${tags.length} hashtags (max ${limit.hashtags})`);
  for (const b of bannedIn(text)) problems.push(`banned phrase or pattern: "${b}"`);
  return { todo: false, counts, problems: [...new Set(problems)], tags };
}

/** File names with a URL in `log.md` → the date posted. */
export function postedFiles(post) {
  const file = genPath(post, 'social', 'log.md');
  const posted = new Map();
  if (!fs.existsSync(file)) return posted;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const [, date, , name, url] = line.split('|').map((c) => c.trim().replace(/`/g, ''));
    if (url && /^https?:\/\/|^<|^\[/.test(url) && name) posted.set(name.replace(/\.md$/, ''), date);
  }
  return posted;
}

const toAsset = (p) => `../../${p.replace(/^\.\//, '')}`;

async function imageInfo(post, rel) {
  if (!rel || !fs.existsSync(path.join(post.dir, rel))) return null;
  const { width, height } = await sharp(path.join(post.dir, rel)).metadata();
  return { src: toAsset(rel), file: rel.replace(/^\.\//, ''), width, height };
}

const show = (img, alt) => `![${alt.replace(/[[\]]/g, '')}](${img.src})\n\n\`${img.file}\` · ${img.width}×${img.height}`;

/** The figures' portrait-friendly light files that fit Instagram's 3:4 to 1.91:1 range. */
async function carousel(post) {
  const slides = [];
  const skipped = [];
  for (const [, alt, base, ext] of post.body.matchAll(/!\[([^\]]*)\]\(\s*\.\/(_assets\/[^\s)]+)\.desktop\.dark\.(png|jpe?g|webp)/g)) {
    const img = await imageInfo(post, `${base}.mobile.light.${ext}`);
    if (!img) continue;
    const ratio = img.width / img.height;
    if (ratio >= 0.75 && ratio <= 1.91) slides.push({ ...img, alt });
    else skipped.push(img.file);
  }
  return { slides, skipped };
}

const postUrl = (post, cfg, id) => (cfg[id].linkText ?? '{url}').replaceAll('{url}', post.url).replaceAll('{title}', post.data.title);

function linkSection(id, post, cfg) {
  const text = block(postUrl(post, cfg, id));
  const placement = cfg[id].linkPlacement;
  if (id === 'linkedin-article') return `## Link\n\nLast line of the article (already counted in the body):\n\n${text}`;
  if (id === 'linkedin-post') {
    if (placement === 'comment') return `## First comment\n\nPost it yourself right after publishing. No link in the post body.\n\n${text}`;
    if (placement === 'post') return `## Link\n\nAt the end of the post body, after the useful part. Remove the preview card so the image stays.\n\n${text}`;
    return '## Link\n\nPublish the LinkedIn article first, then share it with this text (the article\'s Share button, or paste its LinkedIn URL). The article carries the canonical link; add no other link.';
  }
  if (id === 'x-post') {
    return placement === 'post'
      ? `## Link\n\nIn the post body (counts 23). In a thread, in the first or last post. Nothing to add in a reply.`
      : `## Reply\n\nReply to your own post right after publishing. No link in the post body.\n\n${text}`;
  }
  return `## Link\n\nCaption links are not clickable for most accounts. Set this as the bio link before posting, and add it to a story with the link sticker (\`_assets/social/story.jpg\`, if made):\n\n${text}`;
}

const HOW = {
  'linkedin-article': 'Write article → upload the cover → paste the headline → copy the body from the rendered view → upload each figure where it appears → Publish.',
  'linkedin-post': 'Start a post → upload the image → paste the alt text → paste the text → Post.',
  'x-post': 'New post → paste → attach the image and its alt text (ALT button) → Post.',
  instagram: 'New post → upload the image or carousel → paste the caption → Advanced settings → alt text → Share.',
};

const number = (n) => n.toLocaleString('en-US');

function countText(m) {
  if (m.todo) return 'not written';
  const thread = m.counts.filter((c) => c.name.startsWith('thread '));
  const parts = m.counts.filter((c) => !thread.includes(c)).map((c) => `${number(c.count)} / ${number(c.limit)}`);
  if (thread.length) parts.push(`thread of ${thread.length}, longest ${Math.max(...thread.map((c) => c.count))} / ${thread[0].limit}`);
  return parts.join(' · ');
}

function statusOf(id, post, posted, m) {
  if (posted.has(id)) return `posted ${posted.get(id)}`;
  if (m?.todo) return 'to write';
  if (m?.problems.length) return 'fix';
  return post.data.status === 'published' ? 'ready' : 'draft';
}

const banner = (post, status) => {
  const draft = post.data.status === 'published' ? '' : '\n\n> [!WARNING]\n> The post is a draft. Do not post until it is published.';
  return `**status: ${status}**${draft}`;
};

/** One written piece: `{ content, measured, status, image }`. Keeps the copy of an existing file. */
export async function writtenPiece(piece, post, cfg, existing) {
  const { id } = piece;
  const kept = existing === null ? null : copyBlock(existing);
  const copy = kept ?? placeholder(id, post);
  const measured = measure(id, copy, post, cfg);
  const status = statusOf(id, post, postedFiles(post), measured);
  const media = post.data.media ?? {};
  const alt = media.social?.alt ?? '';
  const [main, ...others] = await Promise.all(piece.images.map((k) => imageInfo(post, media.social?.[k])));

  const head = [`# ${piece.label}: ${post.data.title}`, banner(post, status), `${countText(measured)} · [all pieces](README.md)`];
  head.push(`## ${piece.role}`);
  if (main) {
    head.push(show(main, alt), 'Alt text to paste:', block(alt));
    const alternatives = others.filter(Boolean).map((o) => `[\`${o.file}\`](${o.src})`);
    if (alternatives.length) head.push(`Alternative: ${alternatives.join(', ')}.`);
  } else head.push(`Missing: \`media.social.${piece.images[0]}\`. Run the \`post-images\` skill.`);
  if (id === 'linkedin-article') {
    const figures = [...post.body.matchAll(/!\[([^\]]*)\]\(\s*\.\/(_assets\/[^\s)]+)\.desktop\.dark\.(png|jpe?g|webp)/g)]
      .map(([, text, base, ext]) => ({ text, file: `${base}.desktop.light.${ext}` }))
      .filter((f) => fs.existsSync(path.join(post.dir, f.file)));
    if (figures.length) head.push('## Figures to upload', 'Each goes where the article shows it, with this alt text.');
    for (const f of figures) head.push(`[\`${f.file}\`](${toAsset(f.file)})`, block(f.text));
  }
  if (id === 'instagram') {
    const { slides, skipped } = await carousel(post);
    if (slides.length) {
      head.push('## Carousel (optional)', 'Upload in this order, after the image above. Instagram crops every slide to the first one\'s shape: check each.');
      slides.forEach((s, i) => head.push(`### Slide ${i + 2}`, show(s, s.alt), block(s.alt)));
    }
    if (skipped.length) head.push(`Left out, outside 3:4 to 1.91:1: ${skipped.map((s) => `\`${s}\``).join(', ')}.`);
  }

  const after = [linkSection(id, post, cfg), '## Checks'];
  const rows = measured.counts.map((c) => `| ${c.name} | ${number(c.count)} | ${number(c.limit)} |`);
  if (LIMITS[id].hashtags !== undefined) rows.push(`| hashtags${measured.tags.length ? ` (${measured.tags.join(' ')})` : ''} | ${measured.tags.length} | ${LIMITS[id].hashtags} |`);
  after.push(rows.length ? ['| Measure | Now | Limit |', '| :--- | ---: | ---: |', ...rows].join('\n') : 'Nothing to measure yet.');
  if (measured.problems.length) after.push(measured.problems.map((p) => `- **Fix:** ${p}`).join('\n'));
  after.push(`**How to post:** ${HOW[id]} Then add the URL to [log.md](log.md).`);

  const content = [head.join('\n\n'), '## Paste this', `${COPY_OPEN}\n\n${copy}\n\n${COPY_CLOSE}`, after.join('\n\n')].join('\n\n');
  return { content: `${content}\n`, measured, status, image: main };
}

/** `<platform>.preview.md`: the exact copy rendered with local images; the copy itself stays paste-ready. */
export async function copyPreview(piece, post, fields, body) {
  const status = statusOf(piece.id, post, postedFiles(post));
  const media = post.data.media ?? {};
  const cover = await imageInfo(post, media.social?.landscape);
  const rows = Object.entries(fields).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `| \`${k}\` | ${String(v).replace(/\|/g, '\\|')} |`);
  const out = [
    `# ${piece.label} preview: ${post.data.title}`,
    banner(post, status),
    `**Paste or import:** [${piece.id}.md](${piece.id}.md) · ${number(body.length)} characters of Markdown · [all pieces](README.md)`,
    `**How to post:** ${piece.how} Then add the URL to [log.md](log.md).`,
    ['| Field | Value |', '| :--- | :--- |', ...rows].join('\n'),
    '## Cover',
    cover ? `${show(cover, media.social?.alt ?? '')}\n\nAlt text:\n\n${block(media.social?.alt ?? '')}` : 'Missing: `media.social.landscape`.',
    '---',
    body.replaceAll(`${post.url}_assets/`, '../../_assets/'),
  ];
  return { content: `${out.join('\n\n')}\n`, status, chars: body.length, image: cover };
}

/** README.md: dashboard and posting checklist. */
export function index(post, cfg, entries) {
  const posted = postedFiles(post);
  const rows = entries.map((e, i) => {
    const thumb = e.image ? `![${e.label}](${e.image.src})` : 'none';
    const open = e.paste ? `[${e.label}](${e.file}) · [paste file](${e.paste})` : `[${e.label}](${e.file})`;
    return `| ${i + 1} | ${open} | ${thumb} | ${e.status} | ${e.count} | ${cfg[e.id].linkPlacement} |`;
  });
  const done = (id) => (posted.has(id) ? 'x' : ' ');
  const steps = [
    `- [${post.data.status === 'published' ? 'x' : ' '}] The post is published and ${post.url} loads`,
    ...entries.map((e) => `- [${done(e.id)}] ${e.label}${e.paste ? ' (a few days after the site, so the original is indexed first)' : ''}`),
    '- [ ] Every URL is recorded in [log.md](log.md)',
  ];
  const missing = post.data.status === 'published' ? [] : ['Exact copies for Hashnode, Dev.to and Medium are written after publishing.'];
  return `# Cross-posts: ${post.data.title}

**status: ${post.data.status === 'published' ? 'published' : 'draft'}** · canonical <${post.url}>

| Order | Piece | Image | Status | Characters | Link |
| ---: | :--- | :--- | :--- | :--- | :--- |
${rows.join('\n')}

## Checklist

${steps.join('\n')}
${missing.length && !entries.some((e) => e.paste) ? `\n${missing[0]}\n` : ''}
Status and ticks come from [log.md](log.md). Rebuild with \`node .agents/pipeline/cli.mjs crosspost ${post.id}\`.
`;
}

export { countText };
