// Post discovery, frontmatter round-trip (comments and key order preserved), paths and hashing.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { MAX_DEPTH, REPO_ROOT, SECTIONS } from '../config.mjs';

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
export const fileHash = (p) => (fs.existsSync(p) ? sha256(fs.readFileSync(p)) : null);
export const hashOf = (...parts) => sha256(JSON.stringify(parts));

/** Every post folder (has index.md) up to MAX_DEPTH levels below a section. */
export function findPosts() {
  const out = [];
  const visit = (dir, depth) => {
    if (depth > MAX_DEPTH) return;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name.startsWith('.') || d.name.startsWith('_') || d.name === 'node_modules') continue;
      const abs = path.join(dir, d.name);
      if (fs.existsSync(path.join(abs, 'index.md'))) out.push(loadPost(abs));
      else visit(abs, depth + 1);
    }
  };
  for (const s of SECTIONS) {
    const abs = path.join(REPO_ROOT, s);
    if (fs.existsSync(abs)) visit(abs, 1);
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** Accepts a folder path, a repo-relative id (`engineering/x`) or a unique folder name (`x`). */
export function resolvePost(arg) {
  if (!arg) throw new Error('missing <post> argument (folder path, id like engineering/<slug>, or slug)');
  const candidates = [path.resolve(arg), path.join(REPO_ROOT, arg)];
  for (const c of candidates) {
    const dir = c.endsWith('index.md') ? path.dirname(c) : c;
    if (fs.existsSync(path.join(dir, 'index.md'))) return loadPost(dir);
  }
  const matches = findPosts().filter((p) => p.slug === arg);
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) throw new Error(`"${arg}" matches several posts: ${matches.map((m) => m.id).join(', ')}`);
  throw new Error(`no post found for "${arg}"`);
}

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function loadPost(dir) {
  const file = path.join(dir, 'index.md');
  const raw = fs.readFileSync(file, 'utf8');
  const m = FM_RE.exec(raw);
  if (!m) throw new Error(`${file}: missing YAML frontmatter`);
  const doc = YAML.parseDocument(m[1]);
  if (doc.errors.length) throw new Error(`${file}: invalid frontmatter: ${doc.errors[0].message}`);
  const id = path.relative(REPO_ROOT, dir).split(path.sep).join('/');
  return {
    id,
    slug: path.basename(dir),
    dir,
    file,
    url: `${'https://sujeet.pro'}/${id}/`,
    raw,
    body: raw.slice(m[0].length),
    doc,
    data: doc.toJS() ?? {},
  };
}

export const genPath = (post, ...parts) => path.join(post.dir, '.gen', ...parts);
export const assetPath = (post, ...parts) => path.join(post.dir, '_assets', ...parts);
export const rel = (post, abs) => `./${path.relative(post.dir, abs).split(path.sep).join('/')}`;
export const repoRel = (abs) => path.relative(REPO_ROOT, abs).split(path.sep).join('/');

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

export function writeIfChanged(file, content) {
  ensureDir(path.dirname(file));
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === content) return false;
  fs.writeFileSync(file, content);
  return true;
}

// ---------------------------------------------------------------- groups (series) and frontmatter splicing

const isWorkDir = (n) => n.startsWith('.') || n.startsWith('_') || n === 'node_modules';

