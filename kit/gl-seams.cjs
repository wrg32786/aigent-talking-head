// gl-seams.cjs: a gl-transitions shader as the blend at a cut, drawn on this machine's GPU in the kit's headless Chrome
// (WebGL2). cut.json, per segment: "transition": "gl:CrossWarp" (any name in the gl-transitions catalog, any case), with
// "transitionDur" as for any transition. The package is gl-transitions, pinned to one version in package.json and its lock.
// In:  seam(): the segment's ffmpeg inputs and its filter lines up to the two sides of the blend ([p<i>] the shot before,
//      past the cut; [q<i>] this shot). Run as a script: two lossless clips of the same size and length, the shader's name,
//      the frame count and the output file.
// Out: <pieces>/<i>.gl.mkv, the blended frames (lossless H.264), or null with a note when there is no shader of that name or
//      licence, no WebGL2, only a software renderer, or any failure: the cut then plays the stock fade and the render goes on.
// Licences: a shader is used only when its catalog licence is MIT or BSD (2 or 3 clause); no licence or another one is
// refused. Its GLSL file goes to the GPU as shipped, author and licence lines included (THIRD_PARTY.md credits the set).
// The 2 shaders that need extra pictures are refused.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');

const LICENCES = new Set(['MIT', 'BSD 2 Clause', 'BSD 3 Clause']);
const PKG = () => path.dirname(require.resolve('gl-transitions/package.json'));
let CATALOG;   // the catalog, or null when the package is not installed on this machine (a worker without it)
const catalog = () => (CATALOG !== undefined ? CATALOG : (CATALOG = (() => { try { return JSON.parse(fs.readFileSync(path.join(PKG(), 'gl-transitions.json'), 'utf8')); } catch { return null; } })()));

// "gl:<Name>" -> null for a name that is not a gl one; undefined for one not in the catalog (a typo: the caller's loud
// unknown-transition error); else { t, why }: t the entry when this kit may draw it, why the reason when it may not
function lookup(name, list) {
  const m = /^gl:(.+)$/i.exec(String(name || ''));
  if (!m) return null;
  const all = list || catalog();
  if (!all) return { t: null, why: 'the gl-transitions package is not installed here' };
  const t = all.find(x => String(x.name).toLowerCase() === m[1].trim().toLowerCase());
  if (!t) return undefined;
  if (!LICENCES.has(t.license)) return { t: null, why: `its licence (${t.license || 'none given'}) is not MIT or BSD` };
  if ((t.textures || []).length) return { t: null, why: 'it needs extra pictures' };
  return { t, why: '' };
}
// the entry this kit may draw; null for a name that is not a gl one; undefined otherwise
const shader = (name, list) => { const l = lookup(name, list); return l === null ? null : (l && l.t) || undefined; };

// the blend for segment i: both sides (n frames each) to lossless files, the shader over them in a child process, its
// frames back. null (with a note) whenever it cannot: the caller then uses the stock xfade.
function seam({ tr, i, open, g, dir, skip }) {
  const n = Math.max(1, Math.round(tr.d * 24)), a = path.join(dir, `${i}.gl-a.mkv`), b = path.join(dir, `${i}.gl-b.mkv`), out = path.join(dir, `${i}.gl.mkv`);
  try {
    if (skip) throw new Error(`${skip} draws no gl seams`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...open, '-filter_complex', [...g, `[p${i}]trim=end_frame=${n},format=rgba[ga]`, `[q${i}]trim=end_frame=${n},format=rgba[gb]`].join(';'),
      '-map', '[ga]', '-c:v', 'ffv1', a, '-map', '[gb]', '-c:v', 'ffv1', b], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 120000 });
    execFileSync(process.execPath, [__filename, a, b, tr.gl.name, String(n), out], { stdio: ['ignore', 'inherit', 'pipe'], timeout: 180000 });
    return { file: out, n };
  } catch (e) {
    const why = String((e.stderr && e.stderr.length ? e.stderr : e.message) || e).trim().split('\n').pop();
    console.warn(`note: the ${tr.gl.name} blend was not drawn on this machine's GPU (${why}); this cut plays the stock fade`);
    return null;
  } finally { for (const f of [a, b]) fs.rmSync(f, { force: true }); }
}

// ---------- the child: Chrome draws the frames ----------
const probe = f => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim().split(',').map(Number);

// one RGBA frame at a time from a clip, so a seam never sits in memory whole
function frames(file, W, H) {
  const proc = spawn('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']), s = proc.stdout, size = W * H * 4, chunks = [];
  let have = 0, ended = false, wake = null;
  const poke = () => { if (wake) { const w = wake; wake = null; w(); } };
  s.on('data', d => { chunks.push(d); have += d.length; if (have >= 2 * size) s.pause(); poke(); });   // at most 2 frames wait here
  s.on('end', () => { ended = true; poke(); });
  const next = async () => {   // each frame is copied once from the chunks it came in (a copy of everything per chunk was quadratic)
    while (have < size && !ended) await new Promise(r => (wake = r));
    if (have < size) return null;
    const f = Buffer.allocUnsafe(size);
    for (let off = 0; off < size;) {
      const c = chunks[0], take = Math.min(c.length, size - off);
      c.copy(f, off, 0, take); off += take;
      if (take === c.length) chunks.shift(); else chunks[0] = c.subarray(take);
    }
    have -= size; if (have < 2 * size) s.resume();
    return f;
  };
  next.stop = () => { if (proc.exitCode === null) proc.kill(); };
  return next;
}

