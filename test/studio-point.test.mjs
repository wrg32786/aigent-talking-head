// Pointing at the picture on the new Studio page (kit/studio/web/src/studio/point.js, PointOverlay.jsx), with no Chrome:
// a click is a spot in the picture itself, never in the bars beside it (the chat page's spot); a drag is a region with a
// grab of the frame; a spot goes to POST /api/point and a region to POST /api/comment, straight from the picture or
// pinned to the chat box as a chip that goes with the person's words.
// Run: node --test test/studio-point.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pointT } from '../kit/studio/web/src/studio/board.js';
import { spot, region, boxAt, pinBox, chipOf, routeOf, MIN_DRAG } from '../kit/studio/web/src/studio/point.js';

const SRC = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit', 'studio', 'web', 'src', 'studio'), read = f => readFileSync(join(SRC, f), 'utf8');

test('a spot is where the click is in the picture, and nothing in the bars beside a picture that does not fill its box', () => {
  // a 1080 by 1920 reel in a 400 by 400 box: the picture is 225 wide, centred, with 87.5 px bars each side
  const box = { left: 100, top: 50, width: 400, height: 400 };
  assert.deepStrictEqual(spot(box, 1080, 1920, 300, 250), { x: 0.5, y: 0.5 });
  assert.deepStrictEqual(spot(box, 1080, 1920, 187.5, 50), { x: 0, y: 0 });
  assert.strictEqual(spot(box, 1080, 1920, 150, 250), null, 'the bar on the left');
  assert.strictEqual(spot(box, 1080, 1920, 450, 250), null, 'the bar on the right');
  assert.deepStrictEqual(spot({ left: 0, top: 0, width: 200, height: 100 }, 0, 0, 50, 25), { x: 0.25, y: 0.25 }, 'no size yet: the box is the picture');
  // and back: a region drawn where it is in the picture
  assert.deepStrictEqual(boxAt(box, 1080, 1920, { x: 0.5, y: 0.5, w: 0.2, h: 0.1 }), { left: 200, top: 200, width: 45, height: 40 });
});

test('a drag is a region; a small one is a click', () => {
  assert.deepStrictEqual(region({ x: 0.6, y: 0.5 }, { x: 0.3, y: 0.2 }), { x: 0.3, y: 0.2, w: 0.3, h: 0.3 });
  assert.strictEqual(region({ x: 0.5, y: 0.5 }, { x: 0.5 + MIN_DRAG / 2, y: 0.7 }), null);
  assert.strictEqual(region(null, { x: 1, y: 1 }), null);
  assert.deepStrictEqual(pinBox(1400, 880, 1440, 900), { left: 1136, top: 742 }, 'the box stays in the window');
  assert.deepStrictEqual(pinBox(0, 0, 1440, 900), { left: 14, top: 10 });
});

test('a spot goes to /api/point and a region with its grab to /api/comment, as the routes read them', () => {
  const s = { t: 9, x: 0.6, y: 0.48, card: 3, what: 'your face' }, r = { t: 9.2, region: { x: 0.3, y: 0.2, w: 0.3, h: 0.2 }, video: 'jobs/j/reel-v4.mp4', image: 'data:image/jpeg;base64,AAAA' };
  assert.deepStrictEqual(routeOf(s, ' bigger '), ['/api/point', { t: 9, x: 0.6, y: 0.48, text: 'bigger' }]);
  assert.deepStrictEqual(routeOf(r, 'take this out'), ['/api/comment', { text: 'take this out', t: 9.2, region: r.region, video: 'jobs/j/reel-v4.mp4', image: 'data:image/jpeg;base64,AAAA' }]);
  assert.deepStrictEqual(routeOf({ t: 1, region: r.region }, 'x')[1], { text: 'x', t: 1, region: r.region }, 'no grab, no video: neither is sent');
  assert.strictEqual(chipOf(s), 'A spot, card 3 at 0:09.0: your face');
  assert.strictEqual(chipOf(r), 'A region of the frame, at 0:09.2');
});

