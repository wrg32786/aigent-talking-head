// A brand's or project's real logo, found online and kept with the video (the MCP tool fetch_logo).
//   <dir>/<slug>.png   trimmed, with a clear background      <dir>/<slug>.svg   when the source has one
//   <dir>/<slug>.json  where it came from, how it was found, its size, the runners-up and the licence note
// Looked for in order: the official site (the logo in the page, its icons), GitHub (the README's logo, the account's
// picture), then a web image search. An SVG wins over a PNG, a big PNG over a small one, and a partner's logo on the
// site is never taken for the site's own. Every request goes through safeGet (kit/repo-broll.mjs): public hosts only.
// io (tests) replaces the network and the picture tools: { get(url, kind), clean(src, out), raster(svgFile, pngFile) }.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { execFile } from 'child_process';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'node:crypto';
import marks from './brand-marks/index.cjs';
import { safeGet, readmeAssets } from './repo-broll.mjs';

const KIT = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(KIT);
export const PY = process.env.PYTHON || [join(ROOT, '.venv', 'Scripts', 'python.exe'), join(ROOT, '.venv', 'bin', 'python')].find(f => existsSync(f)) || (process.platform === 'win32' ? 'py' : 'python3');
const LICENSE = 'A trademark of its owner. Show it to name the product the video talks about, never as your own mark.';
const MIN = 128; // px: a picture logo smaller than this is kept only when nothing better turns up
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; logo-fetch)' };
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export const slugOf = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
export const missing = name => `Couldn't find the real logo for ${name} online, using a drawn stand-in`;

// a kit picture tool (brand_art.py, scene_look.py): its last line is JSON, whatever happens
export const art = (args, timeout = 60000) => py('brand_art.py', args, timeout);
export function py(script, args, timeout) {
  return new Promise((ok, bad) => execFile(PY, [join(KIT, script), ...args.map(String)], { timeout, maxBuffer: 1 << 22, env: { ...process.env, PYTHONUTF8: '1' } }, (err, out, stderr) => {
    let j = null; try { j = JSON.parse(String(out).trim().split('\n').pop()); } catch {}
    if (j && !j.error) return ok(j);
    bad(new Error(j ? j.error : /ModuleNotFoundError/.test(stderr) ? 'the picture tools are missing: pip install -r requirements.txt' : String(err && err.killed ? 'took too long' : stderr || err).trim().split('\n').pop()));
  }));
}
// an SVG drawn by headless Chrome, 1024 px wide; scripts are off and nothing else loads
async function raster(svgFile, pngFile) {
  const { chromium } = await import('playwright-core'), { findChrome } = await import('./chrome.mjs');
  const b = await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await (await b.newContext({ javaScriptEnabled: false, viewport: { width: 1024, height: 1024 } })).newPage();
    await page.route('**/*', r => (r.request().url().startsWith('data:') ? r.continue() : r.abort()));
    await page.setContent(`<style>body{margin:0;background:transparent}img{width:1024px;height:1024px;object-fit:contain;display:block}</style><img src="data:image/svg+xml;base64,${readFileSync(svgFile).toString('base64')}">`);
    if (!await page.evaluate(() => document.images[0].naturalWidth)) throw new Error('a broken svg');
    await page.screenshot({ path: pngFile, omitBackground: true });
  } finally { await b.close(); }
}
const IO = {
  get: (url, kind) => safeGet(url, { kind, max: 8 << 20, deadline: 10000, headers: { ...UA, accept: kind === 'text' ? 'text/html, text/plain, application/json' : 'image/*' } }),
  clean: (src, out) => art(['clean', src, out]), raster,
};

