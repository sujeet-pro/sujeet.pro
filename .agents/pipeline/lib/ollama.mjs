// Direct Ollama HTTP API (no other apps in between).
import fs from 'node:fs';
import { config } from '../config.mjs';

async function post(pathname, body, timeoutSec = config.ollama.timeoutSec) {
  const res = await fetch(`${config.ollama.url}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutSec * 1000),
  });
  if (!res.ok) throw new Error(`Ollama ${pathname} → HTTP ${res.status}: ${(await res.text()).slice(0, 400)}`);
  return res.json();
}

export async function ollamaUp() {
  try {
    const res = await fetch(`${config.ollama.url}/api/tags`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function hasModel(name) {
  const res = await fetch(`${config.ollama.url}/api/tags`, { signal: AbortSignal.timeout(5000) });
  const { models = [] } = await res.json();
  return models.some((m) => m.name === name || m.model === name);
}

const stripThink = (s) => s.replace(/<think>[\s\S]*?<\/think>/g, '').trim();

/**
 * Chat completion. `format` may be 'json' or a JSON schema; the reply is parsed when set.
 * `images` are file paths (vision models).
 */
export async function chat({ model = config.ollama.textModel, system, prompt, format, images, temperature = 0.6, numCtx = 16384 }) {
  const messages = [];
  if (system) messages.push({ role: 'system', content: system });
  const user = { role: 'user', content: prompt };
  if (images?.length) user.images = images.map((p) => fs.readFileSync(p).toString('base64'));
  messages.push(user);
  const reply = await post('/api/chat', {
    model,
    messages,
    stream: false,
    think: false,
    ...(format ? { format } : {}),
    options: { temperature, num_ctx: numCtx },
  });
  const text = stripThink(reply.message?.content ?? '');
  if (!format) return text;
  const json = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(json);
  } catch {
    throw new Error(`model ${model} returned invalid JSON: ${text.slice(0, 300)}`);
  }
}

/** Unload a model now (keep_alive 0) so the image model has memory. */
export async function unload(model) {
  try {
    await post('/api/generate', { model, keep_alive: 0 }, 60);
  } catch {
    /* not loaded */
  }
}

export async function unloadAll() {
  try {
    const res = await fetch(`${config.ollama.url}/api/ps`, { signal: AbortSignal.timeout(5000) });
    const { models = [] } = await res.json();
    for (const m of models) await unload(m.name);
  } catch {
    /* ollama down */
  }
}
