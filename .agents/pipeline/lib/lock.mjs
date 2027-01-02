// `.gen/lock.json`: per-step input hash + output hashes, so unchanged steps are skipped.
import fs from 'node:fs';
import path from 'node:path';
import { fileHash, genPath } from './post.mjs';

const lockFile = (post) => genPath(post, 'lock.json');

export function readLock(post) {
  const f = lockFile(post);
  if (!fs.existsSync(f)) return { schemaVersion: 1, steps: {} };
  try {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    return j && j.steps ? j : { schemaVersion: 1, steps: {} };
  } catch {
    return { schemaVersion: 1, steps: {} };
  }
}

/** True when the step ran with the same inputs and every recorded output still has the recorded hash. */
export function isFresh(post, key, inputHash) {
  const entry = readLock(post).steps[key];
  if (!entry || entry.inputHash !== inputHash) return false;
  return Object.entries(entry.outputs ?? {}).every(([rel, h]) => fileHash(path.join(post.dir, rel)) === h);
}

export function record(post, key, inputHash, outputRels, extra = {}) {
  const lock = readLock(post);
  const outputs = {};
  for (const r of outputRels) outputs[r.replace(/^\.\//, '')] = fileHash(path.join(post.dir, r));
  lock.steps[key] = { inputHash, outputs, at: new Date().toISOString(), ...extra };
  fs.mkdirSync(path.dirname(lockFile(post)), { recursive: true });
  const sorted = { schemaVersion: 1, steps: Object.fromEntries(Object.entries(lock.steps).sort(([a], [b]) => a.localeCompare(b))) };
  fs.writeFileSync(lockFile(post), `${JSON.stringify(sorted, null, 2)}\n`);
}

export function lockEntry(post, key) {
  return readLock(post).steps[key];
}
