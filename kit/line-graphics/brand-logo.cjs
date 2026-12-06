// A brand named in a line gets its real mark on screen, or nothing that pretends to be one. Loop 4e: the plan promised the real Claude icon and the video
// showed a "C" on a tile, the first letter the name label draws when it has no logo. The real marks are the ones the open video keeps: fetch_logo saves
// each in jobs/<job>/assets/logos/<slug>.png with where it came from beside it (kit/logo-fetch.mjs), and the person's own list of brands with their files
// (Studio's Words and brands, kit/studio/core.mjs brandFiles, or a jobs/<job>/brands.json, kit/brands.cjs). The tile a mark sits on is always seen (kit/logo-tile.cjs, 8e332f9).
// In:  the job, a name as it is said ("Claude", "Meta ads"), and their brand list [{ word, logo (full path) }]
// Out: logoFor(job, name, brands): { icon, from, why } with the path of the real mark, or { missing } that says in plain words it cannot be shown yet
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const slugOf = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60); // as kit/logo-fetch.mjs names its files
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const bare = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

function logoFor(job, name, brands = []) {
  const missing = { missing: `I could not get the real ${name} logo yet, so no logo shows for it. If you have it, drop it in and I will put it on.` };
  if (!name || !job || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(job)) return missing;
  const dir = path.join(ROOT, 'jobs', job);
  // the person's own brands first (Studio's list, then a brands.json in the job), then what was fetched for this video. "Meta ads" finds the Meta mark: the name, or its first word
  for (const b of [...[].concat(brands || []), ...[].concat(json(path.join(dir, 'brands.json')) || [])]) if (b && b.word && b.logo && [bare(name), bare(String(name).split(/\s+/)[0])].includes(bare(b.word))) {
    const f = path.resolve(dir, String(b.logo)); if (fs.existsSync(f)) return { icon: f, from: 'your brand list', why: `${name} is named here, with its own logo from your brand list` };
  }
  for (const k of [slugOf(name), slugOf(String(name).split(/\s+/)[0])]) {
    const base = path.join(dir, 'assets', 'logos', k), m = json(base + '.json'), png = base + '.png';
    if (fs.existsSync(png) && (!m || m.found !== false)) return { icon: png, from: (m && (m.source || m.page)) || 'fetched for this video', why: `${name} is named here, with its real logo${m && m.source ? ` (from ${m.source})` : ''}` };
  }
  return missing;
}
module.exports = { logoFor, slugOf };
