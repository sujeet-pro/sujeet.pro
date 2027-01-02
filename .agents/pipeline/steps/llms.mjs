// Step 2 (AI) + assembly: _assets/llms.md = header (script) + agent notes (AI, .gen/llms-notes.json) + full text (script).
import fs from 'node:fs';
import { config } from '../config.mjs';
import { systemPrompt } from '../lib/guidelines.mjs';
import { isFresh, record } from '../lib/lock.mjs';
import { markdownForAgents } from '../lib/markdown.mjs';
import { chat } from '../lib/ollama.mjs';
import { assetPath, genPath, hashOf, writeIfChanged } from '../lib/post.mjs';
import { log } from '../lib/log.mjs';
import { loadSource, sourceInputHash } from './prep.mjs';

export const name = 'llms';
export const describe = 'Write agent notes (AI) and assemble _assets/llms.md';

const SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    keyFacts: { type: 'array', items: { type: 'string' } },
    questions: {
      type: 'array',
      items: { type: 'object', properties: { q: { type: 'string' }, a: { type: 'string' } }, required: ['q', 'a'] },
    },
    caveats: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'keyFacts', 'questions', 'caveats'],
};

const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d).slice(0, 10) : undefined);

export async function run(post, opts = {}) {
  const source = await loadSource(post);
  const handNotesFile = genPath(post, 'llms-notes.md');
  const handNotes = fs.existsSync(handNotesFile) ? fs.readFileSync(handNotesFile, 'utf8') : '';
  const system = systemPrompt('llms-file');
  const notesFile = genPath(post, 'llms-notes.json');

  // 2a. AI notes (skipped when inputs unchanged, or when an agent already wrote the file and --force is not set).
  const notesHash = hashOf('llms-notes.v1', source.sourceHash, handNotes, system, config.ollama.textModel);
  if (opts.force || !isFresh(post, 'llms:notes', notesHash) || !fs.existsSync(notesFile)) {
    if (opts.dryRun) {
      log(name, `would write .gen/llms-notes.json with ${config.ollama.textModel}`);
    } else {
      log(name, `${post.id}: writing agent notes with ${config.ollama.textModel}…`);
      const prompt = [
        `Title: ${source.title}`,
        `Description: ${source.description}`,
        source.tldr ? `TL;DR: ${source.tldr}` : '',
        handNotes ? `Author's notes for agents:\n${handNotes}` : '',
        `Post text:\n${source.intro}\n\n${source.sections.map((s) => `## ${s.title}\n${s.text}`).join('\n\n')}`,
      ]
        .filter(Boolean)
        .join('\n\n');
      const notes = await chat({ system, prompt, format: SCHEMA, temperature: 0.2 });
      writeIfChanged(notesFile, `${JSON.stringify(notes, null, 2)}\n`);
      record(post, 'llms:notes', notesHash, ['.gen/llms-notes.json'], { model: config.ollama.textModel });
    }
  }
  if (opts.dryRun || !fs.existsSync(notesFile)) return { status: 'skipped' };

  // 2b. Assemble (script).
  const notes = JSON.parse(fs.readFileSync(notesFile, 'utf8'));
  const d = post.data;
  const lines = [
    `# ${d.title}`,
    '',
    `> ${d.description}`,
    '',
    `- Canonical: ${post.url}`,
    `- Author: ${config.site.author}`,
    d.date ? `- Published: ${iso(d.date)}` : null,
    d.updated ? `- Updated: ${iso(d.updated)}` : null,
    d.tags?.length ? `- Tags: ${d.tags.join(', ')}` : null,
    '',
    '## Summary',
    '',
    notes.summary,
    '',
    '## Key facts',
    '',
    ...notes.keyFacts.map((f) => `- ${f}`),
    '',
    '## Questions this post answers',
    '',
    ...notes.questions.flatMap((q) => [`**${q.q}**`, '', q.a, '']),
    ...(notes.caveats.length ? ['## Caveats', '', ...notes.caveats.map((c) => `- ${c}`), ''] : []),
    '## Full text',
    '',
    markdownForAgents(post.body, post.url),
    '',
  ]
    .filter((l) => l !== null)
    .filter((l, i, arr) => !(l === '' && arr[i - 1] === ''));
  const out = assetPath(post, 'llms.md');
  const inputHash = hashOf('llms.v2', sourceInputHash(post), fs.readFileSync(notesFile, 'utf8'));
  if (!opts.force && isFresh(post, name, inputHash)) return { status: 'skipped' };
  writeIfChanged(out, lines.join('\n'));
  record(post, name, inputHash, ['./_assets/llms.md']);
  log(name, `${post.id}: wrote _assets/llms.md`);
  return { status: 'done' };
}
