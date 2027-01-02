// .gen/audio/pronunciations.json: { "Karpenter": "Carpenter", "kubectl": "cube control" }.
// Local TTS substitutes before synthesis; voice-export writes the same pairs as PLS alias entries.
import fs from 'node:fs';
import { genPath } from './post.mjs';

export const pronunciationsFile = (post) => genPath(post, 'audio', 'pronunciations.json');

export function loadPronunciations(post) {
  const file = pronunciationsFile(post);
  if (!fs.existsSync(file)) return [];
  const map = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!map || Array.isArray(map) || Object.values(map).some((v) => typeof v !== 'string')) throw new Error(`${file}: expected { "word": "how to say it" }`);
  // Longest first, so "kubectl apply" wins over "kubectl".
  return Object.entries(map).filter(([k]) => k && !k.startsWith('$')).sort(([a], [b]) => b.length - a.length);
}

/** Whole-word, case-sensitive replacement (as PLS lexicons match). */
export function applyPronunciations(text, pairs) {
  if (!pairs.length) return text;
  const table = new Map(pairs);
  const re = new RegExp(`(?<![A-Za-z0-9])(${pairs.map(([k]) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![A-Za-z0-9])`, 'g');
  return text.replace(re, (m) => table.get(m));
}
