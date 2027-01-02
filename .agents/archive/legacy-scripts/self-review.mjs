#!/usr/bin/env node
// Local-model first-pass article review (role: ai-guidelines/roles/article-self-review.md).
//
//   node scripts/self-review.mjs <slug>
//
// Collects the article prose (article.json title/summary + every pages[].entry MDX file, line-numbered,
// imports and blank lines dropped), sends it with the role file and voice rules to Ollama /api/chat,
// streams the answer to stdout and writes it to src/{blogs,ideas}/<slug>/logs/self-review-NNN.md.
//
// Env: LOCAL_REVIEW_MODEL (default qwen4-deep), OLLAMA_HOST / OLLAMA_BASE_URL (default http://127.0.0.1:11434),
//      LOCAL_REVIEW_NUM_CTX (default 32768), LOCAL_REVIEW_THINK=1 (enable model thinking; slower).
// Dependency-free plain Node. Never run in CI.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveArticleDir } from '../src/lib/articles/frontmatter.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODEL = process.env.LOCAL_REVIEW_MODEL || 'qwen4-deep';
const HOST = (process.env.OLLAMA_HOST || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '').replace(/^(?!https?:\/\/)/, 'http://');
const NUM_CTX = Number(process.env.LOCAL_REVIEW_NUM_CTX || 32768);
const OUTPUT_RESERVE = 6000;
/** Conservative chars-per-token estimate for English prose + MDX. */
const CHARS_PER_TOKEN = 3;

function fail(msg) {
  console.error(`self-review: ${msg}`);
  process.exit(1);
}

function readText(p) {
  return fs.readFileSync(p, 'utf8');
}

