// A render set is every variant made from one seed (light/dark, desktop/mobile), so they share a composition.
// One failing variant re-renders the whole set with the next seed; a set passes only when all variants pass.
import { sha256 } from './post.mjs';

export const seedFor = (...parts) => parseInt(sha256(parts.join('|')).slice(0, 8), 16) % 2_147_483_647;

/**
 * A pinned `set.seed` (or the derived one) is used for attempt 1; `reroll` and every retry take a fresh seed.
 */
export function attemptSeed(targetId, set, attempt, { reroll = false, now = Date.now } = {}) {
  if (attempt === 1 && !reroll) return set.seed ?? seedFor(targetId, set.seedKey);
  return seedFor(targetId, set.seedKey, attempt, now());
}

/**
 * sets: [{ id, seedKey, seed?, jobs: [job] }]. `deps.render(items)` fills item.file and item.issues,
 * `deps.review(items)` adds to item.issues (both get one batch per attempt: they use different models).
 * Returns one result per set, in order: { set, passed, attempt, seed, items, history } with the last attempt's
 * items; `history` has every attempt's.
 */
export async function renderSets(targetId, sets, deps, { maxAttempts, reroll = false } = {}) {
  const results = sets.map((set) => ({ set, passed: false, attempt: 0, seed: null, items: [], history: [] }));
  let pending = results;
  for (let attempt = 1; attempt <= maxAttempts && pending.length; attempt++) {
    for (const r of pending) {
      r.attempt = attempt;
      r.seed = attemptSeed(targetId, r.set, attempt, { reroll });
      r.items = r.set.jobs.map((job) => ({ job, seed: r.seed, attempt, maxAttempts, issues: [] }));
      r.history.push(...r.items);
    }
    const batch = pending.flatMap((r) => r.items);
    await deps.render(batch);
    // A set with a deterministic failure is re-rendered anyway; skip its vision QA until the last attempt.
    const doomed = new Set(pending.filter((r) => attempt < maxAttempts && r.items.some((i) => i.issues.length)).flatMap((r) => r.items));
    await deps.review(batch.filter((i) => !doomed.has(i) && !i.issues.length));
    for (const r of pending) r.passed = r.items.every((i) => !i.issues.length);
    pending = pending.filter((r) => !r.passed);
  }
  return results;
}
