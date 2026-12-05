// Safe areas (kit/safe-areas): the bars and buttons each app draws over a video, and the rule that titles, captions,
// logos and cards stay clear of them (Will, 2026-12-04: text and logos kept landing under Instagram's buttons).
// - every preset's numbers, the paid numbers as the larger of the two on each edge, the disclaimer, safe-everywhere
// - the rect for each kind of thing, the grid crops (1080x1440 from y 240, 1012x1350 from x 34), the opening title
// - check(): which edge is hit and by how much, one plain sentence, and a fix that does fit
// - gate(): art that fills the frame may bleed, text and logos fail, a face is a note
// - a job's files: the choice kept in cut.json, the frame in captions.js, what a plan places by itself, what a render
//   measured, an export left to its own margins, a layout from an earlier render not counted, the plan check row
// - where the kit's export presets (kit/exports.json) differ from these, listed, so nobody changes one without seeing it
// - the sources are named, with a link and the day they were checked
// - the module keeps to itself: one door (index.cjs), no colors or fonts, says what goes in and what comes out
// - "Show safe zones" on the storyboard is boxes on the page and nothing else: no render path can read the switch
// Run: node tests/safe-areas.test.cjs   (npm run check runs it too)
'use strict';
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const SA = require('../kit/safe-areas/index.cjs'), DATA = require('../kit/safe-areas/presets.json'), X = require('../kit/exports.cjs');
const ROOT = path.dirname(__dirname), KIT = path.join(ROOT, 'kit');
const tests = []; const t = (name, fn) => tests.push([name, fn]);
const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
const plain = s => typeof s === 'string' && /^[A-Z].*\.$/.test(s) && !/—|undefined|NaN|null|\bx[01]\b|\by[01]\b|rect|preset|keep-out|gate|overBy/.test(s);

t('every preset has the numbers we were given', () => {
  assert.deepStrictEqual(SA.NAMES, ['instagram-reel', 'facebook-reel', 'instagram-story', 'instagram-post', 'tiktok', 'youtube-shorts', 'safe-everywhere']);
  assert.deepStrictEqual(SA.names(), SA.NAMES); assert.strictEqual(SA.DEFAULT, 'instagram-reel');
  const want = {
    'instagram-reel': [{ top: 250, bottom: 430, left: 65, right: 130 }, { width: 200, fromY: 960 }, 1920],
    'facebook-reel': [{ top: 250, bottom: 430, left: 65, right: 130 }, { width: 200, fromY: 960 }, 1920],
    'instagram-story': [{ top: 250, bottom: 290, left: 60, right: 60 }, null, 1920],
    'instagram-post': [{ top: 60, bottom: 120, left: 60, right: 60 }, null, 1350],
    tiktok: [{ top: 160, bottom: 480, left: 140, right: 140 }, { width: 300, fromY: 840 }, 1920],
    'youtube-shorts': [{ top: 150, bottom: 420, left: 140, right: 140 }, null, 1920],
    'safe-everywhere': [{ top: 250, bottom: 480, left: 140, right: 140 }, { width: 300, fromY: 840 }, 1920],
  };
  for (const [n, [safe, column, h]] of Object.entries(want)) {
    const p = SA.get(n); assert.deepStrictEqual([p.name, p.safe, p.column, p.w, p.h], [n, safe, column, 1080, h], n);
    assert.ok(p.label && !/-/.test(p.label) && p.why && p.why.length > 20, `${n}: a plain label and a line on where the numbers come from`);
    assert.ok(!p.paid && !p.disclaimer);
  }
  assert.deepStrictEqual(SA.get(), SA.get('instagram-reel'), 'Instagram Reels when no app is named');
  assert.deepStrictEqual(SA.get('TikTok').safe, SA.get('tiktok').safe); assert.strictEqual(SA.get('myspace'), null);
  // the two Reels presets are one set of numbers: Meta states them once
  assert.deepStrictEqual({ ...SA.get('facebook-reel'), name: 0, label: 0, why: 0 }, { ...SA.get('instagram-reel'), name: 0, label: 0, why: 0 });
});

t('a paid ad takes the larger margin on each edge, a disclaimer more at the bottom', () => {
  const ad = n => SA.get(n, { paid: true }), dis = n => SA.get(n, { paid: true, disclaimer: true });
  assert.deepStrictEqual(ad('instagram-reel').safe, { top: 269, bottom: 672, left: 65, right: 130 }, 'the organic right margin (130) is larger than the ad one (65), so it stays');
  assert.deepStrictEqual(ad('instagram-reel').column, { width: 200, fromY: 960 });
  assert.deepStrictEqual(ad('instagram-story').safe, { top: 269, bottom: 672, left: 65, right: 65 });
  assert.deepStrictEqual(ad('tiktok').safe, { top: 240, bottom: 660, left: 140, right: 140 }); assert.deepStrictEqual(ad('tiktok').column, { width: 300, fromY: 840 });
  assert.strictEqual(dis('instagram-reel').safe.bottom, 768); assert.strictEqual(dis('facebook-reel').safe.bottom, 768); assert.strictEqual(dis('instagram-story').safe.bottom, 768);
  assert.strictEqual(dis('tiktok').safe.bottom, 660, 'TikTok publishes no disclaimer number');
  assert.strictEqual(SA.get('instagram-reel', { disclaimer: true }).safe.bottom, 430, 'a disclaimer only counts on an ad');
  // no ad numbers are published for these two: the margins stay, and the preset says why
  for (const n of ['instagram-post', 'youtube-shorts']) { assert.deepStrictEqual(ad(n).safe, SA.get(n).safe); assert.ok(plain(ad(n).paidNote), n); assert.strictEqual(SA.get(n).paidNote, undefined); }
  assert.ok(ad('tiktok').paid && dis('tiktok').disclaimer);
});

