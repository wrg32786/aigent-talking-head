// The least room every app leaves (kit/safe-floor.cjs): text starts no higher than about 230 px from the top of a 1920 tall frame, and stays out of the band at
// the foot where the app has its caption and buttons. Loop 4c had titles where the app has its top bar. The safe areas of each app (kit/safe-areas) take the
// place of this rule when they are in. Run: node tests/safe-floor.test.mjs   (the frames need Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), work = mkdtempSync(join(tmpdir(), 'safefloor-'));
const SF = require('../kit/safe-floor.cjs'), X = require('../kit/exports.cjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };

try {
  await t('an upright frame keeps 230 px at the top and the band at the foot clear, scaled to its height; a post has no bars over it', () => {
    assert.deepStrictEqual(SF.FLOOR, { top: 230, bottom: 420 });
    assert.deepStrictEqual(SF.floor({ top: 160, bottom: 380, left: 60, right: 140 }, { w: 1080, h: 1920 }), { top: 230, bottom: 420, left: 60, right: 140 });
    assert.deepStrictEqual(SF.floor({ top: 250, bottom: 440, left: 65, right: 130 }, { w: 1080, h: 1920 }), { top: 250, bottom: 440, left: 65, right: 130 }, 'a frame that leaves more keeps what it has');
    assert.deepStrictEqual(SF.floor({ top: 20, bottom: 30 }, { w: 540, h: 960 }), { top: 115, bottom: 210 }, 'half the size: half the room'); assert.deepStrictEqual(SF.floor({ top: 60, bottom: 120, left: 60, right: 60 }, { w: 1080, h: 1350 }), { top: 60, bottom: 120, left: 60, right: 60 });
    assert.deepStrictEqual(SF.floor({}, { w: 1080, h: 1080 }), {});
  });
  await t('every frame the kit hands out has it: Reels, TikTok and Shorts, and the 4:5 and square posts are as they were', () => {
    for (const name of ['reels', 'tiktok', 'shorts']) { const f = X.frameOf(name), r = X.safeRect(name); assert.ok(f.safe.top >= 230 && f.safe.bottom >= 420, `${name}: ${JSON.stringify(f.safe)}`); assert.ok(r.y0 >= 230 && r.y1 <= 1500, `${name}: ${JSON.stringify(r)}`); }
    assert.deepStrictEqual([X.frameOf('feed45').safe.top, X.frameOf('square').safe.top, X.frameOf('tiktok').safe.bottom], [60, 50, 440]);
  });
  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  const draw = flips => { const d = join(work, 'd' + Math.random().toString(36).slice(2)), words = f => f.text.split(/[ |]/).map((w, i) => [+(f.start + i * 0.15).toFixed(2), +(f.start + 0.13 + i * 0.15).toFixed(2), w]); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionPosition: 'bottom', fonts: 'anton', fontRoles: { hero: 'alumni-sans', small: 'alumni-sans', accent: 'protest-revolution', sub: 'alumni-sans' }, titleRoles: { caps: ['hero', 'accent', 'sub'] }, titleEntrance: 'none', titleFlicker: false, exportFrame: X.frameOf('reels'), flips: flips.map(f => ({ phrase: true, snap: false, ...f, words: words(f) })) }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '9'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } }); return JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words.map(w => ({ w: w.w, top: w.box[1] * 1920, foot: (w.box[1] + w.box[3]) * 1920, kind: w.kind })); };
  if (chrome) await t('on the frames: a stack of three lines, a brush title, a title with a small line and a caption all stand between the two lines', () => {
    const W = draw([{ mode: 7, start: 0.2, end: 2, text: 'newsletter|never|missed a send', key: 'newsletter', lines: 'stack', wordEdit: true, build: 'line', place: 'above' }, { mode: 7, start: 2.2, end: 4, text: 'Back here', stack: 'italic-over', place: 'above', build: 'word' },
      { mode: 7, start: 4.2, end: 6, text: 'They write our|content', key: 'content', wordEdit: true, build: 'word', place: 'above' }, { mode: 0, start: 6.2, end: 8.5, text: 'and our business kept running' }]);
    assert.ok(W.length >= 14 && W.some(x => x.kind === 'caption'), JSON.stringify(W.map(x => x.w)));
    for (const x of W) assert.ok(x.top >= 230 - 6 && x.foot <= 1500 + 6, `"${x.w}" stands from ${Math.round(x.top)} to ${Math.round(x.foot)}: the app's top bar ends at 230 and its caption band starts at 1500`);
    assert.ok(Math.min(...W.map(x => x.top)) < 260, 'and the titles are not pushed further down than they have to be');
  });
  console.log(`\nsafe floor: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
