#!/usr/bin/env node
// Validates the Antigravity agent setup (AGENTS.md, ai-guidelines/, and .agents/skills/).
//
//   node scripts/validate-agents.mjs [--root <dir>]
//
// Checks
//   1. Frontmatter of every Antigravity skill wrapper (.agents/skills/<name>/SKILL.md):
//      - `name` + `description` present and non-empty
//      - `name` equals the folder name and matches /^[a-z0-9][a-z0-9_-]*$/
//      - links to ai-guidelines/workflows/<name>.md
//   2. Every relative Markdown link in AGENTS.md, ai-guidelines/**, and .agents/skills/** resolves;
//      every inline-code `ai-guidelines/...` path exists.
//   3. ai-guidelines/README.md links every workflows/*.md and roles/*.md (no orphans),
//      and every workflow has a matching .agents/skills/<name>/SKILL.md wrapper.
//   4. No banned filler words in the shared instructions (outside inline code / fenced blocks).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const ROOT = path.resolve(argVal('--root') ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));

const errors = [];
const oks = [];
const err = (file, msg) => errors.push(`${path.relative(ROOT, file) || file}: ${msg}`);
const rel = (p) => path.relative(ROOT, p);
const exists = (p) => fs.existsSync(p);
const read = (p) => fs.readFileSync(p, 'utf8');

const NAME_RE = /^[a-z0-9][a-z0-9_-]*$/;
const ALLOWED_SKILL_FIELDS = new Set(['name', 'description']);
const BANNED = [/\bin conclusion\b/i, /\bit'?s worth noting\b/i, /\brobust(ly)?\b/i, /\bseamless(ly)?\b/i, /\bleverag(e|es|ed|ing)\b/i, /\bdelv(e|es|ed|ing)\b/i];

function parseFrontmatter(file) {
  const text = read(file);
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { error: 'missing YAML frontmatter (--- ... ---) at the top of the file' };
  const data = {};
  for (const [i, raw] of m[1].split(/\r?\n/).entries()) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const kv = /^([A-Za-z_][\w-]*):(?:\s+(.*))?$/.exec(raw);
    if (!kv) return { error: `frontmatter line ${i + 2} is not \`key: value\`: ${JSON.stringify(raw)}` };
    const [, key, value = ''] = kv;
    if (key in data) return { error: `duplicate frontmatter key '${key}'` };
    const v = value.trim();
    if (!/^["']/.test(v) && /:\s/.test(v)) return { error: `frontmatter '${key}' contains ': ' unquoted (invalid YAML); quote the value` };
    data[key] = unquote(v);
  }
  return { data, body: text.slice(m[0].length) };
}

function unquote(v) {
  v = v.trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) return v.slice(1, -1).replace(/\\"/g, '"');
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

const stripFences = (md) => md.replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, '');
const stripCode = (md) => stripFences(md).replace(/`[^`\n]*`/g, '');
function mdLinks(md) {
  const out = [];
  const re = /(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)|!\[[^\]]*\]\(([^)\s]+)\)/g;
  for (const m of stripFences(md).replace(/`[^`\n]*`/g, '').matchAll(re)) out.push(m[1] ?? m[2]);
  return out;
}
const isExternal = (href) => /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#') || href.startsWith('//');