t('safe-everywhere is the part every 9:16 app leaves clear', () => {
  const nine = SA.NAMES.filter(n => n !== 'safe-everywhere' && SA.get(n).h === 1920), e = SA.everywhere(), a = SA.everywhere({ paid: true });
  assert.deepStrictEqual(nine, ['instagram-reel', 'facebook-reel', 'instagram-story', 'tiktok', 'youtube-shorts'], 'the 4:5 post is another frame and is left out');
  for (const k of ['top', 'bottom', 'left', 'right']) { assert.strictEqual(e.safe[k], Math.max(...nine.map(n => SA.get(n).safe[k]))); assert.strictEqual(a.safe[k], Math.max(...nine.map(n => SA.get(n, { paid: true }).safe[k]))); }
  assert.deepStrictEqual(e.safe, { top: 250, bottom: 480, left: 140, right: 140 }); assert.deepStrictEqual(e.column, { width: 300, fromY: 840 });
  assert.deepStrictEqual(a.safe, { top: 269, bottom: 672, left: 140, right: 140 }); assert.strictEqual(SA.everywhere({ paid: true, disclaimer: true }).safe.bottom, 768);
  assert.deepStrictEqual(SA.get('safe-everywhere', { paid: true }), a);
  // inside it is inside every one of them
  const r = SA.rect('safe-everywhere'), inside = box(r.x0, r.y0, r.column.x0, r.y1);
  for (const n of nine) assert.ok(SA.check(inside, { preset: n }).ok && SA.check(inside, { preset: n, kind: 'title-open' }).ok, n);
});

t('the rect for each kind of thing, and the grid crops', () => {
  assert.deepStrictEqual(SA.rect('instagram-reel', 'text'), { x0: 65, x1: 950, y0: 250, y1: 1490, column: { x0: 880, x1: 1080, y0: 960, y1: 1490 } });
  assert.deepStrictEqual(SA.rect('instagram-reel', 'logo'), SA.rect('instagram-reel', 'text'), 'a logo is held as strictly as text');
  assert.deepStrictEqual(SA.rect('instagram-reel', 'face'), { x0: 65, x1: 950, y0: 250, y1: 1490, column: null }, 'a face is big and in the middle: the thin column is not counted');
  assert.deepStrictEqual(SA.rect('tiktok'), { x0: 140, x1: 940, y0: 160, y1: 1440, column: { x0: 780, x1: 1080, y0: 840, y1: 1440 } });
  assert.strictEqual(SA.rect('youtube-shorts').column, null, 'the 140 right margin already covers the rail'); assert.strictEqual(SA.rect('instagram-story').column, null);
  assert.deepStrictEqual(SA.rect(SA.get('instagram-reel', { paid: true })), { x0: 65, x1: 950, y0: 269, y1: 1248, column: { x0: 880, x1: 1080, y0: 960, y1: 1248 } });
  // a Reel's profile tile is the middle 1080x1440, a 4:5 post's the middle 1012x1350
  const g = SA.gridCrop('instagram-reel'); assert.deepStrictEqual(g, { x0: 0, x1: 1080, y0: 240, y1: 1680 }); assert.deepStrictEqual([g.x1 - g.x0, g.y1 - g.y0], [1080, 1440]);
  const pg = SA.gridCrop('instagram-post'); assert.deepStrictEqual([pg.x0, pg.x1 - pg.x0, pg.y1 - pg.y0], [34, 1012, 1350]);
  assert.strictEqual(SA.gridCrop('instagram-story'), null, 'Stories have no grid'); assert.strictEqual(SA.gridCrop('tiktok'), null); assert.deepStrictEqual(SA.gridCrop('safe-everywhere'), g);
  // the 4:5 post is the middle of the reel, as kit/exports.cjs lays a feed45 version out
  assert.deepStrictEqual({ ...SA.rect('instagram-post'), column: 0 }, { ...X.safeRect('feed45'), column: 0 }); assert.strictEqual(SA.get('instagram-post').y0, X.fixedY('feed45'));
  const r = SA.rect('instagram-post'); assert.ok(pg.x0 <= r.x0 && pg.x1 >= r.x1 && pg.y0 <= r.y0 && pg.y1 >= r.y1, 'the feed margins sit inside the grid tile');
  assert.throws(() => SA.rect('myspace'), /no safe area called "myspace"/);
});

t('the opening title stays inside the grid crop, because that is the profile tile', () => {
  // with the shipped numbers the margins are already inside the crop
  for (const n of SA.NAMES) { const a = SA.rect(n, 'title-open'), b = SA.rect(n, 'text'), g = SA.gridCrop(n); assert.deepStrictEqual(a, g ? { ...b, x0: Math.max(b.x0, g.x0), x1: Math.min(b.x1, g.x1), y0: Math.max(b.y0, g.y0), y1: Math.min(b.y1, g.y1) } : b, n); }
  // an app with small margins and a grid crop: the crop is what holds the title
  const p = { ...SA.get('tiktok'), gridCrop: SA.gridCrop('instagram-reel') };
  assert.strictEqual(SA.rect(p, 'text').y0, 160); assert.strictEqual(SA.rect(p, 'title-open').y0, 240);
  const c = SA.check(box(200, 180, 700, 330), { preset: p, kind: 'title-open' });
  assert.deepStrictEqual(c.edges, [{ edge: 'top', overBy: 60 }]); assert.strictEqual(c.plain, 'This opening title runs 60 px into the part your profile grid cuts off on TikTok. Move it down.');
  assert.ok(SA.check(box(200, 180, 700, 330), { preset: p, kind: 'text' }).ok, 'a later title is held by the margins only');
  const g = SA.gate([{ kind: 'title', text: 'Open', start: 0.2, end: 2, box: box(200, 180, 700, 330) }, { kind: 'title', text: 'Later', start: 6, end: 8, box: box(200, 180, 700, 330) }], { preset: p });
  assert.deepStrictEqual(g.fails.map(f => [f.what, f.at]), [['opening title "Open"', 0.2]]);
});

