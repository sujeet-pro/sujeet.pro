// Step 2 (AI): the "Sujeet's Notes" panel, written from the post and its linked notes, placed after the intro.
// A panel whose text differs from what this step last wrote was edited by hand and is kept (--force overrides).
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.mjs';
import { systemPrompt } from '../lib/guidelines.mjs';
import { lockEntry, record } from '../lib/lock.mjs';
import { chat } from '../lib/ollama.mjs';
import { findPanel, normalizeUrl, noteLinks, placePanel, renderPanel, withoutPanel } from '../lib/panel.mjs';
import { hashOf, reload, sha256 } from '../lib/post.mjs';
import { log, warn } from '../lib/log.mjs';

export const name = 'notes-panel';
export const describe = "Write or refresh the Sujeet's Notes panel from frontmatter notes (AI)";

const SCHEMA = { type: 'object', properties: { sentences: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4 } }, required: ['sentences'] };
const BANNED = /\b(in conclusion|it'?s worth noting|robust|seamless(ly)?|leverag(e|es|ed|ing)|delve[sd]?)\b/i;
const MAX_NOTE_CHARS = 40_000;
const ATTEMPTS = 4;

/** A note from the local clone (`<path>.md`, `<path>/index.md` or `<path>/README.md`), else from the web. */
export async function loadNote(url) {
  const clean = normalizeUrl(url);
  if (clean.startsWith(`${config.notes.url}/`)) {
    const rel = path.normalize(decodeURI(clean.slice(config.notes.url.length + 1)));
    if (!rel.startsWith('..')) {
      for (const candidate of [`${rel}.md`, path.join(rel, 'index.md'), path.join(rel, 'README.md')]) {
        const file = path.join(config.notes.dir, candidate);
        if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
      }
    }
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch((err) => {
    throw new Error(`note not in ${config.notes.dir} and not reachable: ${url} (${err.message})`);
  });
  if (!res.ok) throw new Error(`note not in ${config.notes.dir} and ${url} → HTTP ${res.status}`);
  const html = await res.text();
  const main = /<(article|main)\b[\s\S]*?<\/\1>/i.exec(html)?.[0] ?? html;
  return main.replace(/<(script|style|nav|header|footer)\b[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').trim();
}

const LONG = 'split long sentences: keep each under 40 words';

/** What is wrong with a proposed panel, in words the model can act on. */
export function panelProblems(sentences, urls) {
  const text = sentences.join(' ');
  const problems = [];
  if (sentences.length < 2 || sentences.length > 4) problems.push('write 2 to 4 sentences');
  if (sentences.some((s) => !/[.!?]["')*]*$/.test(s))) problems.push('end every sentence with a full stop');
  if (sentences.some((s) => s.replace(/\]\([^)]*\)/g, ']').split(/\s+/).length > 60)) problems.push(LONG);
  const links = noteLinks(text).map(normalizeUrl);
  for (const url of urls.map(normalizeUrl)) {
    const count = links.filter((l) => l === url).length;
    if (count !== 1) problems.push(`link ${url} exactly once (found ${count})`);
  }
  const other = links.filter((l) => !urls.map(normalizeUrl).includes(l));
  if (other.length) problems.push(`remove links that are not in the list: ${other.join(', ')}`);
  if (/\[(here|click here|read more|this note|the note)\]\(/i.test(text)) problems.push("the link text must name the note's topic");
  const banned = BANNED.exec(text);
  if (banned) problems.push(`do not use "${banned[0]}"`);
  if (/\n|^#|<\w/.test(text)) problems.push('plain sentences only: no headings, lists or HTML');
  return problems;
}

async function write(post, notes, contents, system) {
  const urls = notes.map((n) => n.url);
  const prompt = [
    `Post title: ${post.data.title}`,
    `Post:\n${withoutPanel(post.body).trim()}`,
    ...notes.map((n, i) => `Linked note ${i + 1} of ${notes.length}\nTitle: ${n.title}\nURL: ${n.url}\nContent:\n${contents[i].slice(0, Math.floor(MAX_NOTE_CHARS / notes.length))}`),
  ].join('\n\n');
  let problems = [];
  let previous = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const retry = problems.length ? `\n\nYour previous answer was rejected:\n${previous.join('\n')}\nFix: ${problems.join('; ')}.` : '';
    const reply = await chat({ system, prompt: prompt + retry, format: SCHEMA, temperature: 0.3, numCtx: 32768 });
    // Small models pad the array with stray tokens ("notes_used_count_1"); a sentence has words.
    const sentences = (reply.sentences ?? []).map((s) => String(s).trim()).filter((s) => /\s/.test(s));
    problems = panelProblems(sentences, urls);
    previous = sentences;
    // Long sentences are a style matter: ask again, but do not fail the step over them.
    if (!problems.length || (attempt === ATTEMPTS && problems.every((p) => p === LONG))) return renderPanel(sentences.join(' '));
  }
  throw new Error(`the model did not produce a valid panel: ${problems.join('; ')}`);
}

export async function run(post, opts = {}) {
  const notes = post.data.notes ?? [];
  if (!notes.length) return { status: 'skipped', note: 'no notes in frontmatter' };
  // On its own, --dry-run writes the proposal to the terminal; inside `run` it stays AI-free.
  const preview = opts.dryRun && opts.cmd === name;
  const current = findPanel(post.body);
  const lock = lockEntry(post, name);
  const handWritten = !!current && sha256(current.text) !== lock?.panelHash;
  if (handWritten && !opts.force && !preview) {
    warn(name, `${post.id}: the panel was written or edited by hand; kept (--force replaces it)`);
    return { status: 'skipped', note: 'hand-written panel' };
  }

  const system = systemPrompt('writing');
  const contents = await Promise.all(notes.map((n) => loadNote(n.url)));
  const inputHash = hashOf('notes-panel.v1', withoutPanel(post.body).trim(), post.data.title, notes, contents, system, config.ollama.textModel);
  if (!opts.force && !preview && current && lock?.inputHash === inputHash) return { status: 'skipped' };
  if (opts.dryRun && !preview) {
    log(name, `would write the panel with ${config.ollama.textModel}`);
    return { status: 'skipped' };
  }

  log(name, `${post.id}: writing the panel with ${config.ollama.textModel}…`);
  const block = await write(post, notes, contents, system);
  if (preview) {
    console.log(`\n${block}\n`);
    log(name, `dry run: nothing written${handWritten ? '; the hand-written panel would be kept without --force' : ''}`);
    return { status: 'skipped' };
  }
  // Re-read: the model call takes a while and the file may have changed.
  const fresh = reload(post);
  if (findPanel(fresh.body)?.text !== current?.text) throw new Error('the panel changed while it was being written; run again');
  const head = fresh.raw.slice(0, fresh.raw.length - fresh.body.length);
  fs.writeFileSync(fresh.file, head + placePanel(fresh.body, block));
  record(post, name, inputHash, [], { panelHash: sha256(block), model: config.ollama.textModel });
  log(name, `${post.id}: ${current ? 'replaced' : 'inserted'} the panel`);
  return { status: 'done' };
}