function collectProse(slug) {
  const found = resolveArticleDir(REPO_ROOT, slug);
  if (!found) fail(`unknown slug "${slug}" (no article.json under src/blogs)`);
  const { collection, dir } = found;
  const manifestPath = path.join(dir, 'article.json');
  const manifest = JSON.parse(readText(manifestPath));
  const entries = (manifest.pages?.length ? manifest.pages.map((p) => p.entry) : ['pages/index.mdx']);
  const parts = [
    `# article.json`,
    `title: ${manifest.title}`,
    `subtitle: ${manifest.subtitle ?? ''}`,
    `summary: ${manifest.summary ?? ''}`,
    `phase: ${manifest.phase}`,
  ];
  for (const entry of entries) {
    const abs = path.join(dir, entry);
    if (!fs.existsSync(abs)) fail(`${slug}: page entry ${entry} is missing`);
    const rel = path.join('src', collection, slug, entry);
    parts.push('', `# ${rel} (lines are prefixed "N:" with the original line number)`);
    let inFence = false;
    readText(abs).split('\n').forEach((line, i) => {
      if (/^\s*```/.test(line)) inFence = !inFence;
      if (!inFence && (/^\s*(import|export)\s/.test(line) || !line.trim())) return;
      parts.push(`${i + 1}: ${line}`);
    });
  }
  return { dir, manifest, text: parts.join('\n') };
}

async function preflight() {
  let res;
  try {
    res = await fetch(`${HOST}/api/tags`, { signal: AbortSignal.timeout(5000) });
  } catch (e) {
    fail(`Ollama is unreachable at ${HOST} (${e.cause?.code ?? e.message}). Start Ollama or set OLLAMA_HOST / OLLAMA_BASE_URL.`);
  }
  if (!res.ok) fail(`Ollama at ${HOST} answered HTTP ${res.status} on /api/tags`);
  const { models = [] } = await res.json();
  const names = models.map((m) => m.name);
  const wanted = MODEL.includes(':') ? MODEL : `${MODEL}:latest`;
  if (!names.includes(wanted) && !names.includes(MODEL)) {
    fail(`model "${MODEL}" is not installed on ${HOST}. Installed: ${names.join(', ') || '(none)'}. Set LOCAL_REVIEW_MODEL.`);
  }
}

function nextLogPath(dir) {
  const logs = path.join(dir, 'logs');
  fs.mkdirSync(logs, { recursive: true });
  const nums = fs.readdirSync(logs).map((f) => /^self-review-(\d+)\.md$/.exec(f)?.[1]).filter(Boolean).map(Number);
  const n = (nums.length ? Math.max(...nums) : 0) + 1;
  return path.join(logs, `self-review-${String(n).padStart(3, '0')}.md`);
}

async function main() {
  const slug = process.argv.slice(2).find((a) => !a.startsWith('-'));
  if (!slug) fail('usage: npm run review:local -- <slug>');

  const role = readText(path.join(REPO_ROOT, 'ai-guidelines/roles/article-self-review.md'));
  const voice = readText(path.join(REPO_ROOT, 'ai-guidelines/voice-and-quality.md'));
  const { dir, manifest, text } = collectProse(slug);

  const system = [
    'You are the article-self-review reviewer. Follow the role instructions exactly and answer in the role output format.',
    'Only judge the text provided. Never invent sources, numbers or line numbers; cite the "N:" line prefixes you were given.',
    '', '=== ROLE ===', role, '', '=== VOICE AND QUALITY RULES ===', voice,
  ].join('\n');
  const user = `Review this article (slug: ${slug}).\n\n${text}`;

  const estTokens = Math.ceil((system.length + user.length) / CHARS_PER_TOKEN);
  const budget = NUM_CTX - OUTPUT_RESERVE;
  if (estTokens > budget) {
    fail(`${slug}: prompt is about ${estTokens} tokens, over the budget of ${budget} (num_ctx ${NUM_CTX} minus ${OUTPUT_RESERVE} reserved for the answer). Raise LOCAL_REVIEW_NUM_CTX (model limit permitting) or review a smaller article.`);
  }

  await preflight();
  console.error(`self-review: ${slug} (${manifest.phase}) with ${MODEL} @ ${HOST}, ~${estTokens} prompt tokens, num_ctx ${NUM_CTX}`);

  const started = Date.now();
  const res = await fetch(`${HOST}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      stream: true,
      think: process.env.LOCAL_REVIEW_THINK === '1',
      options: { num_ctx: NUM_CTX, temperature: 0.2 },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
  }).catch((e) => fail(`request to ${HOST}/api/chat failed (${e.cause?.code ?? e.message})`));
  if (!res.ok) fail(`Ollama /api/chat answered HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);

  const decoder = new TextDecoder();
  let buf = '';
  let answer = '';
  let stats = null;
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.error) fail(`Ollama error: ${msg.error}`);
      const piece = msg.message?.content ?? '';
      if (piece) {
        process.stdout.write(piece);
        answer += piece;
      }
      if (msg.done) stats = msg;
    }
  }
  process.stdout.write('\n');
  if (!answer.trim()) fail('the model returned an empty answer');
  if (stats?.prompt_eval_count && stats.prompt_eval_count >= NUM_CTX - 64) {
    console.error(`self-review: WARNING prompt filled the whole context (${stats.prompt_eval_count}/${NUM_CTX}); the review may be truncated.`);
  }

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const out = nextLogPath(dir);
  const header = [
    `# Self-review — ${slug}`,
    '',
    `| Field | Value |`,
    `| :--- | :--- |`,
    `| Model | \`${MODEL}\` |`,
    `| Date | ${new Date().toISOString().slice(0, 10)} |`,
    `| Article version | ${manifest.version} (phase \`${manifest.phase}\`) |`,
    `| Duration | ${seconds} s |`,
    `| Tokens | prompt ${stats?.prompt_eval_count ?? '?'}, answer ${stats?.eval_count ?? '?'} |`,
    '',
    'First-pass local review; not a fact-check. Run `article-reviewer` next.',
    '',
  ].join('\n');
  fs.writeFileSync(out, `${header}\n${answer.trim()}\n`);
  console.error(`self-review: wrote ${path.relative(REPO_ROOT, out)} in ${seconds} s`);
}

main().catch((e) => fail(e.message));
