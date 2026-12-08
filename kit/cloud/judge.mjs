// Reuse uploaded video for frame scoring, review stills and the book gates that consume them.
// In: judge request, video, review moments and optional frame-log destination.
// Out: measured words, cuts and faces, or null for the local reader.
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { attempt } from './stages.mjs';
import backend from './backend.cjs';

async function json(file, value) {
  const tmp = file + '.' + randomUUID();
  try { await writeFile(tmp, JSON.stringify(value)); await rename(tmp, file); }
  finally { await rm(tmp, { force: true }); }
}
export async function measure(video, ask, { times = [], cache, frames } = {}) {
  const choice = backend.pick('judge');
  if (choice.name === 'local') { console.info('Studio is checking the frames here. ' + choice.why); return null; }
  const file = ask + '.' + randomUUID();
  try {
    const data = JSON.parse(await readFile(ask, 'utf8'));
    const cards = new Map(), source = await stat(video);
    for (const panel of Object.values(data.panels || {})) {
      const path = panel.card;
      if (!cards.has(path)) {
        if (!['.jpg','.jpeg','.webp','.png'].includes(extname(path).toLowerCase())) throw Error('Local card');
        cards.set(path, cards.size);
      }
      panel.card = cards.get(path);
    }
    data.cards = await Promise.all([...cards.keys()].map(async path => (await readFile(path)).toString('base64')));
    data.reviewTimes = times;
    const prior = frames && await stat(frames).catch(() => null);
    data.frameLog = !!frames && !(prior && prior.mtimeMs >= source.mtimeMs - 1000);
    if (!await attempt('judge', video, file, data)) return null;
    const got = JSON.parse(await readFile(file, 'utf8'));
    if (!(got.frames > 0 && got.words?.length === data.words.length && got.cuts?.length === data.cuts.length)) throw Error('Incomplete judge');
    if (got.frameLog?.frames === got.frames && Array.isArray(got.frameLog.texts)) await json(frames, got.frameLog);
    if (cache && times.length && got.reviewImages?.length === times.length) {
      await json(cache, { size:source.size, mtimeMs:source.mtimeMs, images:Object.fromEntries(times.map((t,i) => [t,got.reviewImages[i]])) });
    }
    delete got.frameLog; delete got.reviewImages;
    return got;
  } catch { console.warn('Studio is reading these frames here because the remote measurements were incomplete.'); return null; }
  finally { await rm(file, { force: true }); }
}