t('check: which edge, by how much, one plain sentence and a fix that fits', () => {
  assert.deepStrictEqual(SA.check(box(300, 300, 800, 600)), { ok: true, edges: [], plain: '', fix: null });
  // the case this was built for: a title low on the right, under the like and comment buttons
  const c = SA.check(box(600, 1100, 920, 1250), { what: 'title' });
  assert.deepStrictEqual(c.edges, [{ edge: 'column', overBy: 40 }]);
  assert.strictEqual(c.plain, 'This title runs 40 px into the like and comment buttons on Instagram Reels. Move it left or up.');
  assert.deepStrictEqual(c.fix, { dx: -40, dy: 0, scale: 1, box: box(560, 1100, 880, 1250) });
  assert.ok(SA.check(box(600, 700, 920, 900)).ok, 'the same place above the column is fine');
  assert.ok(SA.check(box(600, 1100, 920, 1250), { kind: 'face' }).ok, 'and a face there is fine');
  const each = [[box(300, 200, 800, 400), 'top', 50, 'the top bar', 'Move it down.'], [box(300, 1300, 800, 1560), 'bottom', 70, 'the caption area', 'Move it up.'],
    [box(20, 400, 500, 600), 'left', 45, 'the left margin', 'Move it right.'], [box(500, 400, 1000, 600), 'right', 50, 'the like and comment buttons', 'Move it left.']];
  for (const [b, edge, by, where, move] of each) { const r = SA.check(b); assert.deepStrictEqual(r.edges, [{ edge, overBy: by }]); assert.strictEqual(r.plain, `This text runs ${by} px into ${where} on Instagram Reels. ${move}`); }
  // two edges: both are listed, the sentence names the worse one and the fix clears both
  const two = SA.check(box(20, 150, 500, 400), { kind: 'logo' });
  assert.deepStrictEqual(two.edges, [{ edge: 'top', overBy: 100 }, { edge: 'left', overBy: 45 }]); assert.strictEqual(two.plain, 'This logo runs 100 px into the top bar on Instagram Reels. Move it down and right.');
  // too big to fit: smaller
  const big = SA.check(box(0, 1000, 1080, 1300), { preset: 'tiktok', what: 'card' });
  assert.ok(big.fix.scale < 1 && /^This card runs \d+ px into the like and comment buttons on TikTok\. Make it smaller/.test(big.plain), big.plain);
  // an ad, and a face
  assert.deepStrictEqual(SA.check(box(300, 1300, 800, 1480), { preset: 'instagram-reel', paid: true }).edges, [{ edge: 'bottom', overBy: 232 }]);
  assert.strictEqual(SA.check(box(300, 1300, 800, 1600), { kind: 'face' }).plain, 'Your face reaches 110 px into the caption area on Instagram Reels. Frame the shot so your face sits higher.');
  // a box measured from pixels may be a few px out
  assert.ok(!SA.check(box(300, 246, 800, 600)).ok && SA.check(box(300, 246, 800, 600), { tol: 6 }).ok);
  // every sentence is plain, and every fix is inside
  for (const n of SA.NAMES) for (const paid of [false, true]) for (const kind of ['text', 'logo', 'face', 'title-open']) for (const b of [box(0, 0, 1080, 1920), box(900, 1000, 1080, 1300), box(0, 0, 300, 200), box(700, 1500, 1075, 1900), box(400, 100, 700, 180)]) {
    const r = SA.check(b, { preset: n, paid, kind }); if (r.ok) continue;
    assert.ok(plain(r.plain) && r.plain.includes(SA.get(n).label) && r.edges.every(e => e.overBy > 0), `${n} ${kind}: ${r.plain}`);
    assert.ok(SA.check(r.fix.box, { preset: n, paid, kind, tol: 1 }).ok, `${n} ${kind}: the fix ${JSON.stringify(r.fix.box)} for ${JSON.stringify(b)} is still outside`);
  }
});

t('gate: art that fills the frame may bleed, text and logos fail, a face is a note', () => {
  const col = box(700, 1100, 1010, 1300), items = [
    { kind: 'background', text: 'B-roll', start: 0, end: 4, box: box(0, 0, 1080, 1920) },
    { kind: 'card', text: 'takeover', start: 4, end: 6, box: box(0, 0, 1080, 1920), fullBleed: true },
    { kind: 'title', text: 'Inside', start: 6, end: 8, box: box(200, 400, 800, 600) },
    { kind: 'title', text: 'Under the buttons', start: 8, end: 10, box: col },
    { kind: 'caption', text: 'too low', start: 10, end: 12, box: box(300, 1450, 800, 1560) },
    { kind: 'logo', text: 'AIgent', start: 12, end: 14, box: box(900, 60, 1060, 160) },
    { kind: 'card', text: 'chart', start: 14, end: 16, box: box(0, 600, 600, 1000) },
    { kind: 'face', start: 3, end: 3, box: box(300, 1300, 800, 1600) }];
  const g = SA.gate(items);
  assert.strictEqual(g.ok, false); assert.deepStrictEqual(g.fails.map(f => f.what), ['title "Under the buttons"', 'caption "too low"', 'logo "AIgent"', 'card "chart"']);
  assert.deepStrictEqual(g.fails.map(f => f.at), [8, 10, 12, 14]); assert.ok(g.fails.every(f => plain(f.plain)), JSON.stringify(g.fails.map(f => f.plain)));
  assert.strictEqual(g.fails[0].plain, 'This title runs 130 px into the like and comment buttons on Instagram Reels. Move it left.');
  assert.strictEqual(g.fails[2].plain, 'This logo runs 190 px into the top bar on Instagram Reels. Move it down and left.');
  assert.deepStrictEqual(g.notes.map(x => x.what), ['face'], 'no layout can move a face, so it is said, not failed');
  assert.deepStrictEqual(SA.gate(items.slice(0, 3)), { ok: true, fails: [], notes: [], preset: 'instagram-reel', label: 'Instagram Reels' });
  assert.ok(SA.gate([items[7]]).ok && SA.gate([]).ok && SA.gate(null).ok);
  // the same things for another app, and as an ad
  assert.ok(SA.gate([items[2]], { preset: 'tiktok' }).ok); assert.ok(!SA.gate([{ kind: 'caption', start: 1, box: box(200, 1200, 800, 1300) }], { paid: true }).ok);
});