test('the page: the crosshair works from the keyboard, the box is named, and a pinned point goes with the chat box\u2019s words', () => {
  const po = read('PointOverlay.jsx');
  assert.match(po, /role="application" aria-label="Point at the picture\. Click a spot or drag round an area; or move with the arrow keys and press Enter, and press Space first to mark one corner of an area\. Escape closes\."/);
  assert.match(po, /ArrowLeft: \[-d, 0\], ArrowRight: \[d, 0\], ArrowUp: \[0, -d\], ArrowDown: \[0, d\]/);
  assert.match(po, /if \(e\.key === 'Enter'\) \{ e\.preventDefault\(\); const b = box\(\)/);
  assert.match(po, /role="dialog" aria-modal="false" aria-labelledby="pt-what"/);
  assert.match(po, /<label htmlFor="pt-say">What should change here\?<\/label>/);
  assert.match(po, /call\(`\/api\/point\?t=\$\{t\}&x=\$\{p\.x\}&y=\$\{p\.y\}`\)/, 'what is at a spot is the server\u2019s reading');
  const rail = read('ChatRail.jsx'), app = read('App.jsx');
  assert.match(rail, /await \(pinned \? sendPinned\(t\) : send\(t\)\)/);
  assert.match(rail, /aria-label="Take the pinned point out of the chat box"/);
  assert.match(app, /const sendPinned = async words => \{ try \{ await sendPoint\(\.\.\.routeOf\(pinned, words\)\); setPinned\(null\); return true; \}/);
});

test('pointing starts from a card and from an enlarged frame too, on the moment it shows', () => {
  const c = { n: 5, start: 15.4, end: 16.8, previews: [{ at: 15.9, file: 'a.jpg' }] };
  assert.deepStrictEqual([pointT(c, 16.2), pointT(c, null), pointT({ n: 5, start: 15.4, end: 16.8 }, undefined)], [16.2, 15.9, 15.4], 'the moment on screen, else its first picture\u2019s, else its start');
  assert.match(read('Watch.jsx'), /pointAt\(t\) \{ if \(L && L\.old\) return point\(t\); return known\(\(\) => \{ if \(short\(t\) \|\| !point\(\)\) return false; apiRef\.current\.seek\(t\); return true; \}\); \}/, 'a point that waits, or no video: the player stays where it is; a video of an older draft says so');
  assert.match(read('Watch.jsx'), /if \(v\.duration > 0\) \{ later\.current = null; return fn\(\); \} later\.current = fn; return true;/, 'before its length is known, a moment waits for it');
  assert.match(read('Watch.jsx'), /onLoadedMetadata=\{\(\) => later\.current && known\(later\.current\)\}/); assert.match(read('Watch.jsx'), /seen\.current = \{\}; stopAt\.current = null; later\.current = null;/, 'and is dropped with its video');
  assert.match(read('Watch.jsx'), /const point = t => \{[^\n]*!b\.ready\) return false; if \(L\.old\) \{ onOld\(t\); return false; \}/, 'so do Point at something and C, which start here');
  assert.match(read('Storyboard.jsx'), /if \(t != null\) return missed\(t, text\); S\.note\(text\); setMiss\(\{ n: null, text \}\)/, 'asked for at the player, it is said at the player: the page does not go to a card');
  assert.match(read('Watch.jsx'), /src = \(aiming && shown\.current\) \|\| videoUrl\(p\); shown\.current = src;/, 'an open crosshair keeps the video it was opened on'); assert.match(read('Storyboard.jsx'), /video = videoUrl\(b && b\.preview\), missed/, 'what a card says of the video goes with that video');
  for (const own of [/pause\(\) \{ const v = vid\.current; later\.current = null;/, /seek\(t, by\) \{[^\n]*stopAt\.current = null; later\.current = null; v\.currentTime/, /onPlay=\{\(\) => \{ later\.current = null; \}\} onPause=\{\(\) => \{ stopAt\.current = null; later\.current = null; paused\(\); \}\}/]) assert.match(read('Watch.jsx'), own, 'a waiting moment goes when the person moves the video themselves');
  assert.match(read('Watch.jsx'), /if \(!\(end > 0\) \|\| t < end\) return false; onShort\(end, t\); return true;/, 'a moment after the end of a short sample is said, never taken for its last frame');
  assert.match(read('Watch.jsx'), /playCard\(c\) \{ return known\(\(\) => \{\r?\n\s+const v = vid\.current; if \(short\(c\.start\)\) return false;/);
  assert.match(read('board.css'), /\.astryx-lightbox div:has\(> div > div > \.astryx-text \.lb-cap\) \{ block-size: auto; \}/, 'the band under an enlarged frame is as tall as its buttons: on a phone Point at this frame was under the edge');
  // said in the chat and on the card itself, which can be thousands of pixels under the chat
  const sb = read('Storyboard.jsx'); assert.match(sb, /missed = \(t, text\) => \{ S\.note\(text\); setMiss\(\{ n: \(b\.cards\.findLast\(c => c\.start <= t\) \|\| b\.cards\[0\]\)\.n, text \}\); \};/); assert.match(sb, /useEffect\(\(\) => setMiss\(null\), \[video\]\);/); assert.match(sb, /miss=\{miss && miss\.n === c\.n \? miss : null\}/);
  assert.match(read('BoardCard.jsx'), /useEffect\(\(\) => \{ p\.current\.scrollIntoView\(\{ block: 'nearest' \}\); \}, \[miss\]\);/, 'an effect hands React nothing back: a scroll answers with a promise in Chrome, and the page went blank');
  assert.match(read('BoardCard.jsx'), /onClick=\{\(\) => watch\.current\.pointAt\(pointT\(c, watch\.current\.watching\(c\.n\)\)\)\}><Icon n="aim" \/>Point at card \{c\.n\}<\/button>/);
  assert.match(read('FrameViewer.jsx'), /\{onPoint && f\.at != null && <button[^>]*onClick=\{\(\) => \{ stop\(\); onPoint\(f\.at\); \}\}><Icon n="aim" \/>Point at this frame<\/button>\}/);
  assert.match(read('Storyboard.jsx'), /if \(lb \|\| aimAt\.current == null\) return;/, 'the picture closes first, then the crosshair opens');
});

test('the box never stands over other controls: it closes when the focus leaves it or the stage scrolls under it', () => {
  const po = read('PointOverlay.jsx');
  assert.match(po, /const timer = setTimeout\(\(\) => window\.addEventListener\('scroll', off, true\), 150\);/, 'the stage\u2019s scroll closes it');
  assert.match(po, /const off = e => \{ const s = e\.target; if \(s === document \|\| \(s && s\.contains && s\.contains\(el\.current\)\)\) leave\(false\); \};/, 'only the stage\u2019s or the page\u2019s scroll, never the chat\u2019s');
  assert.match(po, /onKeyDown=\{key\} onBlur=\{blur\}>/, 'the crosshair and the box both watch the focus');
  assert.match(po, /if \(!box \|\| \(a && a !== document\.body && \(box\.contains\(a\) \|\| \(ptRef\.current && ptRef\.current\.contains\(a\)\)\)\)\) return; leave\(true\);/);
  assert.match(po, /<div ref=\{ptRef\} tabIndex=\{-1\} className="pt"/, 'a click on the box\u2019s own text keeps the focus in it');
});

test('an area without a drag, and nothing typed is lost', () => {
  const po = read('PointOverlay.jsx');
  assert.match(po, /if \(e\.key === ' '\) \{ e\.preventDefault\(\); return setCorner\(c => \(c \? null : \{ \.\.\.cross \}\)\); \}/, 'Space marks a corner');
  assert.match(po, /r = corner && region\(corner, cross\);[^\n]*place\(r \? \{ region: r \} : \{ \.\.\.cross \}/, 'Enter places the area from the corner');
  assert.match(po, /if \(area\) \{ setCorner\(a\); setCross\(a\); return; \}/, 'Mark an area: a first click is a corner');
  assert.match(po, />Mark an area<\/button>/);
  assert.match(po, /const leave = keep => \{ if \(gone\.current\) return; gone\.current = true; const words = textRef\.current\.trim\(\); if \(pinRef\.current && words\) \{ onClose\(keep\); onPin\(pinRef\.current, words, false\); \} else onClose\(keep\); \};/);
  assert.match(po, /onClick=\{\(\) => \{ const words = text\.trim\(\); gone\.current = true; onClose\(true\); onPin\(pin, words, true\); \}\}>Pin to the chat box/);
  assert.match(read('App.jsx'), /const pin = \(p, words, focus = true\) => \{ setPinned\(p\); if \(words\) setText\(/);
});

test('one point waits in the chat box at a time; the steps of an area are said; the mark is drawn once the crosshair is on screen', () => {
  const app = read('App.jsx'), w = read('Watch.jsx'), po = read('PointOverlay.jsx');
  assert.match(w, /if \(pinWaiting\) \{ onPinWaiting\(\); return false; \}/, 'pointing again with a point waiting says so instead');
  assert.match(app, /const pointWaits = \(\) => \{ S\.note\('A point already waits in the chat box\. Send it, or take it out, before you point again\.'\); showSay\(\); \};/);
  assert.match(app, /pinWaiting=\{!!pinned\} onPinWaiting=\{pointWaits\}/);
  assert.match(po, /if \(e\.key === 'Enter' && area && !corner\) \{ e\.preventDefault\(\); return setCorner\(\{ \.\.\.cross \}\); \}/, 'in area mode Enter marks the first corner');
  assert.match(po, /<p className="vh" role="status">\{corner \? 'Corner marked\. Move to the other corner and press Enter\.' : area \?/);
  assert.match(po, /const ro = new ResizeObserver\(\(\) => redraw\(n => n \+ 1\)\); ro\.observe\(el\.current\);/);
});

test('a point sent from its box, or pinned, is finished first: closing it never pins it a second time', () => {
  const po = read('PointOverlay.jsx');
  assert.match(po, /try \{ await send\(\.\.\.routeOf\(pin, words\)\); gone\.current = true; onClose\(\); \}/);
  assert.match(po, /onClick=\{\(\) => \{ const words = text\.trim\(\); gone\.current = true; onClose\(true\); onPin\(pin, words, true\); \}\}/);
  assert.match(read('point.css'), /\.aim:focus-visible \{ outline: 2px solid var\(--mat-accent\);/, 'the crosshair\u2019s ring keeps its colour on the dark mat in both themes');
});
