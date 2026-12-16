// A whole render on one large cloud machine: every step of it, not only the final picture. Studio runs this in place of the render's
// own steps when the person turned it on. The take goes up once and stays there by its content, so a second render of a video sends only what changed.
// In:  --name <job> --steps <file: [[script, args, env], ...]>, the job folder, the Studio folder's own code and libraries
// Out: the steps' output as they print it, the changed job files put back in place, one line in build/whole-render.json. When the
//      cloud cannot do it, the same steps run here, as before. Exit code: that of the first step that failed, else 0
// What never goes: keys, tokens, other videos, earlier reels, anything outside the Studio folder (then the render stays here).
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import backend from './backend.cjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '..', '..');
const slash = p => p.replace(/\\/g, '/'), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const PRICE = { cpu: 0.0473, gib: 0.008, egress: 0.04 }; // Modal's list prices, as kit/cloud/render-chunks.mjs has them

// Studio's own files a render can read. A folder that is not here does not go
const CODE = ['kit', 'effects', 'scenes', 'packs', 'looks', 'assets', 'library', 'video-ai-skills', 'broll-library', 'package.json', 'contract.json'];
const NOT = /(^|\/)(node_modules|\.venv|\.git|__pycache__|example|showcase|runtime)(\/|$)|^kit\/studio\/(web|public)\/|\.bak|\.(py[co]|log)$/;
const STATE = ['state.json', 'settings.json', 'effects-library.json', 'brands', 'motion']; // of jobs/.studio: never keys.json or agent.json
// files that hold keys by their usual names, wherever they are: keys.json, google_credentials.json, client_secret_1.json, service-account.json, id_rsa, .npmrc, x.key
export const SECRET = /(^|\/)(api[-_]?)?(keys?|tokens?)(\.(json|txt|ya?ml|toml|ini|cfg|csv|bak|enc))*$|(^|\/)[^/]*(credential|secret|service[-_]?account)[^/]*$|(^|\/)id_(rsa|dsa|ecdsa|ed25519)[^/]*$|(^|\/)\.(env|npmrc|netrc|pypirc|modal\.toml|git-credentials)|\.(pem|key|p12|pfx|jks|keystore|ppk)$/i;
// of the job folder: what every render makes again, and what only the review reads
const HEAVY = /^(versions|review|storyboard|\.media)\/|^build\/(ovl\w*|quick|fx|storyboard)\/|\.pieces\/|^reel-[^/]*\.build\/|^build\/base\.(mp4|sig)$|\.part$/;

export function walk(dir, at = dir) {
  let out = [];
  for (const e of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) {
    const f = join(dir, e.name);
    if (e.isDirectory()) { if (!NOT.test(slash(relative(ROOT, f)) + '/')) out = out.concat(walk(f, at)); } else if (e.isFile()) out.push(f);
  }
  return out;
}
const sha = async f => { const h = createHash('sha256'); await pipeline(createReadStream(f), h); return h.digest('hex'); };

// { small: [path], big: [path], empty: [path] } relative to the Studio folder, or a reason it cannot go
export function pick(root, name) {
  const job = join(root, 'jobs', name), rel = f => slash(relative(root, f)), code = [], mine = [], empty = [];
  for (const c of CODE) { const f = join(root, c); if (!existsSync(f)) continue; for (const x of statSync(f).isDirectory() ? walk(f) : [f]) if (!NOT.test(rel(x)) && !SECRET.test(rel(x))) code.push(rel(x)); }
  for (const s of STATE) { const f = join(root, 'jobs', '.studio', s); if (existsSync(f)) for (const x of statSync(f).isDirectory() ? walk(f) : [f]) if (!SECRET.test(rel(x))) mine.push(rel(x)); }
  for (const f of walk(job)) { const r = slash(relative(job, f)); if (HEAVY.test(r) || SECRET.test(r)) continue; (/^reel-[^/]+\.(mp4|mov)$/.test(r) ? empty : mine).push(rel(f)); }
  const cut = read(join(job, 'build', 'cut.json')); if (!cut) return { why: 'there is no draft to render' };
  for (const s of [...(cut.segs || []), ...(cut.inserts || []), ...Object.values(cut.sounds || {})]) {
    if (!s || !s.file || s.skip) continue;
    const f = resolve(job, 'build', s.file), r = rel(f);
    if (!existsSync(f)) return { why: 'a clip of this video is missing' };
    if (/^(\.\.|[a-z]:)/i.test(r)) return { why: 'a clip of this video is outside the Studio folder' };
    if (!mine.includes(r) && !code.includes(r)) mine.push(r);
  }
  if (cut.bed && /[\\/]/.test(cut.bed)) { const r = rel(resolve(job, 'build', cut.bed)); if (/^(\.\.|[a-z]:)/i.test(r)) return { why: 'the music is outside the Studio folder' }; if (!mine.includes(r)) mine.push(r); }
  return { code, mine, empty };
}

// is the whole render on? STUDIO_WHOLE_RENDER=on|off, else what the person chose in Settings (asked). Off unless asked, and only with Modal set up
export const ready = (env = process.env) => backend.pick('setup', env).name === 'modal';
export const on = (asked, env = process.env) => (env.STUDIO_WHOLE_RENDER ? env.STUDIO_WHOLE_RENDER === 'on' : asked === true) && ready(env);
// a render's steps as Studio runs them: from the reel on they go to the cloud as one step. What is before it (B-roll, repository media) reads
// this computer's libraries and stays here
export function steps(root, name, list, asked, env = process.env) {
  const i = list.findIndex(([s]) => s === 'kit/reel.cjs'); if (i < 0 || !on(asked, env)) return list;
  const f = join('jobs', name, 'build', 'whole-steps.json'); writeFileSync(join(root, f), JSON.stringify(list.slice(i)));
  return [...list.slice(0, i), ['kit/cloud/whole.mjs', ['--name', name, '--steps', f]]];
}

