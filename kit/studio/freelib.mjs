// Free libraries for the B-roll brain (SPEC section 6.2, 6.3): search Openverse, Wikimedia Commons and NASA with no
// key, and Pixabay or Pexels with your own key. Every result carries its license and author from the provider's own
// API. verify() asks the provider again for that one id and reads the license from its answer; an agent's word about
// a license is never trusted. fetchAsset() downloads only from the provider's own file hosts into the Vault.
// What leaves the machine: the search words, to the provider chosen. Keys go only to their own host.
import { setTimeout as pause } from 'timers/promises';
import { get as providerKey } from './keys.mjs';
import { frameOf, rendition } from './clip-frame.mjs';
import { createHash, randomBytes } from 'crypto';
import { createWriteStream, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { lookup } from 'dns/promises';
import { createRequire } from 'module';
import { still } from '../clean-still.mjs';
const BF = createRequire(import.meta.url)('../broll-fit.cjs');

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
export const SRC = JSON.parse(readFileSync(join(ROOT, 'kit', 'brain-sources.json'), 'utf8'));
export const PROVIDERS = Object.keys(SRC.providers);
const DAY = (SRC.cacheHours || 24) * 3600e3, MAX_BYTES = 200e6;
const bad = (m, code = 400) => Object.assign(new Error(m), { code });
const cacheDir = (env = process.env) => resolve(env.STUDIO_DIR || join(ROOT, 'jobs', '.studio'), 'cache', 'freelib');
const strip = h => String(h || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();
const words = s => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2);
const hostOf = u => { try { return new URL(u).hostname.toLowerCase(); } catch { return null; } };

// is the network up? one DNS lookup, answered in 1.5 s or taken as no, kept for a minute. STUDIO_OFFLINE=1 says no
// and STUDIO_OFFLINE=0 says yes without asking (tests with a local stand-in for a library).
let NET = { at: 0, up: false };
export async function online({ env = process.env, now = Date.now(), lookupImpl = lookup } = {}) {
  if (env.STUDIO_OFFLINE === '1') return false;
  if (env.STUDIO_OFFLINE === '0') return true;
  if (now - NET.at < 60e3) return NET.up;
  const up = await Promise.race([lookupImpl('api.openverse.org').then(() => true, () => false), new Promise(ok => setTimeout(() => ok(false), 1500).unref())]);
  NET = { at: now, up }; return up;
}

// ---------- licenses ----------
// one id from whatever the provider calls it: cc0, pdm, pd, cc-by, cc-by-sa, cc-by-nc, cc-by-nd, nasa, pixabay,
// pexels, all-rights-reserved or unknown. Versions are dropped (CC BY 2.0 and 4.0 are both cc-by).
export function licenseId(raw) {
  const s = String(raw || '').toLowerCase().replace(/_/g, '-').replace(/\s+/g, ' ').trim();
  if (!s) return 'unknown';
  if (/all rights reserved|copyrighted|^arr$/.test(s)) return 'all-rights-reserved';
  if (/\bnc\b|non-?commercial/.test(s)) return 'cc-by-nc';
  if (/\bnd\b|no-?deriv/.test(s)) return 'cc-by-nd';
  if (/\bsa\b|share-?alike/.test(s)) return 'cc-by-sa';
  if (/^cc0|cc-zero|cc zero|publicdomain\/zero/.test(s)) return 'cc0';
  if (/^pdm$|public domain mark|publicdomain\/mark/.test(s)) return 'pdm';
  if (/^pd\b|public domain|^pd-/.test(s)) return 'pd';
  if (/^(cc[- ])?by(\b|[- ]?\d)|attribution/.test(s)) return 'cc-by';
  if (['nasa', 'pixabay', 'pexels'].includes(s)) return s;
  return 'unknown';
}
export const allowed = id => SRC.allow.includes(id);
export const licenseOf = (id, o = {}) => ({ id, name: o.name || (SRC.licenses[id] || {}).name || id, url: o.url || (SRC.licenses[id] || {}).url || null });

// people: true when the title or tags name a person; null when we cannot tell (allowed, like the spec says)
export function peopleIn(r) {
  if (r.people === true) return true;
  const ws = new Set([...words(r.title), ...(r.tags || []).flatMap(words)]);
  return SRC.peopleWords.some(w => ws.has(w)) ? true : null;
}
// the file must be on one of the provider's own hosts (a test base url in env counts as the provider's)
export function hostOk(provider, url, env = process.env) {
  const p = SRC.providers[provider], h = hostOf(url); if (!p || !h) return false; // ".us.archive.org" is any host under it
  const base = env['STUDIO_API_BASE_' + provider.toUpperCase()]; if (base && hostOf(base) === h) return true;
  return p.fileHosts.some(f => (f[0] === '.' ? h.endsWith(f) : h === f));
}
// the two-stem bar for Studio's own search: 2 or more words of the query (or their stems) in the title or tags
const stem = w => w.replace(/(ing|ed|es|s)$/, '');
export function matches(r, query) {
  const hay = new Set([...words(r.title), ...(r.tags || []).flatMap(words)].map(BF.root));
  return [...new Set(words(query).map(BF.root))].filter(w => hay.has(w)).length;
}
export const nasaTopic = q => words(q).some(w => SRC.providers.nasa.topics.includes(w) || SRC.providers.nasa.topics.includes(stem(w)));

// ---------- the providers ----------
const keyOf = (deps, id) => (deps.keyOf ? deps.keyOf(id) : providerKey(id,deps.env));
const apiBase = (provider, env) => String(env['STUDIO_API_BASE_' + provider.toUpperCase()] || SRC.providers[provider].api).replace(/\/$/, '');
async function getJson(url, deps, headers = {}, again = true) {
  const r = await (deps.fetchImpl || fetch)(url, { headers: { 'User-Agent': 'aigent-talking-head (free library search)', ...headers }, signal: deps.signal });
  if (again && (r.status === 429 || r.status >= 500)) { await pause(deps.pause ?? 1500, undefined, { signal: deps.signal }); return getJson(url, deps, headers, false); } // busy: once more, a moment later
  if (!r.ok) throw bad(`${hostOf(url)} answered ${r.status}`, 502);
  return r.json();
}
const npsList = (q, n, env) => `${apiBase('nps', env)}/advancedsearch.php?q=${encodeURIComponent(q)}${['identifier', 'title', 'description', 'subject', 'creator', 'licenseurl'].map(f => `&fl%5B%5D=${f}`).join('')}&rows=${n}&output=json`;
const ADAPT = {
  openverse: {
    url: (q, kind, n, env) => `${apiBase('openverse', env)}/v1/images/?q=${encodeURIComponent(q)}&license=${SRC.providers.openverse.licenseFilter}&page_size=${n}`,
    list: j => j.results || [],
    one: (id, env) => `${apiBase('openverse', env)}/v1/images/${encodeURIComponent(id)}/`,
    norm: x => ({ extId: String(x.id), kind: 'photo', title: strip(x.title), tags: (x.tags || []).map(t => t.name || t).filter(Boolean).slice(0, 20), thumb: x.thumbnail || null, url: x.url, pageUrl: x.foreign_landing_url || null,
      w: x.width || null, h: x.height || null, seconds: null, author: { name: strip(x.creator) || null, url: x.creator_url || null },
      license: licenseOf(licenseId(x.license === 'by' ? 'cc-by' : x.license), { name: `${x.license === 'by' ? 'CC BY' : String(x.license || '').toUpperCase()}${x.license_version ? ' ' + x.license_version : ''}`, url: x.license_url }) }),
  },
  commons: {
    url: (q, kind, n, env) => `${apiBase('commons', env)}/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=${n}&gsrsearch=${encodeURIComponent(`${q} filetype:${kind === 'video' ? 'video' : 'bitmap'}`)}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1920`,
    list: j => Object.values((j.query || {}).pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0)),
    one: (id, env) => `${apiBase('commons', env)}/w/api.php?action=query&format=json&pageids=${encodeURIComponent(id)}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1920`,
    norm: x => { const ii = (x.imageinfo || [])[0] || {}, m = ii.extmetadata || {}, v = k => (m[k] && m[k].value) || '';
      const short = strip(v('LicenseShortName')), id = licenseId(short || v('License'));
      const vid = /^video\//.test(ii.mime || '') || /\.(webm|ogv)(\?|$)/i.test(ii.url || '');
      // a picture is fetched as Commons' own 1920 wide rendering: an original can be 50 MB or a TIFF
      return { extId: String(x.pageid), kind: vid ? 'video' : 'photo', title: strip(v('ObjectName')) || String(x.title || '').replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, ''),
        tags: strip(v('Categories')).split('|').map(t => t.trim()).filter(Boolean).slice(0, 20), thumb: ii.thumburl || null, url: (!vid && ii.thumburl) || ii.url, pageUrl: ii.descriptionurl || null, w: ii.width || null, h: ii.height || null,
        seconds: ii.duration ? +ii.duration : null, author: { name: strip(v('Artist')) || null, url: null }, license: licenseOf(id, { name: short || undefined, url: v('LicenseUrl') || undefined }) }; },
  },
  nasa: {
    url: (q, kind, n, env) => `${apiBase('nasa', env)}/search?q=${encodeURIComponent(q)}&media_type=${kind === 'video' ? 'video' : 'image'}&page_size=${Math.max(n, 10)}`,
    list: j => ((j.collection || {}).items || []),
    one: (id, env) => `${apiBase('nasa', env)}/search?nasa_id=${encodeURIComponent(id)}`,
    norm: x => { const d = (x.data || [])[0] || {}, th = (x.links || []).find(l => l.rel === 'preview') || (x.links || [])[0] || {};
      const skip = SRC.providers.nasa.skipWords, kw = (d.keywords || []).map(String), all = new Set([...words(d.title), ...kw.flatMap(words), ...words(d.description).slice(0, 60)]);
      return { extId: String(d.nasa_id || ''), kind: d.media_type === 'video' ? 'video' : 'photo', title: strip(d.title), tags: kw.slice(0, 20), thumb: th.href || null, url: null, manifest: x.href || null,
        pageUrl: d.nasa_id ? `https://images.nasa.gov/details/${encodeURIComponent(d.nasa_id)}` : null, w: null, h: null, seconds: null, author: { name: strip(d.photographer || d.secondary_creator) || `NASA${d.center ? ' ' + d.center : ''}`, url: null },
        license: licenseOf('nasa'), people: skip.some(w => all.has(w)) ? true : null }; },
    file: (r, deps) => nasaFile(r, deps),
  },
  // what the US National Park Service filmed: public domain. Titles are searched by the root of each word (bugl* finds bugling and a bugle)
  nps: {
    url: (q, kind, n, env) => npsList(`${SRC.providers.nps.only} AND ${words(q).map(w => `title:${BF.root(w).length > 2 ? BF.root(w) : w}*`).join(' AND ')}`, n, env),
    list: j => (j.response || {}).docs || [],
    one: (id, env) => npsList(`identifier:${String(id).replace(/[^\w-]/g, '')}`, 1, env),
    norm: x => { const title = strip(x.title).replace(/ \([^()]*NPS video\)$/, ''), about = strip([].concat(x.description || '').join(' ')).replace(/^.*?NPS video\)\.?/, ''), skip = SRC.providers.nps.skipWords;
      return { extId: String(x.identifier || ''), kind: 'video', title, tags: [].concat(x.subject || []).map(String).filter(t => !/national park service|public domain|^nps$/i.test(t)).slice(0, 20), about: about.slice(0, 300), thumb: `${SRC.providers.nps.api}/services/img/${encodeURIComponent(x.identifier)}`, url: null,
        pageUrl: `${SRC.providers.nps.api}/details/${encodeURIComponent(x.identifier)}`, w: null, h: null, seconds: null, author: { name: strip([].concat(x.creator || '')[0]) || 'National Park Service', url: null }, license: licenseOf(licenseId(x.licenseurl)), people: words(title).some(w => skip.includes(w)) ? true : null }; },
    file: async (r, deps) => { const base = apiBase('nps', deps.env || process.env), v = ((await getJson(`${base}/metadata/${encodeURIComponent(r.extId)}`, deps)).files || []).filter(f => /\.mp4$/i.test(f.name) && +f.size < MAX_BYTES).sort((a, b) => Math.abs(a.height - 1080) - Math.abs(b.height - 1080))[0];
      return v ? `${base}/download/${encodeURIComponent(r.extId)}/${v.name.split('/').map(encodeURIComponent).join('/')}` : null; },
  },
  pixabay: {
    url: (q, kind, n, env, key) => `${apiBase('pixabay', env)}/api/${kind === 'video' ? 'videos/' : ''}?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&per_page=${Math.max(3, n)}&safesearch=true`,
    list: j => j.hits || [],
    one: (id, env, key, kind) => `${apiBase('pixabay', env)}/api/${kind === 'video' ? 'videos/' : ''}?key=${encodeURIComponent(key)}&id=${encodeURIComponent(id)}`,
    norm: (x, kind) => { const vs = x.videos || {}, f = vs.large && vs.large.url ? vs.large : vs.medium && vs.medium.url ? vs.medium : vs.small || {};
      return { extId: String(x.id), kind: kind === 'video' ? 'video' : 'photo', title: String(x.tags || ''), tags: String(x.tags || '').split(',').map(t => t.trim()).filter(Boolean), thumb: x.previewURL || (vs.tiny && vs.tiny.thumbnail) || null,
        url: kind === 'video' ? f.url : x.largeImageURL || x.webformatURL, pageUrl: x.pageURL || null, w: kind === 'video' ? f.width : x.imageWidth, h: kind === 'video' ? f.height : x.imageHeight, seconds: x.duration || null,
        author: { name: x.user || null, url: x.user && x.user_id ? `https://pixabay.com/users/${encodeURIComponent(x.user)}-${x.user_id}/` : null }, license: licenseOf('pixabay') }; },
  },
  pexels: {
    url: (q, kind, n, env) => `${apiBase('pexels', env)}/${kind === 'video' ? 'videos/search' : 'v1/search'}?query=${encodeURIComponent(q)}&per_page=${n}`,
    list: (j, kind) => (kind === 'video' ? j.videos : j.photos) || [],
    one: (id, env, key, kind) => `${apiBase('pexels', env)}/${kind === 'video' ? 'videos/videos' : 'v1/photos'}/${encodeURIComponent(id)}`,
    headers: key => ({ Authorization: key }),
    norm: (x, kind, frame) => { const f = kind === 'video' ? rendition(x.video_files || [], frame) : null;
      return { extId: String(x.id), kind: kind === 'video' ? 'video' : 'photo', title: strip(x.alt) || String(x.url || '').split('/').filter(Boolean).pop() || '', tags: Array.isArray(x.tags) ? x.tags.filter(t => typeof t === 'string') : [], thumb: kind === 'video' ? x.image : (x.src || {}).medium,
        url: kind === 'video' ? f.link : (x.src || {}).large2x || (x.src || {}).original, pageUrl: x.url || null, w: kind === 'video' ? f.width : x.width, h: kind === 'video' ? f.height : x.height, seconds: x.duration || null,
        author: { name: (x.user || {}).name || x.photographer || null, url: (x.user || {}).url || x.photographer_url || null }, license: licenseOf('pexels') }; },
  },
};

