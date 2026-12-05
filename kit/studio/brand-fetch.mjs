// Studio gets the real logo of a product named in the script by itself (brief26 A4: "today a logo only lands when the person lists the word"). For each name
// the plan finds, with no mark in the video yet, it asks the logo finder (kit/logo-fetch.mjs, fetch_logo's own: the official site, GitHub, a web image search)
// in the background, once. A logo it is sure of goes into the person's brand list (Studio's Words and brands), so the plate lands on the word as their own
// brands do (kit/brands.cjs, on a tile it stands out from, kit/logo-tile.cjs), with where it came from beside the file. One it is not sure of (a person's
// name, a word that only sounds like a brand) is left for the agent to check: the plan already asks it to (fetch_logo in toDo). Never in CI or offline.
// In:  the session (its job and brand list), the names said, and a fetcher ({ name, dir } -> { found, sure, png, source })
// Out: fetchNamed(s, names, { fetch }) a promise of [{ name, added, from, why }]; off() true where nothing is fetched; fetched(brand) true for one it added
import { copyFileSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';
import * as C from './core.mjs';
const LG = createRequire(import.meta.url)('../line-graphics/index.cjs');
const tried = new Set(), slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
export const off = () => !!process.env.CI || process.env.STUDIO_OFFLINE === '1' || process.env.STUDIO_FETCH_LOGOS === '0';
// a brand of their list that Studio fetched itself: a product the script names, not their own brand (kit/script-sense reads those as the video's brand)
export const fetched = b => /^fetched-/.test(String((b && b.logo) || ''));
export async function fetchNamed(s, names, { fetch } = {}) {
  if (!s || !s.job || typeof fetch !== 'function') return [];
  const out = [], has = n => (s.brands || []).some(b => String(b.word).toLowerCase() === n.toLowerCase()) || !LG.logoFor(s.job, n, C.brandFiles(s)).missing;
  for (const name of [...new Set((names || []).filter(n => /[a-z]/.test(n)))]) { // a word only stressed in capitals is no name (kit/names.cjs)
    const key = `${s.job}|${name.toLowerCase()}`; if (has(name) || tried.has(key)) continue; tried.add(key);
    let r = null; try { r = await fetch({ name, dir: join(C.ROOT, 'jobs', s.job, 'assets', 'logos') }); } catch (e) { out.push({ name, added: false, why: `the logo could not be fetched (${String(e.message).split('\n')[0]})` }); continue; }
    if (!r || !r.found || !r.png || !r.sure) { out.push({ name, added: false, why: 'no logo it is sure is theirs: left for the agent to check' }); continue; }
    const file = `fetched-${slug(name)}.png`, from = r.source || r.page || 'the web'; mkdirSync(C.brandsDir(), { recursive: true });
    copyFileSync(r.png, join(C.brandsDir(), file)); writeFileSync(join(C.brandsDir(), file.replace(/\.png$/, '.json')), JSON.stringify({ word: name, from, fetched: new Date().toISOString(), by: 'studio', license: r.license || null }, null, 1));
    const st = C.load(); if (st.job !== s.job) continue; const p = C.applyPatch(st, { brands: [...(st.brands || []), { word: name, logo: file }], from: 'studio' });
    if (p.errs.length) { out.push({ name, added: false, why: p.errs.join('; ') }); continue; } C.save(st); out.push({ name, added: true, from });
  }
  return out;
}
