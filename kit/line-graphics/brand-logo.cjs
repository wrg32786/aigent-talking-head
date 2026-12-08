// Resolve a product illustration for a plan or a timed plate.
// In: a job, a spoken name and optional user-supplied marks.
// Out: the image file and its source, including standIn for a concept illustration.
'use strict';
const fs = require('fs');
const path = require('path');
const { lookup } = require('../brand-marks/index.cjs');
const ROOT = path.join(__dirname, '..', '..');
const slugOf = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60); // as kit/logo-fetch.mjs names its files
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const bare = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

function logoFor(job, name, brands = []) {
  const missing = { missing: `I could not get the real ${name} logo yet, so no logo shows for it. If you have it, drop it in and I will put it on.` };
  if (!name || !job || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(job)) return missing;
  return logoIn(path.join(ROOT, 'jobs', job), name, brands) || missing;
}
function logoIn(dir, name, brands = []) {
  const mark = lookup(name);
  // “Meta ads” can use a file listed for “Meta”. Product aliases share overrides.
  const keys = [bare(name), bare(String(name).split(/\s+/)[0])];
  const candidates = [...brands, ...[].concat(json(path.join(dir, 'brands.json')) || [])].filter(b => b && b.word && b.logo && (keys.includes(bare(b.word)) || (mark && lookup(b.word) === mark)) && fs.existsSync(path.resolve(dir, b.logo)));
  const own = candidates.find(b => !path.basename(b.logo).startsWith('fetched-'));
  if (own) return { icon: path.resolve(dir, own.logo), from: 'your brand list', why: `${name} is named here, with its own logo from your brand list` };
  if (mark && !mark.standIn) return { icon: mark.icon, from: 'bundled mark', why: `${name} is named here, with its bundled logo` };
  if (candidates.length) return { icon: path.resolve(dir, candidates[0].logo), from: 'fetched for this video', why: `${name} is named here, with its fetched logo` };
  for (const k of new Set([slugOf(name), slugOf(mark?.word), ...(mark?.heard || []).map(slugOf), slugOf(String(name).split(/\s+/)[0])].filter(Boolean))) {
    const base = path.join(dir, 'assets', 'logos', k), m = json(base + '.json'), icon = [base + '.png', base + '.svg'].find(f => fs.existsSync(f));
    if (icon && (!m || m.found !== false && m.sure !== false)) return { icon, from: (m && (m.source || m.page)) || 'fetched for this video', why: `${name} is named here, with its real logo${m && m.source ? ` (from ${m.source})` : ''}` };
  }
  if (mark) return { icon: mark.icon, standIn: true, from: 'concept icon', why: `A ${path.basename(mark.icon, '.svg')} symbol illustrates ${name}` };
}
module.exports = { logoFor, logoIn, slugOf };