// in the page: WebGL2, the two textures and the program; the GLSL file sampled with the picture's top row at the top
function setup({ W, H, glsl }) {
  const gl = document.getElementById('c').getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false });
  if (!gl) return { error: 'no WebGL2' };
  const d = gl.getExtension('WEBGL_debug_renderer_info'), renderer = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const sh = (ty, src) => { const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const fs = `#version 300 es\nprecision highp float;\nuniform sampler2D from, to;\nuniform float progress, ratio;\nin vec2 _uv;\nout vec4 _o;\n`
    + `vec4 getFromColor(vec2 uv) { return texture(from, vec2(uv.x, 1.0 - uv.y)); }\nvec4 getToColor(vec2 uv) { return texture(to, vec2(uv.x, 1.0 - uv.y)); }\n`
    + `${glsl}\nvoid main() { _o = transition(_uv); }`;
  const pr = gl.createProgram();
  try {
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; out vec2 _uv; void main() { _uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0, 1); }'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  } catch (e) { return { error: 'shader: ' + String(e.message).split('\n')[0], renderer }; }
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  for (const [k, unit] of [['from', 0], ['to', 1]]) {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.uniform1i(gl.getUniformLocation(pr, k), unit);
  }
  gl.uniform1f(gl.getUniformLocation(pr, 'ratio'), W / H);
  window.draw = (a, b, progress) => {   // two RGBA frames (top row first) -> the drawn frame (bottom row first)
    for (const [s, unit] of [[a, 0], [b, 1]]) { gl.activeTexture(gl.TEXTURE0 + unit); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, s); }
    gl.uniform1f(gl.getUniformLocation(pr, 'progress'), progress); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  };
  return { renderer };
}

async function main([a, b, name, nArg, out]) {   // -> the exit code: 0 drawn, 2 cannot draw here (the caller plays the fade)
  const t = shader('gl:' + name);
  if (!t) { console.error(`no shader "${name}" that this kit may use`); return 2; }
  const [W, H] = probe(a), n = +nArg, [W2, H2] = probe(b);
  if (W !== W2 || H !== H2) throw new Error(`the two sides differ in size (${W}x${H}, ${W2}x${H2})`);
  const glsl = fs.readFileSync(path.join(PKG(), 'glsl3', t.name + '.glsl'), 'utf8');
  let enc, na, nb, server, browser;
  try {   // Chrome, the server and every ffmpeg stop when this run ends, whatever happens
    const { chromium } = require('playwright-core');
    const { findChrome } = await import(require('node:url').pathToFileURL(path.join(__dirname, 'chrome.mjs')).href);
    enc = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', '24', '-i', '-', '-vf', 'vflip,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', out], { stdio: ['pipe', 'ignore', 'inherit'] });
    const ended = new Promise(r => enc.on('close', r));
    na = frames(a, W, H); nb = frames(b, W, H);
    // the frames travel as bytes over a server on this machine that lives for this run only (base64 text over the DevTools
    // protocol cost about 1.4 s a 1080x1920 frame): GET /in gives the next pair, POST /out takes the drawn frame
    server = require('node:http').createServer(async (req, res) => {
      try {
        if (req.url === '/') { res.setHeader('Content-Type', 'text/html'); return res.end(`<canvas id="c" width="${W}" height="${H}"></canvas>`); }
        if (req.url === '/in') { const fa = await na(), fb = await nb(); if (!fa || !fb) throw new Error('a side ended early'); return res.end(Buffer.concat([fa, fb])); }
        if (req.url === '/out') { const c = []; for await (const d of req) c.push(d); if (!enc.stdin.write(Buffer.concat(c))) await new Promise(r => enc.stdin.once('drain', r)); return res.end('ok'); }
        res.statusCode = 404; res.end();
      } catch (e) { res.statusCode = 500; res.end(String(e.message)); }
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    browser = await chromium.launch({ executablePath: findChrome(), headless: true });
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const r = await page.evaluate(setup, { W, H, glsl });
    if (r.error) { console.error(r.error); return 2; }
    if (/swiftshader|llvmpipe|software/i.test(r.renderer || '') && process.env.STUDIO_GL_SOFTWARE !== '1') { console.error(`software renderer only (${r.renderer})`); return 2; }
    await page.evaluate(async ({ n, size }) => {
      for (let k = 0; k < n; k++) {   // frame k at progress k/n: the first is the shot before, as with xfade
        const res = await fetch('/in'); if (!res.ok) throw new Error(await res.text());
        const ab = new Uint8Array(await res.arrayBuffer());
        const o = await fetch('/out', { method: 'POST', body: window.draw(ab.subarray(0, size), ab.subarray(size), k / n) }); if (!o.ok) throw new Error(await o.text());
      }
    }, { n, size: W * H * 4 });
    enc.stdin.end();
    if (await ended !== 0) throw new Error('the seam could not be encoded');
    console.log(`gl seam: ${t.name} (${t.license}, ${t.author}), ${n} frames at ${W}x${H} on ${r.renderer}`);
    return 0;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) server.close();
    for (const f of [na, nb]) if (f) f.stop();
    if (enc && enc.exitCode === null) enc.kill();
  }
}

// an explicit exit: a child process left over (an ffmpeg reader) must never keep this one waiting for the caller's timeout
if (require.main === module) main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(String(e.message || e).split('\n')[0]); process.exit(1); });

module.exports = { shader, lookup, seam, LICENCES };