// the providers you can use right now for a kind, in the spec's order: no-key first; for video Pixabay goes first
// when you have its key because its catalogue is far better
export function usable(kind, deps = {}) {
  const has = id => !!keyOf(deps, id), o = SRC.order;
  if (kind === 'video') return [...o.keyedVideoFirst.filter(has), ...o.video, ...o.keyedVideo.filter(has)];
  return [...o.photo, ...o.keyedPhoto.filter(has)];
}

// ids handed out by search, so use_found_asset only takes a provider and an id that came from a search here
const SEEN = new Map();
export const seen = (provider, extId) => SEEN.get(`${provider}:${extId}`) || null;
export const forget = () => SEEN.clear();

// search one provider. Answers are cached on disk 24 h (Pixabay asks for it; a restart keeps them). The best match comes
// first (kit/broll-fit.cjs): subject is exactly what to show ("bull elk bugling", the query when left out), setting the
// place of the take ("forest at night"). A result that shows the wrong thing or the wrong place says so in clash.
export async function search(provider, query, { kind = 'photo', perPage = 8, subject = null, setting = null, frame } = {}, deps = {}) {
  const env = deps.env || process.env, p = SRC.providers[provider], A = ADAPT[provider];
  if (!p || !A) throw bad(`provider: ${PROVIDERS.join(', ')}`);
  if (!p.media.includes(kind === 'video' ? 'video' : 'photo')) return [];
  const q = String(query || '').trim().slice(0, 100); if (!q) throw bad('say what to search for');
  if (provider === 'nasa' && !nasaTopic(q)) return []; // NASA only for space, earth, flight and science words
  const key = p.key ? keyOf(deps, p.key) : null; if (p.key && !key) throw bad(`Add your ${p.name} key in Settings to search it.`);
  const crop = provider === 'pexels' && kind === 'video' ? frameOf(frame) : null;
  const ck = createHash('sha1').update(JSON.stringify(crop ? [provider, q, kind, crop] : [provider, q, kind])).digest('hex'), cf = join(deps.cacheDir || cacheDir(env), ck + '.json'), now = (deps.now || Date.now)();
  let items = null;
  try { const c = JSON.parse(readFileSync(cf, 'utf8')); if (now - c.at < DAY) items = c.items; } catch {}
  if (!items) {
    const j = await getJson(A.url(q, kind, Math.max(perPage, 20), env, key), deps, A.headers ? A.headers(key) : {});
    if (j && j.error) throw bad(`${p.name} is busy`, 502); // Commons says so with a 200
    items = A.list(j, kind).map(x => ({ provider, ...A.norm(x, kind, crop), ...(crop ? { frame: crop } : {}) })).filter(x => x.extId);
    if (items.length) try { mkdirSync(dirname(cf), { recursive: true }); writeFileSync(cf, JSON.stringify({ at: now, items })); } catch {} // nothing found is asked again: it may only have been a bad moment
  }
  if (provider === 'pexels' && kind === 'video') {
    const nouns = BF.things(subject || q);
    const required = nouns.includes('elk') ? ['elk'] : nouns;
    items = items.map(item => {
      const slug = String(item.pageUrl || '').split(/[?#]/)[0].split('/').filter(Boolean).pop() || '';
      const tags = [...(item.tags || []), slug.replace(/-/g,' ')];
      if (/\bwapiti\b/i.test([item.title,...tags].join(' '))) tags.push('elk');
      return {...item,tags};
    }).filter(item => required.some(noun => matches(item,noun)));
  }
  const out = items.map(x => ({ ...x, people: peopleIn(x), ...BF.fit(x, { subject: subject || q, setting: setting || '' }) })).sort((a, b) => b.score - a.score).slice(0, perPage);
  for (const x of out) SEEN.set(`${provider}:${x.extId}`, { ...x, query: q });
  return out;
}

// ask the provider again for this one id and read its license from the answer. { ok, license, why, result }
export async function verify(result, deps = {}) {
  const env = deps.env || process.env, provider = result && result.provider, p = SRC.providers[provider], A = ADAPT[provider];
  if (!p || !A || !A.one) return { ok: false, why: 'not a library Studio can check' };
  const key = p.key ? keyOf(deps, p.key) : null; if (p.key && !key) return { ok: false, why: `no ${p.name} key` };
  let fresh;
  try { const j = await getJson(A.one(result.extId, env, key, result.kind === 'video' ? 'video' : 'photo'), deps, A.headers ? A.headers(key) : {});
    const x = provider === 'openverse' || provider === 'pexels' ? j : A.list(j, result.kind === 'video' ? 'video' : 'photo')[0];
    fresh = x ? { provider, ...A.norm(x, result.kind === 'video' ? 'video' : 'photo', frameOf(result.frame)) } : null; }
  catch (e) { return { ok: false, why: `could not check the license (${e.message})` }; }
  if (!fresh || fresh.extId !== String(result.extId)) return { ok: false, why: 'the library no longer has it' };
  if (!allowed(fresh.license.id)) return { ok: false, license: fresh.license, why: `license ${fresh.license.name || fresh.license.id} is not one Studio may use (CC0, public domain, CC BY, NASA, Pixabay or Pexels only)` };
  if (peopleIn(fresh)) return { ok: false, license: fresh.license, why: 'it shows people (Studio prefers no people, no logos)' };
  return { ok: true, license: fresh.license, result: { ...result, ...fresh, manifest: fresh.manifest || result.manifest } };
}

// NASA lists its files in a manifest. Large before the original: an original is often over MAX_BYTES
export const nasaPick = (hs, kind) => (kind === 'video' ? [/~large\.mp4$/i, /~medium\.mp4$/i, /~orig\.mp4$/i, /\.mp4$/i] : [/~large\.jpe?g$/i, /~orig\.jpe?g$/i, /\.jpe?g$/i]).map(re => hs.find(h => re.test(h))).find(Boolean) || null;
async function nasaFile(r, deps) {
  const j = await getJson(`${apiBase('nasa', deps.env || process.env)}/asset/${encodeURIComponent(r.extId)}`, deps);
  const hs = ((j.collection || {}).items || []).map(x => x.href).filter(Boolean);
  const pick = nasaPick(hs, r.kind);
  return pick ? pick.replace(/^http:/, 'https:') : null;
}

// download a verified result into the Vault with full provenance. add is VAULT.add (tests pass their own).
export async function fetchAsset(result, { by = 'studio', query = null, checkedAt = new Date().toISOString() } = {}, deps = {}) {
  const env = deps.env || process.env, p = SRC.providers[result.provider]; if (!p) throw bad('not a library Studio can use');
  const have = deps.findByExt ? deps.findByExt(result.provider, String(result.extId)) : null; if (have) return have;
  const A = ADAPT[result.provider]; let url = result.url; if (!url && A.file) url = await A.file(result, deps);
  if (!url || !hostOk(result.provider, url, env)) throw bad(`that file is not on ${p.name}`);
  const r = await (deps.fetchImpl || fetch)(url, { signal: deps.signal }); if (!r.ok || !r.body) throw bad(`${p.name} download failed (${r.status})`, 502);
  // a redirect must stay on the library's hosts, and nothing huge comes down for a 3 s shot
  if (r.url && !hostOk(result.provider, r.url, env)) throw bad(`that file is not on ${p.name}`);
  if (+((r.headers && r.headers.get && r.headers.get('content-length')) || 0) > MAX_BYTES) throw bad(`that file is over ${MAX_BYTES / 1e6} MB`);
  const em = String(new URL(url).pathname).match(/\.(mp4|webm|ogv|jpe?g|png|webp)$/i); if (!em && /\.[a-z0-9]{2,5}$/i.test(new URL(url).pathname)) throw bad('not a kind of file Studio can place (mp4, webm, jpg, png, webp)');
  const ext = (em ? em[1] : result.kind === 'video' ? 'mp4' : 'jpg').toLowerCase().replace('ogv', 'webm');
  const tmpDir = deps.tmpDir || join(cacheDir(env), 'dl'); mkdirSync(tmpDir, { recursive: true });
  const tmp = join(tmpDir, `.dl-${randomBytes(4).toString('hex')}.${ext}`);
  try { await pipeline(Readable.fromWeb ? Readable.fromWeb(r.body) : r.body, createWriteStream(tmp)); } catch (e) { rmSync(tmp, { force: true }); throw e; }
  const why = result.kind === 'video' ? null : await still(tmp); if (why) { rmSync(tmp, { force: true }); throw bad(`it shows ${why}`); }
  return deps.add(tmp, { move: true, name: `${result.provider}-${result.extId}.${ext}`, title: String(result.title || `${p.name} ${result.extId}`).slice(0, 60), source: result.provider,
    license: result.license, author: result.author, sourceUrl: result.pageUrl || null, tags: result.tags || [], extId: String(result.extId), query, checkedAt, by });
}

// the agent's pick: only a provider and an id that came from search_free_library here; Studio checks the license
// itself and downloads it. Returns { item, license, credit } or { refused, why }.
export async function useFound({ provider, extId, query, subject, setting, by = 'studio' }, deps = {}) {
  const r = seen(provider, extId); if (!r) return { refused: true, why: 'that id did not come from search_free_library; search first, then pick one of its results' };
  const { clash } = subject || setting ? BF.fit(r, { subject: subject || query || r.query, setting: setting || '' }) : {}; if (clash) return { refused: true, why: `it ${clash}; pick another, or leave out subject and setting to place it anyway` };
  const v = await verify(r, deps); if (!v.ok) return { refused: true, why: v.why };
  try { const item = await fetchAsset(v.result, { by, query: query || r.query }, deps); return { item, license: v.license, credit: creditLine(item) }; }
  catch (e) { return { refused: true, why: e.message }; }
}

// one credit line: "<title>" by <author> (<source page>), <license name> (<license url>). Used at 0:12.
export function creditLine(c, at) {
  const t = n => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
  const a = c.author && c.author.name ? ` by ${c.author.name}` : '', page = c.sourceUrl ? ` (${c.sourceUrl})` : '', l = c.license || {};
  return `"${c.name}"${a}${page}, ${l.name || 'license unknown'}${l.url ? ` (${l.url})` : ''}.${at != null ? ` Used at ${t(at)}.` : ''}`;
}