function checkLinks(file) {
  const md = read(file);
  const dir = path.dirname(file);
  const targets = [];
  for (const href of mdLinks(md)) {
    if (isExternal(href)) continue;
    const clean = decodeURIComponent(href.split('#')[0]);
    if (!clean) continue;
    const target = path.resolve(dir, clean);
    if (!target.startsWith(ROOT + path.sep) && target !== ROOT) { err(file, `link escapes the repo: ${href}`); continue; }
    if (!exists(target)) err(file, `broken link: ${href} → ${rel(target)}`);
    targets.push(target);
  }
  for (const m of stripFences(md).matchAll(/`(ai-guidelines\/[^`\s<>*{}]+)`/g)) {
    if (!exists(path.join(ROOT, m[1]))) err(file, `referenced path does not exist: ${m[1]}`);
  }
  return targets;
}

function checkBanned(file) {
  const lines = stripCode(read(file)).split('\n');
  lines.forEach((line, i) => {
    for (const re of BANNED) if (re.test(line)) err(file, `line ${i + 1}: banned filler ${re} (ai-guidelines/voice-and-quality.md)`);
  });
}

const walk = (dir) => (exists(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
  const p = path.join(dir, d.name);
  return d.isDirectory() ? walk(p) : d.name.endsWith('.md') ? [p] : [];
}) : []);

// --- 1. Antigravity skill wrappers (.agents/skills/<name>/SKILL.md) ---
const G = path.join(ROOT, 'ai-guidelines');
const skillsBase = path.join(ROOT, '.agents', 'skills');
const skills = new Map();

if (!exists(skillsBase)) {
  err(skillsBase, 'missing directory');
} else {
  for (const d of fs.readdirSync(skillsBase, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const file = path.join(skillsBase, d.name, 'SKILL.md');
    const expected = d.name;
    if (!exists(file)) { err(path.join(skillsBase, d.name), 'skill folder without SKILL.md'); continue; }
    const fm = parseFrontmatter(file);
    if (fm.error) { err(file, fm.error); continue; }
    const { data } = fm;
    for (const k of Object.keys(data)) if (!ALLOWED_SKILL_FIELDS.has(k)) err(file, `unknown frontmatter field '${k}'`);
    for (const k of ['name', 'description']) if (typeof data[k] !== 'string' || !data[k].trim()) err(file, `required frontmatter '${k}' missing or empty`);
    if (data.name && data.name !== expected) err(file, `name '${data.name}' must equal folder name '${expected}'`);
    if (data.name && !NAME_RE.test(data.name)) err(file, `name '${data.name}' must match ${NAME_RE}`);
    if (data.description && data.description.length > 1024) err(file, 'description longer than 1024 chars');

    const links = checkLinks(file);
    const target = links.find((t) => path.dirname(t) === path.join(G, 'workflows'));
    if (!target) err(file, 'must link to ai-guidelines/workflows/<name>.md');
    else if (path.basename(target, '.md') !== expected) err(file, `links ${rel(target)} but its name is '${expected}' (expected ai-guidelines/workflows/${expected}.md)`);
    skills.set(expected, { file, target });
    checkBanned(file);
  }
}
oks.push(`skills: antigravity ${skills.size} (${[...skills.keys()].sort().join(', ')})`);

// --- 2. Shared docs: links, banned words ---
const README = path.join(G, 'README.md');
if (!exists(README)) err(README, 'missing (single source of truth index)');
const shared = [path.join(ROOT, 'AGENTS.md'), ...walk(G)].filter((f) => {
  if (exists(f)) return true;
  err(f, 'missing');
  return false;
});
let readmeTargets = [];
for (const f of shared) {
  const t = checkLinks(f);
  if (f === README) readmeTargets = t;
  checkBanned(f);
}

// --- 3. README covers every workflow/role, and every workflow has an Antigravity skill wrapper ---
for (const sub of ['workflows', 'roles']) {
  const dir = path.join(G, sub);
  const files = exists(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.md')) : [];
  if (files.length === 0) err(dir, 'no files');
  for (const n of files) {
    const p = path.join(dir, n);
    const name = n.replace(/\.md$/, '');
    if (!readmeTargets.includes(p)) err(README, `does not link ${rel(p)}`);
    if (sub === 'workflows' && !skills.has(name)) err(p, `has no .agents/skills/${name}/SKILL.md wrapper`);
  }
}
oks.push(`shared docs checked: ${shared.length} (links, ai-guidelines paths, banned filler)`);

for (const o of oks) console.log(`ok    ${o}`);
if (errors.length) {
  for (const e of errors) console.error(`FAIL  ${e}`);
  console.error(`\nvalidate-agents: ${errors.length} error(s)`);
  process.exit(1);
}
console.log('validate-agents: all checks passed');