t('the frame the layout pass reads and the zones the storyboard draws', () => {
  assert.deepStrictEqual(SA.frame(), { name: 'instagram-reel', w: 1080, h: 1920, y0: 0, safe: { top: 250, bottom: 430, left: 65, right: 130 }, column: { width: 200, fromY: 960 }, gridCrop: { x0: 0, x1: 1080, y0: 240, y1: 1680 } });
  assert.deepStrictEqual(SA.frame('instagram-story', { paid: true }), { name: 'instagram-story', w: 1080, h: 1920, y0: 0, safe: { top: 269, bottom: 672, left: 65, right: 65 }, column: null, gridCrop: null, paid: true });
  assert.strictEqual(SA.frame('instagram-post').y0, 285);
  assert.ok(!('exportFrame' in SA.frame()) && !('reframed' in SA.frame()), 'it is not an export frame');
  const b = SA.board('instagram-reel'), kinds = b.zones.map(z => z.kind);
  assert.deepStrictEqual(kinds, ['margin', 'margin', 'margin', 'margin', 'column', 'grid']); assert.deepStrictEqual([b.preset, b.label], ['instagram-reel', 'Instagram Reels']);
  assert.deepStrictEqual(b.zones[0], { kind: 'margin', label: 'the top bar', x: 0, y: 0, w: 100, h: 13.02 }); assert.deepStrictEqual(b.zones[5], { kind: 'grid', label: 'what your profile grid shows', x: 0, y: 12.5, w: 100, h: 75 });
  assert.deepStrictEqual(b.zones[4], { kind: 'column', label: 'the like and comment buttons', x: 81.48, y: 50, w: 6.48, h: 27.6 });
  for (const n of SA.NAMES) { const q = SA.board(n, { paid: true }); assert.ok(q.zones.every(z => z.x >= 0 && z.y >= 0 && z.x + z.w <= 100.01 && z.y + z.h <= 100.01 && z.label), n); assert.ok(plain(q.note) && q.presets.length === SA.NAMES.length); }
  assert.deepStrictEqual(SA.board('youtube-shorts').zones.map(z => z.kind), ['margin', 'margin', 'margin', 'margin']);
  assert.match(SA.board('youtube-shorts', { paid: true }).note, /YouTube publishes no ad safe zone/);
});

t('the choice of a job: saved, asked, and the flags it becomes', () => {
  assert.deepStrictEqual(SA.choice(), { preset: 'instagram-reel', paid: false, disclaimer: false });
  assert.deepStrictEqual(SA.choice({ preset: 'tiktok', paid: true }), { preset: 'tiktok', paid: true, disclaimer: false });
  assert.deepStrictEqual(SA.choice({ preset: 'tiktok', paid: true }, { paid: false }), { preset: 'tiktok', paid: false, disclaimer: false });
  assert.deepStrictEqual(SA.choice({ preset: 'tiktok' }, 'Safe-Everywhere'), { preset: 'safe-everywhere', paid: false, disclaimer: false });
  assert.deepStrictEqual(SA.choice(null, { disclaimer: true }), { preset: 'instagram-reel', paid: true, disclaimer: true }, 'a disclaimer is on an ad');
  assert.throws(() => SA.choice({ preset: 'myspace' }), /the platform must be one of instagram-reel, .*safe-everywhere/);
  assert.deepStrictEqual(SA.flags(null), []); assert.deepStrictEqual(SA.flags({}), ['--platform', 'instagram-reel']);
  assert.deepStrictEqual(SA.flags({ preset: 'tiktok', paid: true, disclaimer: true }), ['--platform', 'tiktok', '--paid-ad', '--ad-disclaimer']);
});

