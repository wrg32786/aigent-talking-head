// A lockup's parts keep their ink apart (fleet 56, 35, 57; brief26 C6): in the two-doors v25 four script lines lay on the caps under them ("and the
// answers" on STOP SOUNDING), an inline script ran into its bold word ("with youLIVE"), and Mr Dafoe packed "Start for just" into "Startforjust".
// kit/lockup-rules.cjs measures each word's ink box (its own font, descenders, the tilt it is drawn at) and moves a partner line off the bold word while
// the lockup is built; one that cannot get clear is reported to the text check. The drawn part needs Chrome; it says so and skips without it.
// Run: node tests/lockup-ink.test.mjs
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), LR = require('../kit/lockup-rules.cjs');
const d = mkdtempSync(join(tmpdir(), 'lockup-ink-')); let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
// a stand-in for canvas measureText: every letter is 0.6 em wide, caps rise 0.7 em, a script's loops reach 0.15 em past its advance on both sides
const measure = (font, track, txt) => { const s = +/(\d+(\.\d+)?)px/.exec(font)[1], sc = /Dafoe/.test(font), w = txt.length * s * 0.6 + txt.length * track;
  return { w, l: sc ? s * 0.15 : 0, r: w + (sc ? s * 0.15 : 0), a: s * 0.7, d: /[gjpqy,]/.test(txt) ? s * 0.22 : 0 }; };
const hero = (txt, s, x, y) => ({ txt, font: `900 ${s}px "Anton"`, track: 0, size: s, w: txt.length * s * 0.6, x, y });
const part = (words, s, x, y, rot = 0, font = `400 ${s}px "Mr Dafoe"`) => { let dx = 0; const toks = words.map(w => { const k = { txt: w, dx, w: w.length * s * 0.6 }; dx += k.w + s * 0.25; return k; }); return { toks, font, track: 0, size: s, x, y, rot, w: dx - s * 0.25 }; };
try {
  await t('a script line laid on the caps under it moves up until their ink boxes are apart, tilt and descenders counted', () => {
    const R = { arr: 'overlap', heroes: [hero('STOP SOUNDING', 160, 540, 1200)], parts: [part(['and', 'the', 'answers'], 90, 380, 1120, -0.08)] };
    assert.ok(LR.touching(R, measure, 0).length, 'it starts on the caps'); LR.apart(R, measure); assert.deepStrictEqual(LR.touching(R, measure, 0), []); assert.ok(R.parts[0].y < 1120 && R.moved > 0 && !R.touch.length, JSON.stringify(R.parts[0].y));
    const S = { arr: 'stack', heroes: [hero('EVERYONE', 160, 540, 1200)], parts: [part(['like', 'you'], 70, 450, 1290, 0.12)] }; LR.apart(S, measure); assert.deepStrictEqual(LR.touching(S, measure, 0), [], 'a tilted line under it, its lifted end clear too');
  });
  await t('an inline script keeps at least 0.12 em of ink gap from its bold word ("with youLIVE")', () => {
    const R = { arr: 'inline', heroes: [hero('LIVE', 150, 760, 1300)], parts: [part(['with', 'you'], 100, 220, 1300)] }; R.parts[0].x = 760 - R.heroes[0].w / 2 - R.parts[0].w - 150 * 0.13;
    LR.apart(R, measure); const [hb] = LR.inkBoxes(R, measure).heroes, pb = LR.inkBoxes(R, measure).parts[0].at(-1); assert.ok(hb.x0 - pb.x1 >= 150 * 0.12 - 0.5, `${hb.x0 - pb.x1} px`);
  });
  await t('one that cannot get clear is said, not hidden', () => {
    const R = { arr: 'overlap', heroes: [hero('SIDE OF AI', 160, 540, 1200)], parts: [part(['Unlock', 'the'], 90, 300, 1150)] }; LR.apart(R, measure, { most: 0 });
    assert.strictEqual(R.touch.length, 1); assert.strictEqual(R.moved, 0);
  });
  const { findChrome } = await import('../kit/chrome.mjs'); let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome here */ }
  await t('as drawn: a script partner never lies on its caps, and Mr Dafoe keeps a space between its words', async () => {
    if (!chrome) { console.log('skip: no Chrome for the drawn lockups'); return 'skip'; }
    const words = (a, s) => s.split(' ').map((w, i) => [+(a + i * 0.2).toFixed(2), +(a + i * 0.2 + 0.18).toFixed(2), w]);
    const line = (a, s, hero, o = {}) => ({ start: a, end: a + 2, mode: 0, text: s, words: words(a, s), hero, ...o });
    writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', fonts: 'modern', fontRoles: { accent: 'mr-dafoe' }, titleEntrance: 'none', titleFlicker: false,
      lockup: { partner: 'script', arrange: 'overlap', anchor: 'right', rotate: -6, drop: 0.2, partnerTracking: 0, partnerUpper: false }, flips: [line(0, 'and the answers STOP SOUNDING', [3, 4]), line(2.5, 'with you LIVE', [2], { lockup: { arrange: 'inline' } }), line(5, 'Start for just nine dollars', [3])] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '8', '1'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', TEXTCHECK: '0', FACECHECK: '0' } });
    const { chromium } = await import('playwright-core'), b = await chromium.launch({ executablePath: chrome });
    try {
      const p = await b.newPage(); await p.goto(pathToFileURL(join(d, 'overlay.html')).href); await p.waitForFunction(() => window.__ready === true, null, { timeout: 20000 });
      const r = await p.evaluate(() => window.__lockups().map(x => ({ text: x.hero + ' / ' + x.partners.map(q => q.txt).join(' / '), touch: x.touch, faces: x.faces })));
      assert.ok(r.length >= 3 && r.every(x => x.faces.includes('Mr Dafoe')), JSON.stringify(r)); for (const x of r) assert.deepStrictEqual(x.touch, [], `${x.text}: its parts lie on the bold word`);
      // Will's fix was the room between the words: 0.36 em where Mr Dafoe's own space is 0.25 (its loops overhang it). The built line uses it
      const per = await p.evaluate(() => { const L = window.__lockups().find(x => x.partners.some(q => /^start/i.test(q.txt))), q = L.partners.find(q => /^start/i.test(q.txt)), c = document.createElement('canvas').getContext('2d');
        c.font = `400 ${q.size}px "Mr Dafoe"`; const ws = q.txt.split(' '); return (q.w - ws.reduce((a, w) => a + c.measureText(w).width, 0)) / (ws.length - 1) / q.size; });
      assert.ok(per >= 0.355, `the words of Mr Dafoe stand ${per.toFixed(3)} em apart (its own space packed them to "Startforjust")`);
      assert.ok(await p.evaluate(() => window.__wordGap('400 90px "Mr Dafoe"', 'Start for just') - window.__wordGap('400 90px "Mr Dafoe"', 'Start for just', 0) > 5), 'more room than the face\'s own space');
    } finally { await b.close(); }
  });
  console.log(`\n${n} lockup ink tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
