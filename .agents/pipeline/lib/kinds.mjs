// Content kinds (.agents/content-kinds.json): a post's section folder decides its kind, voice profile and image style.
import fs from 'node:fs';
import path from 'node:path';
import { PIPELINE_DIR, REPO_ROOT } from '../config.mjs';

export const KINDS_FILE = path.resolve(PIPELINE_DIR, '..', 'content-kinds.json');

export const kinds = () => JSON.parse(fs.readFileSync(KINDS_FILE, 'utf8')).kinds;

/** Kind name of a post or group folder. */
export function kindOf(postDir) {
  const section = path.relative(REPO_ROOT, path.resolve(REPO_ROOT, postDir)).split(path.sep)[0];
  const found = Object.entries(kinds()).find(([, k]) => k.sections.includes(section));
  if (!found) throw new Error(`no content kind for section "${section}" (${KINDS_FILE})`);
  return found[0];
}

/** `{ sections, voiceProfile, imageStyle }` of a kind. */
export function kindConfig(kind) {
  const config = kinds()[kind];
  if (!config) throw new Error(`unknown content kind "${kind}" (${KINDS_FILE})`);
  return config;
}
