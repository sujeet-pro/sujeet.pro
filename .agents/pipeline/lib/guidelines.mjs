// Guidelines in .agents/guidelines/ are the single source for AI rules: agents read the whole file, and the
// pipeline uses the block between <!-- system-prompt:start --> and <!-- system-prompt:end --> as the system prompt,
// plus the <!-- kind:<name>:start --> block when asked for a content kind.
import fs from 'node:fs';
import path from 'node:path';
import { GUIDELINES_DIR, PIPELINE_DIR } from '../config.mjs';

export function guidelinePath(name) {
  return path.join(GUIDELINES_DIR, `${name}.md`);
}

export function systemPrompt(name, kind) {
  const file = guidelinePath(name);
  const raw = fs.readFileSync(file, 'utf8');
  const m = /<!-- system-prompt:start -->([\s\S]*?)<!-- system-prompt:end -->/.exec(raw);
  if (!m) throw new Error(`${file}: missing <!-- system-prompt:start --> … <!-- system-prompt:end --> block`);
  if (!kind) return m[1].trim();
  const extra = new RegExp(`<!-- kind:${kind}:start -->([\\s\\S]*?)<!-- kind:${kind}:end -->`).exec(raw);
  if (!extra) throw new Error(`${file}: missing <!-- kind:${kind}:start --> … <!-- kind:${kind}:end --> block`);
  return `${m[1].trim()}\n\n${extra[1].trim()}`;
}

/** Pipeline-only prompts (e.g. vision QA) live in .agents/pipeline/prompts/. */
export function pipelinePrompt(name) {
  return fs.readFileSync(path.join(PIPELINE_DIR, 'prompts', `${name}.md`), 'utf8').trim();
}