// ---------- what a page offers ----------
const attr = (tag, k) => { const m = tag.match(new RegExp(`[\\s"']${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return m ? (m[1] ?? m[2] ?? m[3]).replace(/&amp;/g, '&') : ''; };
const OTHERS = /partner|customer|compan(y|ies)|client|sponsor|press|testimonial|integration|investor|backed|badge/i;
// a logo on the page that names somebody else ("GoClaw logo") is not this brand's
const someoneElse = (alt, name) => { const rest = norm(alt.replace(/\b(logo|icon|image|img|home|homepage|brand|mark|the|our|official|light|dark|white|black|colou?r|word|wordmark|symbol|full|main|header|nav|small|large|square|png|svg)\b/gi, '')); return !!rest && !rest.includes(norm(name)) && !norm(name).includes(rest); };
export function candidatesFrom(html, base, name) {
  const out = [], abs = u => { try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
  const add = (method, score, o) => { if (o.svg || (o.url = abs(o.url))) { if (!out.some(c => c.url && c.url === o.url)) out.push({ method, score, ...o }); } };
  const src = String(html).replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[\s\S]*?<\/script>/gi, '');
  for (const [t] of src.matchAll(/<img\b[^>]*>/gi)) {
    const u = attr(t, 'src') || attr(t, 'data-src'), alt = attr(t, 'alt');
    if (!u || /^data:/i.test(u) || !/logo/i.test([attr(t, 'id'), attr(t, 'class'), alt, u].join(' ')) || OTHERS.test(u + ' ' + attr(t, 'class')) || someoneElse(alt, name)) continue;
    // a logos/ folder is a wall of other products' marks
    if (/\/logos\//i.test(u) && !norm(u.split('/').pop()).includes(norm(name))) continue;
    const file = u.split(/[?#]/)[0].split('/').pop(), ours = norm(alt + file).includes(norm(name));
    if (!ours && someoneElse(file.split('.')[0].split(/[-_]/).filter(w => !/\d/.test(w)).join(' '), name)) continue; // logo-github.svg
    add('logo on the site', ours ? 80 : 70, { url: u });
  }
  for (const m of src.matchAll(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi)) {
    const open = m[0].slice(0, m[0].indexOf('>') + 1), near = src.slice(Math.max(0, m.index - 300), m.index), link = (near.match(/<a\b[^>]*>(?![\s\S]*<\/a>)/i) || [''])[0];
    if (m[0].length > 60000 || /<use\b/i.test(m[0]) || someoneElse(attr(open, 'aria-label'), name)) continue;
    if (!/logo/i.test([attr(open, 'id'), attr(open, 'class'), attr(open, 'aria-label'), attr(link, 'class'), attr(link, 'id'), attr(link, 'aria-label')].join(' ') + (m[0].match(/<title[^>]*>([^<]*)/i) || [])[1]) && attr(link, 'href') !== '/') continue;
    add('logo drawn in the site', 62, { svg: /\sxmlns=/.test(open) ? m[0] : m[0].replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"') });
  }
  for (const [t] of src.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attr(t, 'rel').toLowerCase(); if (!/icon/.test(rel) || !attr(t, 'href')) continue;
    const px = parseInt(attr(t, 'sizes'), 10) || 0, svg = /svg/i.test(attr(t, 'type') + attr(t, 'href'));
    add(rel.includes('mask') ? 'mask icon' : rel.includes('apple') ? 'touch icon' : 'site icon', rel.includes('mask') ? 45 : svg ? 65 : rel.includes('apple') || px >= MIN ? 55 : 35, { url: attr(t, 'href') });
  }
  for (const [t] of src.matchAll(/<meta\b[^>]*og:image["'][^>]*>/gi)) if (/logo|icon/i.test(attr(t, 'content'))) add('share picture', 45, { url: attr(t, 'content') });
  add('touch icon', 30, { url: '/apple-touch-icon.png' }); add('favicon', 20, { url: '/favicon.ico' });
  return out.sort((a, b) => b.score - a.score);
}
const BADGE = /badge|travis-ci|appveyor|circleci|\?branch=|shields\.io|workflows|actions\/|trendshift|star-history|contrib\.rocks|codecov|discord/i;
export function readmeLogos(md, base, name) {
  return readmeAssets(md, base).filter(a => a.kind === 'image' && !BADGE.test(a.url + a.alt)).slice(0, 4)
    .map(a => ({ method: 'GitHub README', score: /logo|icon/i.test(a.url + a.alt) && !someoneElse(a.alt, name) ? 50 : 25, url: a.url.replace(/(github\.com\/[^/]+\/[^/]+)\/blob\//, '$1/raw/') }));
}
// Bing's image results carry each picture's own address and title; one that names neither the brand nor a logo is a guess
export const searchResults = (html, name) => [...String(html).matchAll(/\sm="(\{[^"]*\})"/g)].map(m => { try { return JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')); } catch { return {}; } })
  .filter(x => /^https?:/.test(x.murl || '') && norm(x.t + x.murl).includes(norm(name)) && /logo|icon/i.test(x.t + x.murl)).slice(0, 5).map((x, i) => ({ method: 'web image search', score: 15 - i, url: x.murl }));

// ---------- fetch ----------
// a well-known repo called that, or null
export async function findRepo(name, hint, json) {
  for (const q of hint ? [`${name} ${hint}`, name] : [name]) {
    const r = await json(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&per_page=8`), n = norm(name);
    const repo = ((r && r.items) || []).find(x => x.stargazers_count >= 5000 && (norm(x.name) === n || (n.length >= 6 && norm(x.name).startsWith(n))));
    if (repo) return repo;
  }
  return null;
}
export const siteOfRepo = repo => { const h = repo && repo.homepage; return h && !/github\.com|npmjs|pypi|crates\.io|discord|docs\.rs/i.test(h) ? (/^https?:/i.test(h) ? h : 'https://' + h) : null; };
export const readGithub = g => { const m = String(g || '').trim().match(/^(?:https?:\/\/(?:www\.)?github\.com\/)?@?([\w-]+)(?:\/([\w.-]+?))?(?:\.git)?\/?$/i); return m ? { owner: m[1], repo: m[2] || null } : null; };
export async function fetchLogo({ name, url, github, hint, dir }, io = {}) {
  io = { ...IO, ...io };
  const slug = slugOf(name); if (!slug) throw new Error('name: the brand or project');
  const json = async u => { try { return JSON.parse((await io.get(u, 'text')).body.toString('utf8')); } catch { return null; } };
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `.${slug}-${randomUUID()}`), tried = [], temps = [];
  let gh = readGithub(github), home = url ? (/^https?:\/\//i.test(url) ? url : 'https://' + url) : null, guess = false;

  // download, clean and measure one candidate; null when it is no logo
  async function take(c) {
    const f = `${tmp}-${temps.length}`; temps.push(f);
    try {
      const got = c.file ? { body: readFileSync(c.file), type: c.file.endsWith('.svg') ? 'image/svg+xml' : 'image/png' } : c.svg ? { body: Buffer.from(c.svg), type: 'image/svg+xml' } : await io.get(c.url, 'image');
      const svg = /svg/.test(got.type) || /^\s*(<\?xml|<svg|<!--)/i.test(got.body.subarray(0, 200).toString('utf8'));
      let m = null, score = c.score;
      if (svg) {
        writeFileSync(f + '.svg', got.body.toString('utf8').replace(/<script\b[\s\S]*?<\/script>/gi, ''));
        try { await io.raster(f + '.svg', f + '.raw.png'); m = await io.clean(f + '.raw.png', f + '.png'); } catch (e) { if (/empty picture|broken svg/.test(e.message)) throw e; m = null; } // no Chrome here: the SVG alone
        score += 15;
      } else {
        writeFileSync(f, got.body); m = await io.clean(f, f + '.png');
        if (m.placeholder) throw new Error('a placeholder picture');
        score += Math.min(10, Math.max(m.w, m.h) / 100) - (Math.max(m.w, m.h) < MIN ? 30 : 0) - (m.transparent ? 0 : 30);
      }
      if (m && Math.max(m.w / m.h, m.h / m.w) > 2.2) score -= 25; // the symbol before the wide wordmark
      return { ...c, f, svg, m, score, good: svg || (m.transparent && Math.max(m.w, m.h) >= MIN) };
    } catch (e) { tried.push({ url: c.url || 'inline svg', why: String(e.message).slice(0, 120) }); return null; }
  }
  const best = async list => (await Promise.all(list.slice(0, 6).map(take))).filter(Boolean).sort((a, b) => b.score - a.score);
  const site = async u => {
    if (/\.(svg|png|webp|jpe?g|ico)(\?|$)/i.test(u)) return best([{ method: 'the picture you gave', score: 100, url: u }]);
    try { const r = await io.get(u, 'text'); return await best(candidatesFrom(r.body.toString('utf8'), r.url || u, name)); } catch (e) { tried.push({ url: u, why: e.message }); return []; }
  };

  try {
    let repo = null;
    const verified = !gh && !home && marks.officialMark(name);
    if (verified) home = verified.source;
    if (!gh && !home) {
      // only a name: a well-known repo called that (small ones are often fan projects), then (below) the .com whose title says it
      guess = true;
      repo = await findRepo(name, hint, json); if (repo) gh = { owner: repo.owner.login, repo: repo.name };
    }
    if (gh && gh.repo && !home) { repo = repo || await json(`https://api.github.com/repos/${gh.owner}/${gh.repo}`); home = siteOfRepo(repo); }

    let found = verified ? await best([{ method: 'verified owner mark', score: 110, file: verified.file, url: verified.source }]) : home ? await site(home) : [];
    if (!found.some(c => c.good) && gh) {
      const list = [{ method: 'GitHub picture', score: 45, url: `https://github.com/${gh.owner}.png` }];
      if (gh.repo) { const base = `https://raw.githubusercontent.com/${gh.owner}/${gh.repo}/HEAD/`; try { list.push(...readmeLogos((await io.get(base + 'README.md', 'text')).body.toString('utf8'), base, name)); } catch {} }
      found.push(...await best(list));
    }
    if (!found.some(c => c.good) && guess) {
      const u = `https://${norm(name)}.com`;
      try { if (norm(((await io.get(u, 'text')).body.toString('utf8').match(/<title[^>]*>([^<]*)/i) || [])[1]).includes(norm(name))) { home = u; found.push(...await site(u)); } } catch {}
    }
    if (!verified && !found.some(c => c.good)) {
      guess = true;
      try { found.push(...await best(searchResults((await io.get(`https://www.bing.com/images/search?q=${encodeURIComponent(`${name} ${hint || ''} logo`)}&qft=+filterui:photo-transparent`, 'text')).body.toString('utf8'), name))); } catch (e) { tried.push({ url: 'image search', why: e.message }); }
    }
    // a wrong or tiny picture is worse than the stand-in
    const win = found.filter(c => c.good || (c.m && c.m.transparent && Math.max(c.m.w, c.m.h) >= 64)).sort((a, b) => b.good - a.good || b.score - a.score)[0];
    if (!win) return { found: false, name, message: missing(name), tried };
    const png = join(dir, slug + '.png'), svg = join(dir, slug + '.svg');
    for (const f of [png, svg]) rmSync(f, { force: true });
    if (win.m) renameSync(win.f + '.png', png);
    if (win.svg) renameSync(win.f + '.svg', svg);
    const meta = { found: true, name, slug, png: win.m ? png : null, svg: win.svg ? svg : null, source: win.url || home, page: home, github: gh ? [gh.owner, gh.repo].filter(Boolean).join('/') : null, method: win.method,
      width: win.m ? win.m.w : null, height: win.m ? win.m.h : null, tone: win.m ? win.m.tone : null, colour: win.m ? win.m.colour || null : null, sure: !guess, license: LICENSE,
      others: found.filter(c => c !== win && c.url).slice(0, 4).map(c => ({ url: c.url, method: c.method })), fetched: new Date().toISOString() };
    writeFileSync(join(dir, slug + '.json'), JSON.stringify(meta, null, 1) + '\n');
    return meta;
  } finally { for (const f of temps) for (const x of ['', '.svg', '.raw.png', '.png']) rmSync(f + x, { force: true }); }
}