let child = null, stopped = false; // Cancel in Studio: what runs is told too, and nothing starts after it
const run = (cmd, args, opt) => new Promise(ok => { if (stopped) return ok(143); const p = child = spawn(cmd, args, { stdio: 'inherit', ...opt }); p.on('error', e => { console.error(e.message); ok(1); }); p.on('close', c => ok(c ?? 1)); });
export async function here(steps, root = ROOT) {
  for (const [script, args, env] of steps) { const c = await run(process.execPath, [join(root, script), ...args], { cwd: root, env: { ...process.env, ...(env || {}) } }); if (c) return c; }
  return 0;
}

// the cloud's answer put in place: every file checked by its content first, then moved, so a broken download changes nothing
export async function land(root, end, dir, known) {
  const from = new Map();
  for (const r of end.files) {
    const f = known.get(r.sha) || join(dir, r.sha);
    if (!/^jobs\/[^/]+\//.test(r.path) || r.path.includes('..')) throw Error('a file outside the job came back');
    if (!existsSync(f) || await sha(f) !== r.sha) throw Error('a file came back changed: ' + r.path);
    from.set(r, f);
  }
  for (const [r, f] of from) { const dst = join(root, r.path), tmp = dst + '.part'; mkdirSync(dirname(dst), { recursive: true }); copyFileSync(f, tmp); utimesSync(tmp, r.mtime, r.mtime); renameSync(tmp, dst); }
  for (const p of end.gone || []) if (/^jobs\/[^/]+\/build\//.test(p) && !p.includes('..')) rmSync(join(root, p), { force: true });
}

export async function cloud(root, name, steps, env = process.env) {
  const P = pick(root, name); if (P.why) return { why: P.why };
  const dir = mkdtempSync(join(tmpdir(), 'studio-whole-')), t = Date.now();
  try {
    const BIG = 1 << 20, size = f => statSync(join(root, f)).size, tars = [], files = [], known = new Map(), py = backend.python(env);
    for (const [k, list] of [['code', P.code], ['job', P.mine]]) {
      const small = list.filter(f => size(f) < BIG).sort(), mf = join(dir, k + '.txt'), tar = join(dir, k + '.tar.gz');
      writeFileSync(mf, small.join('\n'));
      if (await run(py, [join(HERE, 'whole_tar.py'), root, mf, tar])) return { why: 'the files could not be packed' };
      tars.push({ sha: await sha(tar), file: tar });
      for (const f of list.filter(x => size(x) >= BIG)) { const h = await sha(join(root, f)); known.set(h, join(root, f)); files.push({ path: f, sha: h, mtime: statSync(join(root, f)).mtimeMs / 1000, file: join(root, f) }); }
    }
    for (const f of P.empty) files.push({ path: f, empty: true });
    const id = createHash('sha1').update(dir + t).digest('hex').slice(0, 20), key = createHash('sha1').update(slash(root) + '\n' + name).digest('hex').slice(0, 20), jf = join(dir, 'job.json');
    writeFileSync(jf, JSON.stringify({ id, key, name, root, steps, tars, files }));
    console.log(`cloud: the whole render goes to one cloud machine (packed in ${((Date.now() - t) / 1000).toFixed(0)} s)`);
    if (await run(py, [join(HERE, 'whole_client.py'), jf], { env })) return { why: 'the cloud could not run it' };
    const end = read(jf + '.result.json'); if (!end) return { why: 'the cloud sent no answer' };
    await land(root, end, jf + '.out', known);
    const wall = (Date.now() - t) / 1000, usd = end.secs.all / 3600 * (end.cpu * PRICE.cpu + end.gib * PRICE.gib) + end.down_mb / 1024 * PRICE.egress;
    const line = { at: new Date().toISOString(), wall_s: +wall.toFixed(1), up_mb: end.up_mb, up_s: end.up_s, down_mb: end.down_mb, down_s: end.down_s, secs: end.secs, marks: end.marks, usd: +usd.toFixed(3) };
    appendFileSync(join(root, 'jobs', name, 'build', 'whole-render.jsonl'), JSON.stringify(line) + '\n');
    console.log(`cloud: the whole render took ${Math.floor(wall / 60)} min ${Math.round(wall % 60)} s (${end.up_s} s sending, ${end.secs.all} s in the cloud, ${end.down_s} s coming back), about $${line.usd.toFixed(2)}`);
    return { code: end.code };
  } catch (e) { return { why: e.message }; } finally { rmSync(dir, { recursive: true, force: true }); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opt = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? null : process.argv[i + 1]; }, name = opt('name'), steps = read(opt('steps'));
  process.on('SIGTERM', () => { stopped = true; if (child) child.kill('SIGTERM'); });
  if (!name || !Array.isArray(steps)) { console.error('usage: node kit/cloud/whole.mjs --name <job> --steps <file>'); process.exit(2); }
  const ready = backend.pick('setup'), r = ready.name === 'modal' ? await cloud(ROOT, name, steps) : { why: ready.why };
  if (stopped) process.exit(143);
  if (r.why) console.log(`cloud: this render is made on this computer, because ${r.why}`);
  process.exitCode = r.why ? await here(steps) : r.code;
}