// a build folder as kit/reel.cjs leaves it
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'safe-areas-'));
const job = (name, caps, cut = { segs: [] }) => { const b = path.join(TMP, name, 'build'); fs.mkdirSync(b, { recursive: true }); fs.writeFileSync(path.join(b, 'cut.json'), JSON.stringify(cut)); fs.writeFileSync(path.join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n'); return b; };
const capsOf = b => { const s = fs.readFileSync(path.join(b, 'captions.js'), 'utf8'); return JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); };
const cutOf = b => JSON.parse(fs.readFileSync(path.join(b, 'cut.json'), 'utf8'));
const lay = (b, elements, ago = 0) => { const f = path.join(b, 'layout.json'); fs.writeFileSync(f, JSON.stringify({ elements })); if (ago) { const d = new Date(Date.now() - ago * 1000); fs.utimesSync(f, d, d); } };
const el = (kind, mode, text, start, final, more = {}) => ({ kind, mode, text, start, end: start + 2, action: 'none', takeover: false, box: final, final, hide: [], ...more });

t('a job: the frame goes into captions.js on every run, the choice into cut.json only when it was asked for', () => {
  const b = job('into', { flips: [{ start: 0.2, end: 2, text: 'hello', mode: 0 }] }), before = fs.readFileSync(path.join(b, 'cut.json'), 'utf8');
  const r = SA.intoBuild(b, {});
  assert.deepStrictEqual(r.pick, { preset: 'instagram-reel', paid: false, disclaimer: false }); assert.match(r.line, /^safe area: Instagram Reels\./);
  assert.deepStrictEqual(capsOf(b).safeFrame, SA.frame()); assert.ok(!('exportFrame' in capsOf(b)), 'exportFrame is another key, and is not set');
  assert.strictEqual(fs.readFileSync(path.join(b, 'cut.json'), 'utf8'), before, 'nothing asked: cut.json is left alone');
  const m = fs.statSync(path.join(b, 'captions.js')).mtimeMs; SA.intoBuild(b, {}); assert.strictEqual(fs.statSync(path.join(b, 'captions.js')).mtimeMs, m, 'nothing changed: nothing written');
  assert.match(SA.intoBuild(b, { preset: 'tiktok', paid: true }).line, /^safe area: TikTok, paid ad\./);
  assert.deepStrictEqual(cutOf(b).safe, { preset: 'tiktok', paid: true, disclaimer: false }); assert.deepStrictEqual(capsOf(b).safeFrame, SA.frame('tiktok', { paid: true }));
  // a later --rebuild with no flag keeps it; a platform named again is the whole choice, so it is organic again
  assert.deepStrictEqual(SA.intoBuild(b, {}).pick, { preset: 'tiktok', paid: true, disclaimer: false });
  assert.deepStrictEqual(SA.intoBuild(b, { preset: 'instagram-reel' }).pick, { preset: 'instagram-reel', paid: false, disclaimer: false }); assert.deepStrictEqual(capsOf(b).safeFrame, SA.frame());
  // captions somebody read already (Studio shows a draft as its next render lays it out): the app of the job, or the one picked since, which is the whole choice
  assert.deepStrictEqual(SA.intoCaps({ flips: [] }, { safe: { preset: 'tiktok', paid: true } }).safeFrame, SA.frame('tiktok', { paid: true })); assert.deepStrictEqual(SA.intoCaps({ flips: [] }, { safe: { preset: 'tiktok', paid: true } }, { preset: 'instagram-reel', paid: false, disclaimer: false }).safeFrame, SA.frame());
  assert.deepStrictEqual([SA.intoCaps({}, null, 'youtube-shorts').safeFrame, SA.intoCaps({ safeFrame: 'old' }, {}).safeFrame], [SA.frame('youtube-shorts'), SA.frame()]);
  assert.deepStrictEqual(SA.intoBuild(b, { disclaimer: true }).pick, { preset: 'instagram-reel', paid: true, disclaimer: true });
  assert.deepStrictEqual(capsOf(b).flips, [{ start: 0.2, end: 2, text: 'hello', mode: 0 }], 'the captions themselves are untouched');
  assert.throws(() => SA.intoBuild(b, { preset: 'myspace' }), /the platform must be one of/);
  // edited by hand as JavaScript allows (here a comment): the frame of the app named now still goes in, so the layout and the gate agree
  const capF = path.join(b, 'captions.js'); fs.writeFileSync(capF, fs.readFileSync(capF, 'utf8').replace('"flips": [', '"flips": [ // a word fixed by hand\n'));
  assert.throws(() => JSON.parse(fs.readFileSync(capF, 'utf8').replace(/^window\.CAPTIONS=|;\s*$/g, '')), SyntaxError, 'the file is no JSON any more');
  SA.intoBuild(b, { preset: 'tiktok' }); assert.deepStrictEqual(require('../kit/look.cjs').open(b).look.words.safeFrame, SA.frame('tiktok'), 'laid out for the app it now names');
  assert.strictEqual(SA.checkBuild(b).preset, 'tiktok');
});

t('a job that names no app is made for the app of its 9:16 export: --export tiktok lays it out for TikTok, and the gate judges TikTok', () => {
  assert.deepStrictEqual(['tiktok', 'shorts', 'reels', 'feed45', 'square', 'shorts,feed45', 'feed45,tiktok', ''].map(SA.appOf), [{ preset: 'tiktok' }, { preset: 'youtube-shorts' }, { preset: 'instagram-reel' }, null, null, { preset: 'youtube-shorts' }, { preset: 'tiktok' }, null], 'a 4:5 or 1:1 size names no app');
  const b = job('export-app', { flips: [{ start: 0.2, end: 2, text: 'hello', mode: 0 }] }), before = fs.readFileSync(path.join(b, 'cut.json'), 'utf8');
  assert.deepStrictEqual(SA.intoBuild(b, { exported: 'tiktok' }).pick, { preset: 'tiktok', paid: false, disclaimer: false }); assert.deepStrictEqual(capsOf(b).safeFrame, SA.frame('tiktok'));
  assert.strictEqual(fs.readFileSync(path.join(b, 'cut.json'), 'utf8'), before, 'it follows the export, so nothing is saved as their choice');
  // the export is kept in cut.json for a later --rebuild, and the gate reads the same
  fs.writeFileSync(path.join(b, 'cut.json'), JSON.stringify({ segs: [], export: 'tiktok,feed45' })); assert.strictEqual(SA.intoBuild(b, {}).pick.preset, 'tiktok'); assert.strictEqual(SA.checkBuild(b).preset, 'tiktok');
  assert.deepStrictEqual(SA.intoBuild(b, { exported: 'reels' }).pick.preset, 'instagram-reel', 'another export now: its app');
  // an app they named wins: now, or saved before
  assert.strictEqual(SA.intoBuild(b, { preset: 'youtube-shorts', exported: 'tiktok' }).pick.preset, 'youtube-shorts'); assert.strictEqual(SA.intoBuild(b, { exported: 'tiktok' }).pick.preset, 'youtube-shorts'); assert.strictEqual(SA.checkBuild(b).preset, 'youtube-shorts');
  assert.deepStrictEqual(SA.intoBuild(job('export-paid', { flips: [] }), { exported: 'tiktok', paid: true }).pick, { preset: 'tiktok', paid: true, disclaimer: false }, 'a paid ad for the app of the export');
});

t('a job before a render: what the plan places by itself is checked, the rest is said to need a render', () => {
  const good = job('plan-good', { flips: [{ start: 0.2, end: 2, text: 'hello', mode: 0 }, { start: 2, end: 4, text: 'Chart', mode: 13, x: 0.2, y: 0.3, w: 0.4, h: 0.2 }, { start: 5, end: 7, text: 'full', mode: 39, x: 0, y: 0, w: 1, h: 1 }] });
  const g = SA.checkBuild(good);
  assert.deepStrictEqual([g.ok, g.fails, g.measured, g.preset], [true, [], false, 'instagram-reel']);
  assert.strictEqual(g.plain, 'Nothing the plan places by itself is in the way on Instagram Reels. Where the captions and titles land is checked after a render.');
  // a sticker put low on the right, a caption line put in the caption area, a title put in the top bar
  const bad = job('plan-bad', { flips: [{ start: 3, end: 5, text: 'logo', mode: 5, x: 0.8, y: 0.6, w: 0.2, h: 0.1 }, { start: 6, end: 8, text: 'low', mode: 0, y: 1700 }, { start: 0.5, end: 2, text: 'Hi', mode: 7, y: 120 }] });
  const r = SA.checkBuild(bad);
  assert.strictEqual(r.ok, false); assert.deepStrictEqual(r.fails.map(f => [f.what, f.at]), [['logo "logo"', 3], ['caption "low"', 6], ['opening title "Hi"', 0.5]]);
  assert.strictEqual(r.fails[0].plain, 'This logo runs 200 px into the like and comment buttons on Instagram Reels. Move it left.');
  assert.strictEqual(r.plain, 'This logo runs 200 px into the like and comment buttons on Instagram Reels. Move it left. (at 3.0 s) 2 more like it.');
  // the same plan for another app, asked for now (Studio's pick before the next draft)
  assert.strictEqual(SA.checkBuild(bad, { asked: { preset: 'instagram-story' } }).fails[0].plain, 'This logo runs 60 px into the right margin on Instagram Stories. Move it left.', 'Stories have no button column');
  assert.strictEqual(SA.checkBuild(bad, { asked: 'tiktok' }).label, 'TikTok');
  // your face low in the frame is said once, and is not a failure
  const f = job('plan-face', { flips: [], faceTrack: { fps: 8, zones: Array.from({ length: 40 }, () => [340, 1250, 740, 1610, 1100]) } }), fr = SA.checkBuild(f);
  assert.deepStrictEqual([fr.ok, fr.notes.length, fr.faceMoments], [true, 1, 5]); assert.match(fr.plain, /Your face reaches 120 px into the caption area on Instagram Reels\. Frame the shot so your face sits higher\. \(at 0\.0 s\)$/);
});

t('a job after a render: the layout it measured is the judge, and a layout from an earlier render is not', () => {
  const b = job('render', { flips: [{ start: 3, end: 5, text: 'logo', mode: 5, x: 0.8, y: 0.6, w: 0.2, h: 0.1 }], safeFrame: SA.frame() });
  // the layout pass moved the logo in: the plan's own place no longer counts
  lay(b, [el('graphic', 5, 'logo', 3, box(664, 1152, 880, 1344), { action: 'safe-area' }), el('caption', 0, 'hello', 0.2, box(300, 1250, 780, 1400)), el('graphic', 8, 'CARD', 6, box(0, 0, 1080, 1920), { takeover: true })]);
  const ok = SA.checkBuild(b);
  assert.deepStrictEqual([ok.ok, ok.measured, ok.laidOut], [true, true, true]); assert.strictEqual(ok.plain, 'Every title, caption, logo and card is clear of the bars and buttons of Instagram Reels.');
  // something the pass could not fit (it never shrinks under 60%) is a failure, in plain words
  lay(b, [el('title', 7, 'A VERY WIDE TITLE', 8, box(65, 1000, 950, 1300)), el('graphic', 13, '42%', 3, box(700, 1100, 960, 1300))]);
  const r = SA.checkBuild(b);
  assert.deepStrictEqual(r.fails.map(f => f.what), ['title "A VERY WIDE TITLE"', 'graphic "42%"']); assert.strictEqual(r.fails[1].plain, 'This graphic runs 80 px into the like and comment buttons on Instagram Reels. Move it left.');
  // 4 px of measuring noise is not a failure
  lay(b, [el('caption', 0, 'hello', 0.2, box(61, 1250, 780, 1494))]); assert.ok(SA.checkBuild(b).ok);
  // the moments npm run verify measured count too, once settled; an entrance may pass through a zone
  lay(b, []); fs.writeFileSync(path.join(b, 'boxes.json'), JSON.stringify([{ t: 3.1, boxes: [{ kind: 'title', mode: 7, start: 3, end: 6, text: 'In', box: box(700, 1100, 1000, 1300) }] }, { t: 4, boxes: [{ kind: 'title', mode: 7, start: 3, end: 6, text: 'In', box: box(700, 1100, 1000, 1300) }, { kind: 'title', mode: 7, start: 3, end: 6, text: 'In', box: box(700, 1100, 1000, 1300) }] }]));
  assert.deepStrictEqual(SA.checkBuild(b).fails.map(f => [f.what, f.at]), [['title "In"', 3]]);
  fs.rmSync(path.join(b, 'boxes.json'));
  // a layout older than the captions is from an earlier render: back to what the plan places
  lay(b, [el('title', 7, 'old', 8, box(700, 1100, 1000, 1300))], 60); const old = SA.checkBuild(b);
  assert.deepStrictEqual([old.measured, old.fails.map(f => f.what)], [false, ['logo "logo"']]);
  assert.strictEqual(SA.checkBuild(b, { fresh: () => true }).measured, true, 'whoever knows better says so (kit/plan-check.mjs)');
  // a title the layout hid for most of its time to keep it off a close-up face is said in plain words, and is not a failure
  lay(b, [el('title', 7, 'Three things to know', 5.4, box(110, 250, 950, 794), { end: 7.6, action: 'safe-area+face-hide', hide: [[5.36, 5.73], [5.86, 7.61]] }), el('title', 7, 'brief', 9, box(200, 300, 800, 500), { action: 'face+face-hide', hide: [[9.1, 9.3]] })]);
  const sq = SA.checkBuild(b);
  assert.deepStrictEqual([sq.ok, sq.notes.map(x => x.what)], [true, ['title "Three things to know"']], 'hidden for a moment is not worth a line');
  assert.strictEqual(sq.notes[0].plain, 'This title is hidden most of the time: between the bars of Instagram Reels and your face there is no room for it. Make it shorter, or sit further from the camera.');
  assert.match(sq.plain, /^Every title, caption, logo and card is clear .* This title is hidden most of the time: .* \(at 5\.4 s\)$/);
  // a 4:5 or 1:1 export is a frame of its own and keeps its own margins, and so does an export from before the rule. A 9:16 export is laid out for
  // the app too (kit/safe-fit.cjs), and Studio lays every video out for one, so it is judged like any other
  const logo = { flips: [{ start: 3, end: 5, text: 'logo', mode: 5, x: 0.8, y: 0.6, w: 0.2, h: 0.1 }] };
  for (const [name, caps] of [['feed45', { exportFrame: X.frameOf('feed45'), safeFrame: SA.frame() }], ['reels', { exportFrame: X.frameOf('reels') }]]) { const xr = SA.checkBuild(job('export-' + name + (caps.safeFrame ? '' : '-old'), { ...logo, ...caps }));
    assert.deepStrictEqual([xr.ok, xr.export, xr.fails], [true, name, []]); assert.strictEqual(xr.plain, `Laid out for the ${name} export, which keeps its own margins.`); }
  const xr = SA.checkBuild(job('export', { ...logo, exportFrame: X.frameOf('reels'), safeFrame: SA.frame() }));
  assert.deepStrictEqual([xr.ok, xr.export, xr.fails.length], [false, undefined, 1]); assert.strictEqual(xr.plain, 'This logo runs 200 px into the like and comment buttons on Instagram Reels. Move it left. (at 3.0 s)');
  // a job made before the rule says so (npm run verify then asks for a rebuild instead of failing it)
  assert.strictEqual(SA.checkBuild(job('before', { flips: [] })).laidOut, false);
});

t('the plan check has the row, and fails it in plain words', async () => {
  const PC = await import('../kit/plan-check.mjs');
  const bad = job('row-bad', { flips: [{ start: 3, end: 5, text: 'logo', mode: 5, x: 0.8, y: 0.6, w: 0.2, h: 0.1 }] }), st = { ...PC.load(bad), build: bad };
  const row = PC.check(st).find(r => r.id === 'safe-area');
  assert.deepStrictEqual([row.ok, row.measured, row.time, row.fix], [false, true, 3, null]); assert.strictEqual(row.selection, 'Clear of the bars and buttons of Instagram Reels');
  assert.strictEqual(row.note, 'This logo runs 200 px into the like and comment buttons on Instagram Reels. Move it left. (at 3.0 s)');
  const good = job('row-good', { flips: [{ start: 0.2, end: 2, text: 'hello', mode: 0 }] }), g = PC.check({ ...PC.load(good), build: good }).find(r => r.id === 'safe-area');
  assert.strictEqual(g.ok, true); assert.match(g.note, /checked after a render\.$/);
  // a render's layout counts only while it is about this cut and these captions (render-sig.json, as the other render checks)
  lay(good, [el('title', 7, 'low', 8, box(700, 1100, 1000, 1300))]);
  assert.strictEqual(PC.check({ ...PC.load(good), build: good }).find(r => r.id === 'safe-area').ok, false);
  fs.writeFileSync(path.join(good, 'render-sig.json'), JSON.stringify({ cut: 'x', captions: 'y' }));
  assert.strictEqual(PC.check({ ...PC.load(good), build: good }).find(r => r.id === 'safe-area').ok, true, 'the cut changed since that render: its layout no longer counts');
});

t('where the kit\'s export presets differ from these, on purpose', () => {
  // kit/exports.json keeps its own numbers. The layout of a 9:16 export takes the larger margin of the two on each edge
  // (kit/safe-fit.cjs), so where a preset here asks for more, it gets it. Each preset names the export for the same app,
  // and this is the whole list of differences: change either file and this list has to change too.
  const diff = {};
  for (const [n, p] of Object.entries(DATA.presets)) { if (!p.export) continue; const e = X.get(p.export), s = SA.get(n).safe; assert.ok(e, `${n}: no export called ${p.export}`); assert.deepStrictEqual([e.w, e.h], [SA.get(n).w, SA.get(n).h]);
    for (const k of ['top', 'bottom', 'left', 'right']) if (e.safe[k] !== s[k]) (diff[`${n} / ${p.export}`] = diff[`${n} / ${p.export}`] || []).push(`${k} ${s[k]} here, ${e.safe[k]} in the export`); }
  assert.deepStrictEqual(diff, {
    'instagram-reel / reels': ['top 250 here, 220 in the export', 'bottom 430 here, 420 in the export', 'left 65 here, 60 in the export', 'right 130 here, 120 in the export'],
    'tiktok / tiktok': ['bottom 480 here, 440 in the export', 'left 140 here, 60 in the export'],
    'youtube-shorts / shorts': ['top 150 here, 160 in the export', 'bottom 420 here, 380 in the export', 'left 140 here, 60 in the export'],
  });
  assert.deepStrictEqual(SA.get('instagram-post').safe, X.get('feed45').safe, 'the 4:5 post is the feed45 export, to the pixel');
  // skills/aigent-studio/safe-areas.md tells people about them
  const doc = fs.readFileSync(path.join(ROOT, 'skills', 'aigent-studio', 'safe-areas.md'), 'utf8');
  for (const n of ['reels', 'tiktok', 'shorts', 'feed45']) assert.ok(doc.includes('`' + n + '`'), `safe-areas.md does not mention the ${n} export`);
});

t('the sources are named, with a link and the day they were checked', () => {
  assert.ok(DATA.sources.length >= 5);
  for (const s of DATA.sources) { assert.ok(s.title && s.title.length > 8 && /^https:\/\/[a-z0-9.-]+\//.test(s.url + '/') && /^\d{4}-\d{2}-\d{2}$/.test(s.checkedOn) && s.backs && s.backs.length > 20, JSON.stringify(s)); assert.ok(!/—/.test(JSON.stringify(s))); }
  assert.ok(DATA.sources.some(s => /facebook\.com\/business\/ads-guide/.test(s.url)) && DATA.sources.some(s => /tiktok/i.test(s.title)) && DATA.sources.some(s => /YouTube/.test(s.title)) && DATA.sources.some(s => /Mosseri/.test(s.title)));
  assert.strictEqual(DATA.checkedOn, '2026-12-04'); assert.ok(/Will's Instagram chart/.test(DATA.measured));
  const head = fs.readFileSync(path.join(KIT, 'safe-areas', 'index.cjs'), 'utf8').slice(0, 2600);
  for (const w of ['Meta Ads Guide', 'TikTok', 'YouTube publishes nothing', '2026-12-04', 'measured']) assert.ok(head.includes(w), `the header of index.cjs does not say "${w}"`);
  for (const p of Object.values(DATA.presets)) assert.ok(p.label && p.why, JSON.stringify(p).slice(0, 60));
});

t('the module keeps to itself: one door, no look of its own', () => {
  const files = fs.readdirSync(path.join(KIT, 'safe-areas'));
  assert.deepStrictEqual(files.sort(), ['build.cjs', 'index.cjs', 'presets.json']);
  let lines = 0;
  for (const f of files) { const s = fs.readFileSync(path.join(KIT, 'safe-areas', f), 'utf8'); lines += s.split('\n').length - 1;
    assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|font-family|\bfont\s*[:=]|fillStyle|strokeStyle/i.test(s), `${f}: a color or a font`);
    for (const m of s.matchAll(/require\(\s*'([^']+)'\s*\)/g)) assert.ok(['fs', 'path', './presets.json', './index.cjs', './build.cjs', ...(f === 'build.cjs' ? ['../look.cjs'] : [])].includes(m[1]), `${f} requires ${m[1]}`); } // the frame is a setting of the words: build.cjs reads and writes it through kit/look.cjs
  assert.ok(lines <= 400, `kit/safe-areas has ${lines} lines`);
  const head = fs.readFileSync(path.join(KIT, 'safe-areas', 'index.cjs'), 'utf8').slice(0, 4000); assert.ok(/^\W*In:/m.test(head) && /^\W*Out:/m.test(head), 'index.cjs says what goes in and what comes out');
  // everyone else comes in through index.cjs
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.name === 'node_modules' || e.name === 'public' || e.name === 'safe-areas' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : /\.(cjs|mjs|js|html)$/.test(e.name) ? [path.join(d, e.name)] : []);
  const users = [];
  for (const f of [...walk(KIT), ...walk(path.join(ROOT, 'tests'))]) for (const m of fs.readFileSync(f, 'utf8').matchAll(/['"`]([^'"`\n]*safe-areas\/[^'"`\n]*)['"`]/g)) { users.push(path.relative(ROOT, f)); if (!f.endsWith('safe-areas.test.cjs')) assert.ok(/safe-areas\/index\.cjs$/.test(m[1]), `${path.relative(ROOT, f)} reaches into ${m[1]}`); }
  for (const f of ['kit/reel.cjs', 'kit/verify.mjs', 'kit/plan-check.mjs', 'kit/studio/storyboard.mjs', 'kit/studio/core.mjs']) assert.ok(users.includes(f), `${f} does not use the module`);
  // the three big files only call it
  const reel = fs.readFileSync(path.join(KIT, 'reel.cjs'), 'utf8'); assert.ok(reel.includes(".intoBuild(build, { preset: opt('platform'), paid: flag('paid-ad'), disclaimer: flag('ad-disclaimer'), exported: EXPORT })") && !/exportFrame = .*safe/.test(reel));
});

t('"Show safe zones" is boxes on the page: no draft, sample or render can read the switch', () => {
  const a = fs.readFileSync(path.join(KIT, 'studio', 'web', 'static', 'chat.html'), 'utf8'), b = fs.readFileSync(path.join(KIT, 'studio', 'public', 'chat.html'), 'utf8');
  const link = /<\/style>\s*<link rel="stylesheet" crossorigin href="\/assets\/[^"]+">\s*<\/head>/;
  assert.strictEqual(b.replace(link, '</style></head>'), a, 'the two copies of chat.html are the same but for the stylesheet link');
  const fn = a.slice(a.indexOf('function safeZones('), a.indexOf('function drawBoard()')); assert.ok(fn.length > 400 && a.indexOf('function safeZones(') > 0, 'safeZones sits right before drawBoard');
  assert.ok(/Show safe zones/.test(fn) && /type="checkbox" id="szon"/.test(fn) && /localStorage\.getItem\('studio\.safeZones'\)/.test(fn), 'a checkbox, remembered in this browser');
  assert.ok(!/canvas|getContext|drawImage|toDataURL|toBlob/.test(fn), 'nothing is painted: the zones are elements laid over the pictures');
  assert.ok(/\.sz\{display:none;position:absolute;[^}]*pointer-events:none/.test(a) && /\.szon \.sz\{display:block\}/.test(a), 'hidden until the switch is on, and never in the way of a click');
  // the switch itself: this browser's storage and a redraw, nothing sent
  const sw = fn.slice(fn.indexOf("if(e.target.id==='szon')"), fn.indexOf("if(e.target.id==='szpre')"));
  assert.ok(/localStorage\.setItem\('studio\.safeZones'/.test(sw) && !/post\(|api\(|fetch\(|XMLHttpRequest|sendBeacon/.test(sw), 'the switch is not sent to Studio: ' + sw);
  // the only thing the block sends is the app picked in the list beside it, which is the rule itself, not the drawing
  assert.deepStrictEqual([...fn.matchAll(/post\('([^']+)',\{([^}]*)/g)].map(m => [m[1], m[2]]), [['/api/state', 'safe:{preset:e.target.value']]);
  // and nothing outside the two pages knows the switch
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.name === 'node_modules' || e.name === 'assets' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const knows = [...walk(KIT), ...walk(path.join(ROOT, 'effects')).filter(f => !f.includes('.venv'))].filter(f => /\.(cjs|mjs|js|jsx|html|py|json|css)$/.test(f) && /studio\.safeZones|\bszon\b|safeZones\(/.test(fs.readFileSync(f, 'utf8'))).map(f => path.relative(ROOT, f).split(path.sep).join('/'));
  assert.deepStrictEqual(knows.sort(), ['kit/studio/public/chat.html', 'kit/studio/web/static/chat.html']);
  // what a render does read is the frame (captions.js safeFrame), and it only moves things: it draws no zone
  const ov = fs.readFileSync(path.join(KIT, 'overlay.html'), 'utf8'), uses = ov.split('\n').filter(l => /safeFrame|safeExtra|EXPF\.column|EXPF\.gridCrop/.test(l) && !/^\s*\/\//.test(l));
  assert.ok(uses.length >= 4 && uses.every(l => !/fillRect|strokeRect|fillText|strokeText|drawImage|ctx\.(fill|stroke)\(/.test(l)), 'the layout pass draws a zone: ' + uses.find(l => /fillRect|strokeRect|fillText|strokeText|drawImage/.test(l)));
  for (const f of ['render.mjs', 'assemble.cjs', 'framecap.mjs']) assert.ok(!/safeFrame|safe-areas|safeZones/.test(fs.readFileSync(path.join(KIT, f), 'utf8')), `${f} has no business with the zones`);
  const board = SA.board('instagram-reel'); assert.ok(!JSON.stringify(board).includes('#') && !/color|rgb/i.test(JSON.stringify(board.zones)), 'the board gives places, the page gives the look');
});

(async () => {
  let n = 0;
  try { for (const [name, fn] of tests) { await fn(); n++; console.log('ok ' + name); } }
  finally { fs.rmSync(TMP, { recursive: true, force: true }); }
  console.log(`SAFE AREAS PASS (${n} tests)`);
})().catch(e => { console.error(e); process.exit(1); });
