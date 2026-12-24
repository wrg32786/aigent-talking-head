// Run the real HyperFrames CLI on a composition the plugged-in AI wrote: store it, lint it, snapshot frames, render it
// on Modal (the hyperframes stage, kit/cloud/hyperframes_task.py) or on this computer, and turn a see-through render
// into a motion-track frame layer. Nothing here writes or changes a scene.
// In:  a folder of compositions (one project folder per name), the composition HTML and files, render options, env
// Out: { dir, notes } from compose, { written, licences, snippet } from addBlock (a registry block), the CLI's own JSON from
//      lint/check/snapshot, { file, where, ... } from render
import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import backend from '../cloud/backend.cjs';
import { dispatch } from '../cloud/stages.mjs';

const H = createRequire(import.meta.url)('./index.cjs');
const exec = promisify(execFile);
const FILE = /^(?:compositions|assets)\/(?:[A-Za-z0-9_][A-Za-z0-9._-]*\/)*[A-Za-z0-9_][A-Za-z0-9._-]*$/;
const TEXT = /\.(?:html|css|js|mjs|json|svg|txt|md)$/i;
const MAX = 512 * 1024;
// the ceilings, enforced here (the schema's numbers are only text): files and media per composition, the clip's length and frame size, the
// project sent to the cloud and a render that comes back. kit/cloud/hyperframes_task.py holds the cloud side to the same
export const LIMITS = { files: 40, assets: 40, asset: 200 << 20, allAssets: 500 << 20, seconds: 120, side: 3840, archive: 512 << 20, output: 1 << 30 };
// a scene loads nothing from the internet: GSAP at the skeleton's address is answered by the engine from its own copy, and the SVG
// namespace is a name, never fetched. Anything else goes in assets/ (Modal renders with the network closed)
// the dotLottie player (@lottiefiles/dotlottie-web 0.83.2, MIT; its dotlottie-player.wasm holds dotlottie-rs and ThorVG, both MIT) plays
// .lottie and Lottie .json files. Named at this address it is copied from the runtime (kit/hyperframes/lock) into assets/dotlottie-web/,
// like a GSAP plugin; a registry block that names it is still refused (blockRemote)
const LOTTIE = 'https://cdn.jsdelivr.net/npm/@lottiefiles/dotlottie-web@0.83.2/dist/';
const REMOTE = /(?:\bhttps?:|\b(?:src|href)\s*=\s*["']?|\burl\(\s*["']?|@import\s+["']?)\/\/[^\s"'`)<>]*/gi, LOCAL = ['https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/', LOTTIE];
// GSAP plugins the engine does not hold (it answers only these three from its own copy, hyperframes gsapVendor.ts) are copied
// from the runtime's gsap (kit/hyperframes/lock) into the project's assets/gsap/ with GSAP's notice, and the scene is pointed
// at the copy, so a render needs no network: SplitText, MorphSVGPlugin, DrawSVGPlugin and the rest of gsap@3.15.0's dist
const ENGINE_GSAP = new Set(['gsap.min.js', 'CustomEase.min.js', 'MotionPathPlugin.min.js']);
const GSAP_NOTICE = 'GSAP 3.15.0\nhttps://gsap.com\n\nCopyright GreenSock. All rights reserved.\nUsed under the GSAP Standard License: https://gsap.com/standard-license.\n';
export const gsapPlugins = texts => [...new Set(texts.flatMap(t => [...String(t ?? '').matchAll(/https:\/\/cdn\.jsdelivr\.net\/npm\/gsap@3\.15\.0\/dist\/([A-Za-z0-9]+(?:\.min)?\.js)/g)].map(m => m[1])))].filter(n => !ENGINE_GSAP.has(n)).sort();
// the plugins a scene's texts name, each checked to be in gsapDist, and a function pointing those texts at assets/gsap/
function gsapLocal(texts, gsapDist) {
  const plugins = gsapPlugins(texts);
  for (const n of plugins) if (!existsSync(join(gsapDist, n))) throw new Error('GSAP ' + n + ': gsap@3.15.0 has no such file here' + (existsSync(gsapDist) ? '' : '; npm run hyperframes:setup installs it'));
  return { plugins, local: t => plugins.reduce((x, n) => x.split('https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/' + n).join('assets/gsap/' + n), t) };
}
function putGsap(dir, plugins, gsapDist, written) {
  if (!plugins.length) return;
  mkdirSync(join(dir, 'assets', 'gsap'), { recursive: true });
  writeFileSync(join(dir, 'assets', 'gsap', 'GSAP-NOTICE.txt'), GSAP_NOTICE); written.push('assets/gsap/GSAP-NOTICE.txt');
  for (const n of plugins) { copyFileSync(join(gsapDist, n), join(dir, 'assets', 'gsap', n)); written.push('assets/gsap/' + n); }
}
// the dotLottie player's files a scene names, each checked to be in lottieDist. The player fetches its wasm from the internet unless the
// scene sets it, and Modal renders offline, so a scene that loads the player must name the wasm too (DotLottie.setWasmUrl)
function lottieLocal(texts, lottieDist) {
  const named = texts.flatMap(t => [...String(t ?? '').matchAll(/https:\/\/cdn\.jsdelivr\.net\/npm\/@lottiefiles\/dotlottie-web@0\.83\.2\/dist\/([^\s"'`)<>]*)/g)].map(m => m[1]));
  const bad = named.find(n => !/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(n));   // one file of the package: no folder, no "." or ".." step
  if (bad !== undefined) throw new Error('dotLottie: "' + bad + '" is not a file of the player. Name one file at ' + LOTTIE + ', such as index.js or dotlottie-player.wasm.');
  const names = [...new Set(named)].sort();
  if (names.length && !texts.some(t => /setWasmUrl\(\s*(["'`])https:\/\/cdn\.jsdelivr\.net\/npm\/@lottiefiles\/dotlottie-web@0\.83\.2\/dist\/dotlottie-player\.wasm\1\s*\)/.test(String(t ?? '')))) throw new Error('dotLottie: the player fetches its wasm from the internet unless the scene sets it, and renders run offline. Call DotLottie.setWasmUrl("' + LOTTIE + 'dotlottie-player.wasm") before new DotLottie(...); Studio points both at its own copies.');
  for (const n of names) if (!existsSync(join(lottieDist, n))) throw new Error('dotLottie ' + n + ': @lottiefiles/dotlottie-web@0.83.2 has no such file here' + (existsSync(lottieDist) ? '' : '; npm run hyperframes:setup installs it'));
  return { names, local: t => names.length ? String(t).split(LOTTIE).join('./assets/dotlottie-web/') : t };
}
function putLottie(dir, names, lottieDist, written) {
  if (!names.length) return;
  mkdirSync(join(dir, 'assets', 'dotlottie-web'), { recursive: true });
  copyFileSync(join(lottieDist, '..', 'LICENSE'), join(dir, 'assets', 'dotlottie-web', 'LICENSE')); written.push('assets/dotlottie-web/LICENSE');
  writeFileSync(join(dir, 'assets', 'dotlottie-web', 'NOTICE.txt'), '@lottiefiles/dotlottie-web 0.83.2, Copyright (c) 2023 LottieFiles.com.\ndotlottie-player.wasm is built from dotlottie-rs (Copyright (c) 2024 LottieFiles.com) and ThorVG (Copyright (c) 2020 - 2026 ThorVG Project).\nAll three are under the MIT License, whose text is in LICENSE beside this file.\n');
  written.push('assets/dotlottie-web/NOTICE.txt');
  for (const n of names) { copyFileSync(join(lottieDist, n), join(dir, 'assets', 'dotlottie-web', n)); written.push('assets/dotlottie-web/' + n); }
}
// a Lottie animation copied in (a .lottie, or a .json with layers and a frame rate) must say where it came from and its licence; the
// line goes into the composition's blocks.json, which travels with its files
const isLottie = (to, from) => /\.lottie$/i.test(to) || (/\.json$/i.test(to) && (() => { try { const j = JSON.parse(readFileSync(from, 'utf8')); return Array.isArray(j?.layers) && typeof j.fr === 'number'; } catch { return false; } })());
const remote = text => (String(text).match(REMOTE) || []).map(u => u.replace(/^(?:src|href)\s*=\s*["']?|^url\(\s*["']?|^@import\s+["']?/i, '')).find(u => !LOCAL.some(l => u.startsWith(l)) && !NS.has(u));
// the root element's length in seconds and its size, read off the HTML
const rootNumber = (html, attr) => { const m = new RegExp('\\b' + attr + '\\s*=\\s*["\']?([0-9.]+)').exec(html); return m ? +m[1] : 0; };

// the CLI's environment: no usage reports, update checks or skill installs from inside Studio unless the person set them
export const quiet = env => ({ HYPERFRAMES_NO_TELEMETRY: '1', HYPERFRAMES_NO_UPDATE_CHECK: '1', HYPERFRAMES_SKIP_SKILLS: '1', ...env });

function projectDir(root, name) {
  if (!H.okName(name)) throw new Error('name: lower case letters, digits and dashes, up to 48 (such as "offer-intro")');
  return join(root, name);
}

// an asset is copied only from where Studio already takes this video's media (media: folders or files, from kit/mcp.mjs), judged by
// where the file really is, so a .. or a link inside those places cannot reach past them
const real = p => { try { return realpathSync.native(p); } catch { return null; } };
const fold = p => (['win32', 'darwin'].includes(process.platform) ? p.toLowerCase() : p);
const within = (file, media) => { const f = real(file); return !!f && media.some(m => { const r = real(m); return !!r && (fold(f) === fold(r) || fold(f).startsWith(fold(r).replace(/[\\/]+$/, '') + sep)); }); };

// write one composition: index.html plus any sub-compositions and text files, and copies of local media into assets/
export function compose(root, { name, html, files = [], assets = [] }, { media = [], gsapDist = join(H.RUNTIME, 'node_modules', 'gsap', 'dist'), lottieDist = join(H.RUNTIME, 'node_modules', '@lottiefiles', 'dotlottie-web', 'dist') } = {}) {
  const dir = projectDir(root, name);
  if (typeof html !== 'string' || !html.trim()) throw new Error('html: the root composition (index.html) as text');
  if (Buffer.byteLength(html) > MAX) throw new Error('html: 512 KB at most; put media in assets');
  if (files.length > LIMITS.files || assets.length > LIMITS.assets) throw new Error('files and assets: ' + LIMITS.files + ' of each at most');
  for (const [where, text] of [['index.html', html], ...files.map(f => [f?.path, f?.text])]) { const u = remote(text); if (u) throw new Error(where + ': ' + u + ' is on the internet, and a scene loads nothing from there. Put it in assets/ (hyperframes_compose assets); GSAP is the skeleton\'s script, which the engine serves itself.'); }
  for (const f of files) {
    if (!FILE.test(String(f?.path)) || !TEXT.test(f.path)) throw new Error('files: each path sits under compositions/ or assets/ and is a text file (.html .css .js .json .svg), such as compositions/intro.html');
    if (typeof f.text !== 'string' || Buffer.byteLength(f.text) > MAX) throw new Error('files: ' + f.path + ' needs text, 512 KB at most');
  }
  for (const a of assets) {
    if (!FILE.test(String(a?.to)) || !String(a.to).startsWith('assets/')) throw new Error('assets: each to is a path under assets/, such as assets/logo.png');
    const from = resolve(String(a.from || ''));
    if (!a.from || !existsSync(from) || !statSync(from).isFile()) throw new Error('assets: no such file ' + a.from);
    if (!within(from, media)) throw new Error('assets: ' + a.from + ' is not this video\'s media. Copy only from its footage, its job folder, the Vault, brand logos or the kit\'s fonts, music and sounds.');
    if (statSync(from).size > LIMITS.asset) throw new Error('assets: ' + a.from + ' is over ' + (LIMITS.asset >> 20) + ' MB');
    if (isLottie(a.to, from) && !(typeof a.licence === 'string' && a.licence.trim() && a.licence.length <= 300)) throw new Error('assets: ' + a.to + ' is a Lottie animation; give its licence: where it came from and under what terms (such as "LottieFiles, Lottie Simple License, by <creator>, <link>" or "made by us"), 300 characters at most');
  }
  if (assets.reduce((n, a) => n + statSync(resolve(String(a.from))).size, 0) > LIMITS.allAssets) throw new Error('assets: ' + (LIMITS.allAssets >> 20) + ' MB in all at most');
  const texts = [html, ...files.map(f => f.text)], { plugins, local: gsapAt } = gsapLocal(texts, gsapDist), lottie = lottieLocal(texts, lottieDist), local = t => lottie.local(gsapAt(t));
  mkdirSync(dir, { recursive: true });
  const written = ['index.html'];
  writeFileSync(join(dir, 'index.html'), local(html));
  for (const f of files) { mkdirSync(dirname(join(dir, f.path)), { recursive: true }); writeFileSync(join(dir, f.path), local(f.text)); written.push(f.path); }
  putGsap(dir, plugins, gsapDist, written);
  putLottie(dir, lottie.names, lottieDist, written);
  for (const a of assets) { mkdirSync(dirname(join(dir, a.to)), { recursive: true }); copyFileSync(resolve(a.from), join(dir, a.to)); written.push(a.to); }
  const animations = Object.fromEntries(assets.filter(a => typeof a.licence === 'string' && a.licence.trim()).map(a => [a.to, a.licence.trim()]));
  if (Object.keys(animations).length) { const record = join(dir, 'blocks.json'), all = existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')) : {}; all.animations = { ...all.animations, ...animations }; writeFileSync(record, JSON.stringify(all, null, 1) + '\n'); written.push('blocks.json'); }
  return { name, dir, written, notes: H.contractNotes(html), credit: H.credit(name), source: 'hyperframes:' + name };
}

export function list(root) {
  try { return readdirSync(root).filter(n => H.okName(n) && existsSync(join(root, n, 'index.html'))).sort(); } catch { return []; }
}

// read one text file of a composition back, a window of lines at a time, so the agent changes what is there instead of pasting it
// in again (the chat cut long pastes, 12-17). Only the composition's own text files, judged by where the file really is
export const READ = { lines: 400, most: 2000, chars: 100000 };
const readable = f => f === 'index.html' || f === 'blocks.json' || (FILE.test(f) && TEXT.test(f));
export function readText(root, name, { file = 'index.html', offset = 1, limit = READ.lines } = {}) {
  const dir = needDir(root, name), files = walk(dir).filter(readable).sort();
  if (!readable(String(file))) throw new Error('file: index.html, blocks.json or a text file under compositions/ or assets/ (.html .css .js .json .svg .txt .md), such as compositions/intro.html');
  if (!Number.isInteger(offset) || offset < 1) throw new Error('offset: the first line to read, 1 or more');
  if (!Number.isInteger(limit) || limit < 1 || limit > READ.most) throw new Error('limit: lines to read, 1 to ' + READ.most);
  const at = join(dir, file);
  if (!existsSync(at) || !within(at, [dir]) || !statSync(at).isFile()) throw new Error('No ' + file + ' in "' + name + '". Its text files: ' + files.join(', '));
  const all = readFileSync(at, 'utf8').split(/\r?\n/), out = { name, file, lines: all.length, offset };
  let i = offset - 1, size = 0;
  const take = [];
  for (; i < all.length && take.length < limit; i++) { size += all[i].length + 1; if (size > READ.chars + 1) break; take.push(all[i]); }
  if (!take.length && i < all.length) { take.push(all[i].slice(0, READ.chars)); out.cut = 'line ' + (i + 1) + ' is longer than ' + READ.chars + ' characters; this is its start'; i++; }
  return { ...out, text: take.join('\n'), ...(i < all.length ? { next_offset: i + 1 } : {}), files };
}

// one CLI call; the CLI's JSON comes back parsed when it printed some
export async function cli(args, { cwd, env = process.env, timeout = 600e3 } = {}) {
  const st = H.status(env);
  if (!st.installed) throw Object.assign(new Error(st.fix), { code: 501 });
  const [cmd, pre] = st.node ? [process.execPath, [st.bin]] : [st.bin, []];
  let out;
  try { out = await exec(cmd, [...pre, ...args], { cwd, env: quiet(env), timeout, maxBuffer: 32 << 20 }); } // no shell, ever (index.cjs findBin runs a .cmd shim's own script with node)
  catch (e) { out = { stdout: String(e.stdout || ''), stderr: String(e.stderr || ''), failed: e.killed ? 'timed out' : 'exit ' + (e.code ?? '?') }; }
  const text = String(out.stdout || '').trim();
  let json = null;
  try { json = JSON.parse(text.slice(text.indexOf('{'))); } catch {}
  return { json, stdout: text.slice(-4000), stderr: String(out.stderr || '').trim().slice(-4000), failed: out.failed || null };
}

export const needDir = (root, name) => { const dir = projectDir(root, name); if (!existsSync(join(dir, 'index.html'))) throw new Error('No HyperFrames composition called "' + name + '". Write it with hyperframes_compose first.'); return dir; };

// A ready-made block or component from the official HyperFrames registry, at the CLI's own version (never a mirror), added to a
// composition: installed by the CLI into a scratch project first, then taken only when nothing in it loads from the internet and
// every licence file it brings is clearly permissive (fonts and models must bring one); the block's own code is the registry's
// Apache-2.0. Its files are copied in, GSAP plugins it names go to assets/gsap/, and its licences are recorded in blocks.json.
export const REGISTRY = 'https://raw.githubusercontent.com/heygen-com/hyperframes/v' + H.PIN.version + '/registry';
const PERMISSIVE = [['MIT', /Permission is hereby granted, free of charge/i], ['Apache-2.0', /Apache License,?\s+Version 2\.0/i],
  ['BSD', /Redistribution and use in source and binary forms/i], ['ISC', /Permission to use, copy, modify, and(?:\/or)? distribute this software for any purpose/i],
  ['OFL-1.1', /SIL OPEN FONT LICEN[CS]E/i], ['CC0-1.0', /\bCC0\b|Creative Commons Zero/i], ['GSAP Standard License', /gsap\.com\/standard-license/i]];
const LICENCE = /licen[cs]e|notice|copying|(?:^|[-_.])ofl(?:[-_.]|$)|third-party/i, LOADED = /\.(?:html|css|js|mjs|svg)$/i;
// fonts, models, pictures, video and sound: each must have a licence file that covers it, beside it in its folder: one named
// for it (inter-LICENSE.txt for inter-*.woff2, Geist-OFL.txt for Geist-Bold.ttf) or a plain LICENSE, NOTICE or COPYING
const NEEDS = /\.(?:ttf|otf|woff2?|glb|gltf|fbx|obj|usdz|png|jpe?g|webp|gif|avif|bmp|tiff?|mp4|webm|mov|m4v|mkv|m4a|mp3|wav|aac|ogg|oga|flac|opus)$/i;
const covers = (lic, asset) => { const stem = basename(lic).replace(/[-_.]?(?:licen[cs]e|notice|copying|ofl|third-party).*$/i, '').toLowerCase();
  return dirname(lic) === dirname(asset) && (!stem || basename(asset).toLowerCase().startsWith(stem)); };
// exact namespace names a block may write in an attribute (xmlns="..."): names, never fetched
const NS = new Set(['2000/svg', '1999/xlink', '1999/xhtml', '1998/Math/MathML', 'XML/1998/namespace'].flatMap(p => ['http://www.w3.org/' + p, 'https://www.w3.org/' + p]));
// in a block, an address counts as a load where code or markup can load it: quoted, in parentheses, or after src=, href=, url(
// or @import; a link in a comment (a spec, an issue) names a page and is not one. Scenes the AI writes keep the stricter rule
const LOADS = /(?:["'`(]\s*|\b(?:src|href)\s*=\s*["']?|\burl\(\s*["']?|@import\s+["']?)(?:https?:)?\/\/[^\s"'`)<>/]+[^\s"'`)<>]*/gi;
const blockRemote = text => (String(text).match(LOADS) || []).map(u => u.replace(/^(?:["'`(]\s*|(?:src|href)\s*=\s*["']?|url\(\s*["']?|@import\s+["']?)/i, '')).find(u => !u.startsWith(LOCAL[0]) && !NS.has(u));
const walk = (d, p = '') => readdirSync(join(d, p), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d, p + e.name + '/') : [p + e.name]);

// the registry item's own licence field, read from the same registry (null when it has none or cannot be read)
async function itemLicence(typeDir, block) {
  try { const r = await fetch(REGISTRY + '/' + typeDir + '/' + block + '/registry-item.json', { signal: AbortSignal.timeout(15e3) }); return r.ok ? ((await r.json()).license ?? null) : null; } catch { return null; }
}

export async function addBlock(root, name, block, { env, gsapDist = join(H.RUNTIME, 'node_modules', 'gsap', 'dist'), licenceOf = itemLicence } = {}) {
  const dir = needDir(root, name);
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(String(block))) throw new Error('block: a registry name, lower case letters, digits and dashes (such as "grain-overlay")');
  const stage = mkdtempSync(join(tmpdir(), 'hf-add-'));
  try {
    writeFileSync(join(stage, 'hyperframes.json'), JSON.stringify({ registry: REGISTRY }, null, 2));
    const r = await cli(['add', block, '--dir', stage, '--json', '--no-clipboard'], { cwd: stage, env, timeout: 120e3 });
    if (r.failed || r.json?.ok !== true || r.json.name !== block) throw new Error('hyperframes add ' + block + ' did not install it (' + (r.failed || 'no result') + '): ' + String(r.json?.error || r.stderr || r.stdout).slice(-600));
    const files = walk(stage).filter(f => f !== 'hyperframes.json' && f !== 'hyperframes.lock.json');   // the scratch project's own records
    if (!files.length || files.length > LIMITS.files + LIMITS.assets) throw new Error(block + ': ' + files.length + ' files, so Studio does not take it');
    if (files.includes('index.html')) throw new Error(block + ': it would replace the composition\'s index.html');
    // a block that names another GSAP 3 on jsDelivr (most name 3.14.2) gets the engine's own 3.15.0, which the engine serves itself
    const seen = new Set(), engineGsap = t => t.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/gsap@(3(?:\.\d+){0,2})\/dist\//g, (m, v) => (seen.add(v), LOCAL[0]));
    const texts = files.filter(f => LOADED.test(f)).map(f => [f, engineGsap(readFileSync(join(stage, f), 'utf8'))]), text = Object.fromEntries(texts);
    for (const [f, t] of texts) { const u = blockRemote(t); if (u) throw new Error(block + ': ' + f + ' loads ' + u + ' from the internet, so Studio does not take it'); }
    const licences = files.filter(f => LICENCE.test(basename(f))).map(f => ({ file: f, licence: (PERMISSIVE.find(([, re]) => re.test(readFileSync(join(stage, f), 'utf8'))) || [null])[0] }));
    const unclear = licences.filter(l => !l.licence).map(l => l.file);
    if (unclear.length) throw new Error(block + ': no clear permissive licence in ' + unclear.join(', ') + ', so Studio does not take it');
    const bare = files.filter(f => NEEDS.test(f) && !licences.some(l => covers(l.file, f)));
    if (bare.length) throw new Error(block + ': no licence file covers ' + bare.slice(0, 5).join(', ') + (bare.length > 5 ? ' and ' + (bare.length - 5) + ' more' : '') + ', so Studio does not take it');
    const { plugins, local } = gsapLocal(texts.map(([, t]) => t), gsapDist);
    // every file as it will be written, then a collision check before anything is written: never over a file of the person's
    const bytes = Object.fromEntries(files.map(f => [f, LOADED.test(f) ? Buffer.from(local(text[f])) : readFileSync(join(stage, f))]));
    const clash = files.filter(f => existsSync(join(dir, f)) && !readFileSync(join(dir, f)).equals(bytes[f]));
    if (clash.length) throw new Error(block + ': ' + clash.join(', ') + ' already in the composition and different, so nothing was written (rename or remove yours first)');
    const written = [];
    for (const f of files) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), bytes[f]); written.push(f); }
    putGsap(dir, plugins, gsapDist, written);
    const record = join(dir, 'blocks.json'), all = existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')) : {};
    seen.delete('3.15.0');
    all[block] = { registry: REGISTRY, registryLicence: await licenceOf(r.json.typeDir || 'blocks', block) ?? 'not stated in the registry item', code: 'Apache-2.0 (the HyperFrames registry)', licences, files: written, ...(seen.size ? { gsap: [...seen].sort().join(', ') + ' named; the engine\'s 3.15.0 serves it' } : {}) };
    writeFileSync(record, JSON.stringify(all, null, 1) + '\n');
    return { name, block, written, licences: [{ file: '(the block\'s code)', licence: 'Apache-2.0' }, ...licences], installed: r.json.installed, snippet: r.json.snippet,
      warnings: r.json.warnings || [], source: REGISTRY, next: 'Mount it from index.html as the snippet shows (data-composition-id must match the block\'s own id), then run hyperframes_check.' };
  } finally { rmSync(stage, { recursive: true, force: true }); }
}

// lint by default; full runs the CLI's whole check (lint, runtime, layout, motion and contrast in headless Chrome)
export async function check(root, name, { full = false, env } = {}) {
  const dir = needDir(root, name);
  const r = await cli(full ? ['check', dir, '--json', '--no-cache'] : ['lint', dir, '--json'], { cwd: dir, env });
  if (!r.json) throw new Error('hyperframes ' + (full ? 'check' : 'lint') + ' gave no result (' + (r.failed || 'no JSON') + '): ' + (r.stderr || r.stdout).slice(-600));
  return r.json;
}

// the CLI flags for stills, checked first: tool input reaches the engine only as numbers in range
export function stillsArgs({ at, frames } = {}) {
  if (at != null && !(Array.isArray(at) && at.length <= 24 && at.every(t => typeof t === 'number' && Number.isFinite(t) && t >= 0))) throw new Error('at: up to 24 seconds, each a number from 0');
  if (frames != null && !(Number.isInteger(frames) && frames >= 1 && frames <= 24)) throw new Error('frames: a whole number from 1 to 24');
  return at?.length ? ['--at', at.map(t => +t.toFixed(3)).join(','), '--no-end'] : ['--frames', String(frames || 5)];
}

// stills of the composition at chosen seconds (or evenly spaced), written as PNGs to Read before rendering
export async function snapshot(root, name, { at, frames, env } = {}) {
  const flags = stillsArgs({ at, frames }), dir = needDir(root, name), out = join(root, '.snapshots', name);
  const r = await cli(['snapshot', dir, '--json', '-o', out, ...flags], { cwd: dir, env, timeout: 300e3 });
  if (r.failed || !r.json) throw new Error('hyperframes snapshot failed (' + (r.failed || 'no JSON') + '): ' + (r.stderr || r.stdout).slice(-600));
  const pngs = existsSync(out) ? readdirSync(out).filter(f => f.endsWith('.png') || f.endsWith('.jpg')).sort().map(f => join(out, f)) : [];
  return { dir: out, files: pngs, result: r.json };
}

// the project as one tar.gz for the cloud stage, without earlier renders or the CLI's own scratch folder
export async function pack(dir, file) {
  await exec('tar', ['-czf', relative(dir, file), '--exclude=./renders', '--exclude=./.hyperframes', '.'], { cwd: dir, timeout: 120e3 }); // relative: GNU tar reads C:\ as a remote host
  if (statSync(file).size > LIMITS.archive) { rmSync(file, { force: true }); throw new Error('The composition is over ' + (LIMITS.archive >> 20) + ' MB packed: use smaller media.'); }
  return file;
}

async function seconds(file) {
  try { const { stdout } = await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { timeout: 10e3 }); return +(+stdout.trim()).toFixed(2) || null; } catch { return null; }
}

// The shots one frame long: two cuts a frame apart. An edge one frame off the cut it meets shows one frame of the shot under it (an insert
// that ends at 28.88 over a base cut at 28.895, at 25 fps, flashes the presenter). One low-resolution pass; null when it cannot be read.
// Each frame's change is its mean difference from the frame before, Y + U + V (a cut reads 60 to 400 at 160 px wide, a moving shot under 10).
// Not ffmpeg's scene score: it scores a cut against the change before it, so two equal cuts in a row read as one.
// edges: the seconds where this composition's clips start and end. Only a pair of cuts with one of them on an edge counts: a fast wipe or a
// title leaving also changes two frames in a row (five such in the $9 VSL v5, against its three real flashes, all on an edge).
const CUT = 20;
// the seconds where a page's clips start and end, a sub-composition's (data-composition-src) moved by its own data-start
export function clipEdges(dir, html, at = 0, depth = 0) {
  return [...html.matchAll(/<[^>]*\bdata-start="[^>]*>/g)].flatMap(([tag]) => {
    const a = +(tag.match(/\bdata-start="([\d.]+)"/) || [])[1], b = +(tag.match(/\bdata-duration="([\d.]+)"/) || [])[1], src = (tag.match(/\bdata-composition-src="([^"]+)"/) || [])[1];
    if (!Number.isFinite(a)) return [];
    let sub = [];
    if (src && depth < 3 && resolve(dir, src).startsWith(resolve(dir) + sep)) try { sub = clipEdges(dir, readFileSync(join(dir, src), 'utf8'), at + a, depth + 1); } catch { /* missing, a folder: no edges, and the finished render stands */ }
    return [at + a, ...(Number.isFinite(b) ? [at + a + b] : []), ...sub];
  });
}
export async function oneFrameShots(file, edges = null) {
  try {
    const [n, d] = (await exec('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', file], { timeout: 10e3 })).stdout.trim().split('/').map(Number), fps = n / (d || 1);
    const { stderr } = await exec('ffmpeg', ['-hide_banner', '-nostats', '-threads', '2', '-i', file, '-an', '-vf', 'scale=160:-2,tblend=all_mode=difference,signalstats,metadata=print', '-f', 'null', '-'], { timeout: 300e3, maxBuffer: 1 << 28 });
    const cut = new Set(); let f = null, sum = 0;
    for (const m of stderr.matchAll(/pts_time:([\d.]+)|signalstats\.[YUV]AVG=([\d.]+)/g)) {
      if (m[1] != null) { if (f != null && sum > CUT) cut.add(f); f = Math.round(+m[1] * fps); sum = 0; } else sum += +m[2];
    }
    if (f != null && sum > CUT) cut.add(f);
    // a frame that differs from the one before and the one after, inside a run of frames that do not: a whip pan or a strobe is a run
    const on = edges && new Set(edges.map(t => Math.ceil(t * fps - 1e-6))); // the first frame a clip shows, or the first after it ends
    return [...cut].sort((a, b) => a - b).filter(k => cut.has(k + 1) && !cut.has(k - 1) && !cut.has(k + 2) && (!on || on.has(k) || on.has(k + 1))).map(frame => ({ frame, at: +(frame / fps).toFixed(3) }));
  } catch { return null; }
}

async function renderHere(dir, file, args, env) {
  // Keep the local browser pool bounded on Windows while the editor is also open.
  const pool = process.platform === 'win32' ? ['--workers', '2'] : [];
  const r = await cli(['render', dir, '-o', file, ...args, ...pool, '--json', '--quiet'], { cwd: dir, env, timeout: 1800e3 });
  if (r.failed || !existsSync(file) || !statSync(file).size) {
    const why = r.json?.error?.message || r.json?.message || r.stderr || r.stdout;
    throw new Error('hyperframes render failed on this computer (' + (r.failed || 'no file') + '): ' + String(why).slice(-800));
  }
}

// where: auto follows Studio's cloud choice (Modal when it is set up), modal or remote insist on that worker, local runs here
export async function render(root, name, opts = {}, { where = 'auto', env = process.env, send = dispatch, pick = backend.pick } = {}) {
  const dir = needDir(root, name), { format, ext, args } = H.renderArgs(opts), html = readFileSync(join(dir, 'index.html'), 'utf8');
  if (rootNumber(html, 'data-duration') > LIMITS.seconds) throw new Error('data-duration: ' + LIMITS.seconds + ' seconds at most');
  if (rootNumber(html, 'data-width') > LIMITS.side || rootNumber(html, 'data-height') > LIMITS.side) throw new Error('data-width and data-height: ' + LIMITS.side + ' at most');
  if (!['auto', 'modal', 'remote', 'local'].includes(where)) throw new Error('where must be auto, modal, remote or local');
  const id = createHash('sha256').update(JSON.stringify([args, readFileSync(join(dir, 'index.html'))])).digest('hex').slice(0, 10);
  const outDir = join(root, 'renders'); mkdirSync(outDir, { recursive: true });
  const file = join(outDir, name + '-' + id + ext);
  const choice = where === 'auto' ? pick('hyperframes', env).name : where;
  let ran = choice, fallback = null;
  if (choice === 'modal' || choice === 'remote') {
    const temp = mkdtempSync(join(outDir, '.hf-'));
    try {
      const part = join(temp, 'out' + ext);
      await send('hyperframes', choice, await pack(dir, join(temp, 'project.tar.gz')), part, { format, args }, env);
      if (!existsSync(part) || !statSync(part).size) throw new Error('The ' + choice + ' hyperframes stage returned an empty file');
      renameSync(part, file);
    } catch (e) {
      const why = (choice === 'modal' ? 'Modal' : 'The rented box') + ' did not render it (' + String(e.message || e).slice(0, 300) + '). If the hyperframes stage is new, redeploy it with npm run cloud:setup.';
      if (where !== 'auto' || !H.status(env).installed) throw new Error(why + (where === 'auto' ? ' ' + H.status(env).fix : ''));
      fallback = why; ran = 'local';
    } finally { rmSync(temp, { recursive: true, force: true }); }
  } else if (!H.status(env).installed) throw Object.assign(new Error(H.status(env).fix), { code: 501 });
  if (ran === 'local') await renderHere(dir, file, args, env);
  if (statSync(file).size > LIMITS.output) { rmSync(file, { force: true }); throw new Error('The render is over ' + (LIMITS.output >> 20) + ' MB: render it shorter, smaller or as mp4.'); }
  const flashes = H.FORMATS[format].alpha ? null : await oneFrameShots(file, clipEdges(dir, html)); // a see-through overlay has no cuts of its own to read
  return { file, where: ran, format, alpha: H.FORMATS[format].alpha, seconds: await seconds(file), ...(fallback ? { fallback } : {}), credit: H.credit(name), source: 'hyperframes:' + name,
    ...(flashes && flashes.length ? { oneFrameShots: flashes, warning: 'One-frame shot at ' + flashes.map(s => s.at + ' s (frame ' + s.frame + ')').join(', ') + ': a clip edge is one frame off the cut it meets, so one frame of the shot under it shows. Put both edges on the same frame, ceil(t x fps) / fps, and render again.' } : {}) };
}

// a see-through render (ProRes 4444 .mov) as the numbered PNG frames a motion-track scene layer reads
export async function toFrames(video, out, { fps, by = 'hyperframes' } = {}) {
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  await exec('ffmpeg', ['-v', 'error', '-y', '-i', video, ...(fps ? ['-vf', 'fps=' + fps] : []), '-pix_fmt', 'rgba', join(out, '%04d.png')], { timeout: 600e3 });
  const { stdout } = await exec('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'json', video], { timeout: 10e3 });
  const s = JSON.parse(stdout).streams[0], [n, d] = String(s.r_frame_rate).split('/').map(Number);
  const count = readdirSync(out).filter(f => f.endsWith('.png')).length, rate = fps || +(n / (d || 1)).toFixed(3);
  const meta = { by, version: H.PIN.version, count, fps: rate, w: s.width, h: s.height };
  writeFileSync(join(out, 'meta.json'), JSON.stringify(meta, null, 1));
  return meta;
}

// The person in a clip as a see-through .webm (VP9 with alpha) beside it, for words behind the head. HyperFrames' own pattern stacks the clip,
// the words, then this, both videos at the same data-start. The matte is kit/mask.py at the clip's own size: best is BiRefNet-portrait on every
// frame (on the cloud GPU when Studio's cloud is on), video is SAM 2.1 tracking with ViTMatte edges; the edge is decontaminated. It takes the
// place of shapes traced by hand around a head, which cannot follow a cap brim.
const KIT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export async function probeVideo(file) {
  const { stdout } = await exec('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate,nb_read_frames:stream_tags:format=duration', '-of', 'json', file], { timeout: 600e3 });
  const j = JSON.parse(stdout), s = j.streams[0], [n, d] = String(s.r_frame_rate).split('/').map(Number), tags = Object.fromEntries(Object.entries(s.tags || {}).map(([k, v]) => [k.toLowerCase(), v]));
  return { w: s.width, h: s.height, fps: n / (d || 1), frames: +s.nb_read_frames, seconds: +j.format.duration, alpha: tags.alpha_mode === '1' };
}
async function maskPy(src, tmp, { fps, seconds, quality, size, env }) {
  const py = env.FX_PYTHON || join(KIT_ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  // the cache must be on: the cloud matte lands in it before mask.py reads it; in the temp folder, as a minute of 1080p mattes is gigabytes.
  // MASK_SIZE: the clip's own size (mask.py works at 1080x1920 without it, so a 16:9 take would be matted squeezed)
  // STUDIO_CLOUD, the token file and a Python with modal said outright: an agent's MCP child can start with almost no environment, and
  // mask.py's cloud is off by default, so it once ran BiRefNet on this computer's CPU at about 25 s a frame
  const cloudPy = env.STUDIO_CLOUD_PYTHON || (backend.python(env) !== 'python3' ? backend.python(env) : null);
  if (!cloudPy || spawnSync(cloudPy, ['-c', 'import modal'], { stdio: 'ignore', timeout: 60e3 }).status !== 0) throw new Error('hyperframes_cutout needs a Python with the modal package for the cloud matte (STUDIO_CLOUD_PYTHON, as Studio\'s own server has it). Without one the matte would run on this computer\'s CPU, so it did not start.');
  const cloud = { STUDIO_CLOUD: 'modal', STUDIO_CLOUD_PYTHON: cloudPy, MODAL_CONFIG_PATH: env.MODAL_CONFIG_PATH || join(homedir(), '.modal.toml') };
  await exec(py, [join(KIT_ROOT, 'kit', 'mask.py'), src, 'mask.mkv', '--windows', '0-' + (seconds + 0.1).toFixed(2), '--fps', String(fps), '--model', quality,
    '--person', 'person.mkv', '--cache', join(tmp, 'maskcache')], { cwd: tmp, env: { ...env, ...cloud, PYTHONUTF8: '1', MASK_SIZE: size.join('x') }, timeout: 3600e3, maxBuffer: 1 << 26 });
}
export const clipSrc = (dir, name, clip) => {
  if (!FILE.test(String(clip)) || !clip.startsWith('assets/') || !/\.(?:mp4|mov|webm|mkv)$/i.test(clip) || /-cutout\.webm$/i.test(clip)) throw new Error('clip: a video in this composition\'s assets/, such as assets/p1.mp4');
  const src = join(dir, clip); if (!existsSync(src)) throw new Error('No ' + clip + ' in "' + name + '"');
  return src;
};
export const onCloud = (pick = backend.pick, env) => { const where = pick('matte', env); if (where.name !== 'modal') throw new Error('hyperframes_cutout mattes on the cloud GPU, and Studio\'s cloud is not on here (' + where.why + '). On this computer\'s CPU it is about 25 s a frame, so it did not start.'); };
export async function cutout(root, name, clip, { quality = 'best', env = process.env, matte = maskPy, pick = backend.pick } = {}) {
  const dir = needDir(root, name), src = clipSrc(dir, name, clip);
  if (!['best', 'video'].includes(quality)) throw new Error('quality: best or video');
  onCloud(pick, env);
  const file = clip.replace(/\.[^.]+$/, '') + '-cutout.webm', info = await probeVideo(src), tmp = mkdtempSync(join(root, '.cutout-'));
  let local = 0;
  try {
    await matte(src, tmp, { fps: info.fps, seconds: info.seconds, quality, size: [info.w - info.w % 2, info.h - info.h % 2], env });
    let made = null; try { made = JSON.parse(readFileSync(join(tmp, 'mask.json'), 'utf8')); } catch { /* a stand-in matte writes none */ }
    local = made ? info.frames - Math.min(info.frames, made.cloud?.matted ?? 0) - Math.min(info.frames, made.cloud?.cached ?? 0) : 0;
    const out = join(tmp, 'out.webm');
    await exec('ffmpeg', ['-v', 'error', '-y', '-i', join(tmp, 'person.mkv'), '-an', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', '-crf', '20', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', out], { timeout: 3600e3 });
    const got = await probeVideo(out);
    if (got.frames !== info.frames || got.w !== info.w || got.h !== info.h || !got.alpha) throw new Error(`The cutout came out ${got.w}x${got.h}, ${got.frames} frames${got.alpha ? '' : ', with no alpha'}; ${clip} is ${info.w}x${info.h}, ${info.frames} frames. Nothing was saved.`);
    if (statSync(out).size > LIMITS.asset) throw new Error('The cutout is over ' + (LIMITS.asset >> 20) + ' MB: cut the clip shorter first.');
    renameSync(out, join(dir, file));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  return { file, frames: info.frames, fps: +info.fps.toFixed(3), w: info.w, h: info.h, quality, ...(local > 0 ? { warning: local + ' frames were matted on this computer, not on the cloud GPU: the cloud did not answer for them.' } : {}),
    use: `In index.html: the clip, then the words, then <video class="clip" src="${file}" muted playsinline> with the clip's own data-start, data-duration and data-media-start, on a higher data-track-index. Never trace the person with clip-path shapes.` };
}
