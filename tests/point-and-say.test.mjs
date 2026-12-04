// Point and say: a click on a picture of the draft is a time, a place and what is there, and the agent gets exactly that.
// Run: node tests/point-and-say.test.mjs   (the click on drawn words needs Chrome; it says so and skips without it)
import assert from 'assert';
import { execFileSync, spawn } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'point-')); Object.assign(process.env, { STUDIO_DIR: join(work, 'studio'), FFMPEG: join(work, 'no-ffmpeg') });
const C = await import('../kit/studio/core.mjs'), PT = await import('../kit/studio/point-at.mjs'), BP = await import('../kit/studio/board-preview.mjs'), { storyboard } = await import('../kit/studio/storyboard.mjs'), { findChrome } = await import('../kit/chrome.mjs');
let CHROME = false; try { CHROME = !!findChrome(); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = why => { console.log('skip: ' + why); return 'skip'; };
const JOB = `point-test-${process.pid}`, jd = join(ROOT, 'jobs', JOB), b = join(jd, 'build'), sb = join(b, 'storyboard'); mkdirSync(sb, { recursive: true });
const words = ['We', 'left', 'the', 'office.', 'Two', 'weeks', 'out', 'there.'].map((w, i) => [0.1 + i * 0.5 + (i > 3 ? 1 : 0), 0.5 + i * 0.5 + (i > 3 ? 1 : 0), w]), W = (text, a, z) => words.filter(w => w[0] >= a && w[0] < z);
writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': words })); writeFileSync(join(b, 'take.mp4'), 'x'); writeFileSync(join(b, 'roll.mp4'), 'x');
writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 6 }], tail: 0, inserts: [{ file: 'roll.mp4', at: 4.6, dur: 1, beat: 2, studio: false }] }));
writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, flips: [{ mode: 7, phrase: true, start: 3, end: 4.5, text: 'Two weeks', key: 'weeks', words: W('', 3, 4.1), color: '#ffcc00' }, { mode: 12, start: 0.5, end: 2.5, text: 'Will Gwyn', sub: 'Founder' }] }) + ';\n');
writeFileSync(join(b, 'facezone.json'), JSON.stringify({ fps: 8, zones: Array(60).fill([380, 500, 700, 900, 420]) }));
const s = { ...C.defaultState(), job: JOB }, at = (time, x, y) => PT.whatIsAt(s, storyboard(ROOT, s, null), { t: time, x, y });

try {
  await t('with no pictures yet: the B-roll, the face, you and the room are known, and it says so', () => {
    assert.deepStrictEqual([at(5, 0.5, 0.5).hits[0].kind, at(1, 0.5, 0.36).hits[0].part, at(1, 0.5, 0.8).hits[0].part, at(1, 0.05, 0.05).hits[0].kind], ['B-roll', 'face', 'body', 'background']); const r = at(5, 0.5, 0.5); assert.ok(/fill_slot \{ beat: 2/.test(r.hits[0].change) && r.card === 2 && /weeks out/.test(r.said), JSON.stringify(r)); assert.ok(/still being drawn/.test(r.note));
    assert.strictEqual(PT.lineOf(r, 'other footage'), '[Point 0:05.0, card 2: the B-roll (full, roll.mp4)] other footage'); assert.deepStrictEqual(PT.outside(['Card 2: titles', 'Card 5: cuts', 'Music'], 2), [5], 'what the answer changed besides the card they pointed at');
  });

  await t('a click on a drawn word is that title, with the words it is pinned to; on a graphic it is the graphic', () => {
    if (!CHROME) return skip('no Chrome for the drawn words test');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '6', '1.5,3.9'], { cwd: b, stdio: 'pipe', env: { ...process.env, FRAMECHECK: '1', TEXTCHECK: '0', FACECHECK: '0', THEME: 'neutral' } }); for (const f of ['shown.json', 'layout.json']) writeFileSync(join(sb, f), readFileSync(join(b, f)));
    const sh = JSON.parse(readFileSync(join(sb, 'shown.json'), 'utf8')), w = sh.words.find(x => /weeks/i.test(x.w)); assert.ok(w, JSON.stringify(sh.words)); const r = at(4, w.box[0] + w.box[2] / 2, w.box[1] + w.box[3] / 2); assert.strictEqual(r.hits[0].kind, 'title'); assert.ok(/title "Two weeks", on "weeks"/i.test(r.what) && /set_word_edits titles \{ say: "Two weeks" \}/.test(r.hits[0].change), JSON.stringify(r)); assert.strictEqual(r.hits.at(-1).kind !== 'title', true, 'what is under it is there too');
    const g = JSON.parse(readFileSync(join(sb, 'layout.json'), 'utf8')).elements.find(e => e.kind === 'graphic').final, q = at(1.5, (g.x0 + g.x1) / 2160, (g.y0 + g.y1) / 3840); assert.ok(q.hits.some(h => h.kind === 'graphic' && /lower-third|Will/.test(h.name + h.text)), JSON.stringify(q.hits));
  });

  await t('from the page to the agent: the message names the thing, and what was typed', async () => {
    if (!existsSync(join(ROOT, 'node_modules'))) return skip('no node packages for the server test'); C.save(s);
    const port = await new Promise(ok => { const x = createServer().listen(0, '127.0.0.1', () => { const p = x.address().port; x.close(() => ok(p)); }); }), srv = spawn(process.execPath, [join(KIT, 'studio', 'server.mjs'), '--port', String(port), '--no-open'], { env: { ...process.env, CI: '1', STUDIO_PREVIEWS: 'off' }, stdio: 'ignore' }), url = p => `http://127.0.0.1:${port}${p}`, post = async b => { const r = await fetch(url('/api/point'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return [r.status, await r.json()]; };
    try {
      for (let i = 0; i < 60; i++) { try { await fetch(url('/api/state')); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
      assert.ok(/B-roll/.test((await (await fetch(url('/api/point?t=5&x=0.5&y=0.5'))).json()).what)); assert.strictEqual((await post({ t: 5, x: 0.5, y: 0.5 }))[0], 400, 'it needs words'); assert.strictEqual((await post({ t: 5, x: 2, y: 0.5, text: 'x' }))[0], 400); assert.strictEqual((await post({ t: 5, x: 0.5, y: 0.5, text: 'show the lake here' }))[0], 200);
      const m = C.load().chat.filter(x => x.role === 'user').pop(); assert.ok(/^\[Point 0:05\.0, card 2: the B-roll .*\] show the lake here$/.test(m.text), m.text); assert.deepStrictEqual([m.attach.kind, m.attach.card, m.attach.note, m.attach.x], ['point', 2, 'show the lake here', 0.5]); assert.ok(/nothing else/.test(m.attach.scope));
    } finally { srv.kill(); }
  });
  console.log(`\n${n} point tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); rmSync(jd, { recursive: true, force: true }); }