/** A group folder: README.md (frontmatter optional) and no index.md. */
export function loadGroup(dir) {
  const file = path.join(dir, 'README.md');
  const raw = fs.readFileSync(file, 'utf8');
  const m = FM_RE.exec(raw);
  const data = m ? (YAML.parse(m[1]) ?? {}) : {};
  const body = m ? raw.slice(m[0].length) : raw;
  const id = path.relative(REPO_ROOT, dir).split(path.sep).join('/');
  const title = data.title ?? /^#\s+(.+)$/m.exec(body)?.[1]?.trim() ?? path.basename(dir);
  const description = data.description ?? body.split(/\r?\n\s*\r?\n/).map((b) => b.trim()).find((b) => b && !/^[#>|!\-*`<]/.test(b))?.replace(/\s+/g, ' ') ?? '';
  return { type: 'group', id, slug: path.basename(dir), dir, file, url: `https://sujeet.pro/${id}/`, raw, body, data, title, description };
}

/** Group folders that are a series or already have image work. */
export function findGroups() {
  const out = [];
  const visit = (dir, depth) => {
    if (depth >= MAX_DEPTH) return;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!d.isDirectory() || isWorkDir(d.name)) continue;
      const abs = path.join(dir, d.name);
      if (fs.existsSync(path.join(abs, 'index.md'))) continue;
      if (fs.existsSync(path.join(abs, 'README.md'))) {
        const g = loadGroup(abs);
        if (g.data.series === true || fs.existsSync(path.join(abs, '_assets')) || fs.existsSync(path.join(abs, '.gen'))) out.push(g);
      }
      visit(abs, depth + 1);
    }
  };
  for (const s of SECTIONS) {
    const abs = path.join(REPO_ROOT, s);
    if (fs.existsSync(abs)) visit(abs, 1);
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** A post or a group folder. */
export function resolveTarget(arg) {
  for (const c of [path.resolve(arg ?? ''), path.join(REPO_ROOT, arg ?? '')]) {
    const dir = /(index|README)\.md$/.test(c) ? path.dirname(c) : c;
    if (arg && fs.existsSync(path.join(dir, 'README.md')) && !fs.existsSync(path.join(dir, 'index.md')) && dir !== REPO_ROOT) return loadGroup(dir);
  }
  try {
    return resolvePost(arg);
  } catch (err) {
    const groups = findGroups().filter((g) => g.slug === arg);
    if (groups.length === 1) return groups[0];
    throw err;
  }
}

export const reload = (target) => (target.type === 'group' ? loadGroup(target.dir) : loadPost(target.dir));

/** The nearest ancestor group with `series: true`, plus this post's position in it. */
export function seriesOf(post) {
  if (post.type === 'group') return post.data.series === true ? { group: post } : null;
  let dir = path.dirname(post.dir);
  while (dir.startsWith(REPO_ROOT) && dir !== REPO_ROOT) {
    if (fs.existsSync(path.join(dir, 'README.md'))) {
      const group = loadGroup(dir);
      if (group.data.series === true) {
        const posts = findPosts().filter((p) => p.dir.startsWith(`${dir}${path.sep}`));
        const order = group.data.order ?? [];
        const rank = (p) => (order.includes(p.slug) ? order.indexOf(p.slug) : order.length);
        posts.sort((a, b) => rank(a) - rank(b) || String(a.data.date ?? '9999').localeCompare(String(b.data.date ?? '9999')) || String(a.data.title).localeCompare(String(b.data.title)));
        const part = posts.findIndex((p) => p.dir === post.dir) + 1;
        return { group, part, total: posts.length };
      }
    }
    dir = path.dirname(dir);
  }
  return null;
}

/**
 * Replace (or append, or remove when `value` is undefined) one top-level frontmatter key as text,
 * so every other frontmatter line and the body stay byte-for-byte. Creates the block when missing.
 */
export function setFrontmatterKey(file, key, value) {
  const raw = fs.readFileSync(file, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const block = value === undefined ? [] : YAML.stringify({ [key]: value }, { lineWidth: 0 }).replace(/\n+$/, '').split('\n');
  const m = /^(---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/.exec(raw);
  let next;
  if (!m) {
    if (!block.length) return false;
    next = ['---', ...block, '---', '', ''].join(eol) + raw;
  } else {
    const lines = m[2].split(/\r?\n/);
    const start = lines.findIndex((l) => l === `${key}:` || l.startsWith(`${key}: `));
    if (start < 0) lines.push(...block);
    else {
      let end = start + 1;
      while (end < lines.length && (/^\s/.test(lines[end]) || lines[end] === '' || /^- /.test(lines[end]))) end++;
      while (end > start + 1 && lines[end - 1].trim() === '') end--;
      lines.splice(start, end - start, ...block);
    }
    next = m[1] + lines.join(eol) + m[3] + raw.slice(m[0].length);
    YAML.parse(lines.join('\n')); // never write frontmatter that does not parse
  }
  if (next === raw) return false;
  fs.writeFileSync(file, next);
  return true;
}
