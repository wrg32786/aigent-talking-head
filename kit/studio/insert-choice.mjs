// Check ranked footage against the subject size attainable in its destination.
// In: Vault items or verified stock results, layout and selected source interval.
// Out: a measured choice or the best available candidate with a reason for the agent.
import { statSync } from 'node:fs';
import framing from '../insert-framing.cjs';
import { pathOf } from './vault.mjs';

const cache = new Map();
export function check(item, {place = 'full', dur, start = 0} = {}) {
  if (!item || (place && place !== 'full') || item.kind === 'image' || item.run || item.page || item.source === 'agent') return null;
  const file = pathOf(item);
  if (!file) return item.kind === 'video' ? framing.assess(null) : null;
  if (!framing.video({file})) return null;
  const stat = statSync(file, {throwIfNoEntry: false});
  if (!stat) return framing.assess(null);
  const seconds = Math.max(.1, Math.min(dur || item.seconds || 2, 2));
  const key = JSON.stringify([file, stat.size, stat.mtimeMs, start, seconds]);
  if (!cache.has(key)) {
    if (cache.size >= 128) cache.delete(cache.keys().next().value);
    cache.set(key, framing.candidate(file, seconds, start));
  }
  return cache.get(key);
}

export async function stock(ranked, download, options, inspect = check) {
  let fallback, lastError;
  for (const result of ranked.slice(0, 8)) {
    try {
      const item = await download(result);
      const framing = inspect(item, options);
      const pick = {item, result, framing};
      if (!framing || framing.ok) return pick;
      fallback ??= pick;
    } catch (error) { lastError = error; }
  }
  if (fallback) return fallback;
  throw lastError || new Error('No matching footage was available.');
}
