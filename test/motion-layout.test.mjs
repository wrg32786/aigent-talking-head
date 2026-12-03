// The panel layout rule (kit/motion/layout.cjs): a scene's body is centred in the top half's safe area and, in "fill"
// mode, scaled up or down to fill it; the numbers come from the reference reel (IG DgYlA9PoIDC). The pure maths, the
// checks, and (when Chrome is here) the real page: every template's settled content lands where it should.
// node --test test/motion-layout.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createRequire } from 'module';
process.env.STUDIO_DIR = mkdtempSync(join(tmpdir(), 'motion-layout-'));
const require = createRequire(import.meta.url);
const E = require('../kit/motion/engine.cjs'), LIB = require('../kit/motion/library.cjs'), L = require('../kit/motion/layout.cjs');
const W = 1080, H = 960, near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} is not within ${tol} of ${b}`);

test('the safe area: content is centred between safeTop and safeBottom, a header pushes the top down', () => {
  const box = { x0: 100, y0: 30, x1: 500, y1: 230 };   // sits high and left
  const a = L.solve(box, { fit: 'center' }, W, H, false), p = L.place(box, a);
  near((p.y0 + p.y1) / 2, (L.DEFAULTS.safeTop + L.DEFAULTS.safeBottom) / 2 * H, 1, 'no header: centred in the safe area');
  const b = L.solve(box, { fit: 'center' }, W, H, true), q = L.place(box, b);
  near((q.y0 + q.y1) / 2, (L.DEFAULTS.safeTop + L.DEFAULTS.headerH + L.DEFAULTS.safeBottom) / 2 * H, 1, 'with a header: lower');
  assert.ok((q.y0 + q.y1) / 2 > (p.y0 + p.y1) / 2);
  assert.equal(a.s, 1, 'center does not scale');
  // the centre lands a little below the panel's middle, like the reference's (about 52 to 56 per cent)
  const pct = (p.y0 + p.y1) / 2 / H; assert.ok(pct > 0.5 && pct < 0.56, 'centre at ' + pct);
  // an explicit centre and nudges
  near(L.place(box, L.solve(box, { fit: 'center', center: 0.5 }, W, H, false)).y0 + 100, 0.5 * H, 1);
  near(L.place(box, L.solve(box, { fit: 'center', center: 0.5, dy: 0.02 }, W, H, false)).y0 + 100, 0.52 * H, 1);
});

test('fill scales to the safe area: width or height first, within min and max, and stays inside the side margins', () => {
  const wide = { x0: 0, y0: 0, x1: 400, y1: 100 }, tall = { x0: 0, y0: 0, x1: 100, y1: 400 };
  const sw = L.solve(wide, { fit: 'fill', maxScale: 9 }, W, H, false), st = L.solve(tall, { fit: 'fill', maxScale: 9 }, W, H, false);
  near(sw.s, L.DEFAULTS.fillW * W / 400, 0.001, 'a wide box is limited by the width');
  near(st.s, (L.DEFAULTS.safeBottom - L.DEFAULTS.safeTop) * H / 400, 0.001, 'a tall box by the height');
  assert.equal(L.solve(wide, { fit: 'fill' }, W, H, false).s, L.DEFAULTS.maxScale, 'capped by maxScale');
  assert.equal(L.solve({ x0: 0, y0: 0, x1: 3000, y1: 2000 }, { fit: 'fill' }, W, H, false).s, L.DEFAULTS.minScale, 'and by minScale');
  const p = L.place(wide, L.solve(wide, { fit: 'fill' }, W, H, false)); assert.ok(p.x0 >= (1 - L.DEFAULTS.fillW) / 2 * W - 0.5 && p.x1 <= W - (1 - L.DEFAULTS.fillW) / 2 * W + 0.5, 'inside the side margins');
  assert.equal(L.solve(wide, { fit: 'none' }, W, H, false).s, 1); assert.equal(L.solve(wide, { fit: 'none' }, W, H, false).dy, 0);
  assert.equal(L.solve(null, { fit: 'fill' }, W, H, false).s, 1, 'no box, no move');
  near(L.solve(wide, { fit: 'fill', scale: 0.5 }, W, H, false).s, L.DEFAULTS.maxScale * 0.5, 0.001, 'scale multiplies');
});

test('layout options are checked, in a scene and on a track', () => {
  assert.deepEqual(L.check({ fit: 'fill', maxScale: 1.2, at: [0.5, 0.9] }), []);
  assert.match(L.check({ fit: 'zoom' }).join(), /fill, center or none/); assert.match(L.check({ nope: 1 }).join(), /not a layout option/);
  assert.match(L.check({ dy: 'x' }).join(), /number/); assert.match(L.check({ at: [2] }).join(), /fractions/);
  const base = { id: 'a', start: 0, end: 1, html: '<div>x</div>' };
  assert.match(E.checkScene({ ...base, layout: { fit: 'zoom' } }).join(), /layout.fit/);
  assert.match(E.check({ name: 'x', duration: 5, layout: { zzz: 1 } }).join(), /track layout\.zzz/);
  const t = { name: 'lay', duration: 4, words: [], layout: { maxScale: 1.1 }, scenes: [{ ...base, layout: { fit: 'center' } }, { id: 'b', start: 1, end: 2, template: 'number-card', params: { n: 1, name: 'A' } }] };
  const r = E.resolve(t);
  assert.equal(r.scenes[0].layout.fit, 'center'); assert.equal(r.scenes[0].layout.maxScale, 1.1, 'track option reaches the scene');
  assert.equal(r.scenes[1].layout.fit, 'none', 'a template brings its own layout');
  assert.match(E.page(r), /MotionLayout/, 'the page carries the same layout code');
});

let chromeOk = false; try { (await import('../kit/chrome.mjs')).findChrome(); chromeOk = true; } catch {}
test('in the page: scenes land where the rule puts them, templates stay in the safe area', { skip: !chromeOk && 'no Chrome' }, async () => {
  const { boxes } = await import('../kit/motion/render.mjs');
  const S = 5, scenes = [];
  const add = (id, o) => scenes.push({ id, start: scenes.length * S, end: (scenes.length + 1) * S, ...o });
  const small = '<div style="position:absolute;left:20px;top:20px;width:300px;height:150px;background:#e33"></div>';
  add('fill', { html: small }); add('center', { html: small, layout: { fit: 'center' } }); add('none', { html: small, layout: { fit: 'none' } });
  add('mid', { html: small, layout: { fit: 'center', center: 0.5 } });
  add('hook', { template: 'hook-title', params: {} });
  add('n1', { template: 'number-card', params: { n: 1, icon: 'eye', name: 'Watermark\nRemover', repo: 'owner/some-repo', meter: 2 } });
  add('n5', { template: 'number-card', params: { n: 5, icon: 'eye', name: 'GeoSleuth', repo: 'owner/geo', meter: 5 } });
  add('n4', { template: 'number-card', params: { n: 4, icon: 'eye', name: 'Digital Footprint\nEraser', repo: 'owner/eraser', meter: 4 } });
  add('hl', { template: 'text-highlight', params: { header: { n: 1, name: 'Watermark Remover' }, text: 'Here is a short bio you can use: I am a freelance designer who helps small brands look bigger than they are.', marks: ['short', 'bigger'], repo: { owner: 'o', name: 'watermarks-remover' } } });
  add('ads', { template: 'ad-labels', params: { header: { n: 2, name: 'Competitor Ad Spy' } } });
  add('chat', { template: 'chat-results', params: { header: { n: 3, name: 'Reddit Buyer Hunter' }, prompt: 'I sell standing desks', posts: [{ sub: 'r/a', text: 'one' }, { sub: 'r/b', text: 'two' }, { sub: 'r/c', text: 'three' }] } });
  add('leak', { template: 'leak-scan', params: { header: { n: 4, name: 'Digital Footprint Eraser' } } });
  add('map', { template: 'photo-to-map', params: { header: { n: 5, name: 'GeoSleuth' }, prompt: 'find where this was taken', repo: 'o/geo', notes: ['a', 'b', 'c'] } });
  add('app', { template: 'app-clone', params: { header: { n: 6, name: 'The Replica Skill' }, repo: 'o/replica' } });
  add('cta', { template: 'end-grid-cta', params: { items: ['A', 'B', 'C', 'D', 'E', 'F'].map((name, i) => ({ name, icon: 'eye' })) } });
  E.create({ name: 'lay-page', duration: scenes.length * S, w: W, h: H, words: [] }); E.save({ ...E.load('lay-page'), scenes });
  const r = await boxes('lay-page'), by = Object.fromEntries(r.scenes.map(s => [s.id, s]));
  const placed = s => L.place(s.box, s.fit || { s: 1, dx: 0, dy: 0, ox: 0, oy: 0 }), cy = s => { const p = placed(s); return (p.y0 + p.y1) / 2 / H; };
  // custom scenes
  const f = by.fill; near(f.fit.s, L.DEFAULTS.maxScale, 0.001, 'a small box fills up to maxScale'); near(cy(f), (L.DEFAULTS.safeTop + L.DEFAULTS.safeBottom) / 2, 0.003, 'fill centres');
  near(by.center.fit.s, 1, 0.001); near(cy(by.center), (L.DEFAULTS.safeTop + L.DEFAULTS.safeBottom) / 2, 0.003, 'center centres');
  assert.equal(by.none.fit, null, 'none leaves it where it was'); near(cy(by.mid), 0.5, 0.003, 'an explicit centre');
  // the reference reel's geometry: items sit inside the top half's safe area and centred where its content sits
  for (const id of ['hook', 'hl', 'ads', 'chat', 'leak', 'app', 'cta']) {
    const s = by[id], p = placed(s), c = cy(s); assert.ok(p.y0 >= 0.1 * H && p.y1 <= 0.96 * H, `${id} inside the safe area (${Math.round(p.y0)} to ${Math.round(p.y1)})`);
    assert.ok(c > 0.49 && c < 0.58, `${id} centred at ${(c * 100).toFixed(1)}%, the reference's is 50 to 56`); assert.ok(p.x0 >= 0 && p.x1 <= W, id + ' inside the sides');
  }
  for (const id of ['n1', 'n5', 'n4']) {     // number cards are anchored: numeral ink starts at 17 per cent, and the longest name stays narrower than the panel
    const s = by[id]; near(s.box.y0 / H, 0.17, 0.02, id + ' numeral top'); assert.ok(s.box.y1 <= 0.93 * H, id + ' ends above the bottom margin'); assert.ok(s.box.x1 <= 0.95 * W, id + ' narrower than the panel');
  }
  assert.ok(by.n1.box.y1 > by.n5.box.y1, 'a one-line name ends higher than a two-line one');
  assert.ok(by.map.box.y1 >= 0.99 * H, 'the map bleeds off the bottom, like the reference');
});
