// Words of a scene in perspective are measured where they are drawn (kit/scene-words.mjs): a title painted on a wall was read with its flat transform,
// wider than it is, so its clear words came out as letters on letters. Needs Chrome. Run: node --test test/scene-words-3d.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { findChrome } from '../kit/chrome.mjs';
import { pageWords } from '../kit/scene-words.mjs';
const exe = (() => { try { const f = findChrome(); return existsSync(f) ? f : null; } catch { return null; } })();
test('each word of a title in perspective stays inside the box it is drawn in, and clear of the next one', { skip: exe ? false : 'no Chrome on this machine' }, async () => {
  const { chromium } = await import('playwright-core'), b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  try {
    const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
    const look = async wall => { await p.setContent(`<style>body{margin:0}.wall{position:absolute;left:2vw;top:18vw;width:95vw;font:700 100px Arial;text-transform:uppercase;line-height:.96;transform-origin:100% 50%;${wall}}.l1{font-size:10vw;white-space:nowrap}.l2{font-size:17vw}</style><div class="wall"><div class="l1"><span>start</span> <span>with</span> <span>your</span></div><div class="l2">website</div></div>`);
      const words = await p.evaluate(`(${pageWords})()`), real = await p.evaluate(() => [...document.querySelectorAll('span,.l2')].map(e => { const r = document.createRange(); r.selectNodeContents(e); const q = r.getBoundingClientRect(); return { l: q.left, r: q.right }; }));
      const wide = await p.evaluate(l => { const c = document.createElement('canvas').getContext('2d'); return l.map(q => { c.font = q.font; c.letterSpacing = q.ls; return c.measureText(q.w).width; }); }, words);
      return words.map((q, i) => ({ w: q.w, l: q.d[0][5], r: q.d[0][5] + q.d[0][1] * wide[i], real: real[i] })); };
    const tilted = await look('transform:perspective(95vw) rotateY(-24deg) rotateZ(-1.2deg) scale(1.36)');
    assert.deepEqual(tilted.map(q => q.w), ['START', 'WITH', 'YOUR', 'WEBSITE']);
    for (const q of tilted) assert.ok(q.l >= q.real.l - 2 && q.r <= q.real.r + 2, JSON.stringify(q));
    for (let i = 0; i < 2; i++) assert.ok(tilted[i].r < tilted[i + 1].l, `${tilted[i].w} ends before ${tilted[i + 1].w} starts: ${JSON.stringify(tilted)}`);
    for (const q of await look('transform:rotate(0deg)')) assert.ok(Math.abs(q.l - q.real.l) < 3 && Math.abs(q.r - q.real.r) < 3, 'a flat one is read as before: ' + JSON.stringify(q));
  } finally { await b.close(); }
});
