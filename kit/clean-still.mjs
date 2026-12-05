// Pictures that are shown over the video, without what does not belong there: the picture of somebody's video with its play button, and the faces of strangers. A web
// page loses them, closes up, and keeps its own header, name, logo and text. Any other picture that has one is not used, and the storyboard says so when one is in it all
// the same. kit/still_check.py finds them. Nobody can tell a speaker's face from a stranger's here, so asIs keeps a page or a picture as it is.
// In: an open web page, a picture file, or a build with its cutaways
// Out: what was taken out of the page, why the picture cannot be used, or one flag for each cutaway that has one
// The fine print of a page goes too, always: a price, a member count, a guarantee, a discount, a countdown (FINE). How a page is then shown: kit/page-card.mjs
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { basename, isAbsolute, join, resolve } from 'path';

// words whose lines no page shows over a video, whoever asks. asIs keeps them, like the rest of a page somebody asked to see as it is
export const FINE = ['$', '€', '£', 're:\\d\\s?\\/\\s?(?:mo|month|yr|year|week)\\b', 'per month', 'per year', 're:\\d[\\d.,]*\\s?[km]?\\+?\\s+members?\\b', 'money back', 'money-back', 'guarantee', 'guaranteed', 'refund', 'refunds', 're:\\d\\s?%\\s?off\\b', 'discount', 'coupon', 'ends in', 'expires in', 'days left', 'hours left'];
const PICTURE = /\.(jpe?g|png|webp)$/i, PLAYERS = ['youtube', 'youtu.be', 'vimeo', 'wistia', 'loom.com'].map(h => `iframe[src*="${h}"]`).join();
// [{ w, h, marks }] for pictures and clips ("clip.mp4@2.5"), or none where the picture tools are missing
async function look(files) { try { const { py } = await import('./logo-fetch.mjs'); return (await py('still_check.py', files, 90e3)).pictures; } catch { return files.map(() => null); } }
// big enough that people see it: an icon in a button is no video, and somebody far away is nobody
const seen = p => (p ? p.marks.filter(m => m.w >= p.w * (m.what === 'play' ? 0.018 : 0.05)) : []);
const SAYS = { play: 'the picture of a video, with its play button', face: "a stranger's face", fine: 'its fine print' }, why = marks => { const m = marks.find(x => x.what === 'play') || marks[0]; return m ? SAYS[m.what] : null; };

// ---------- in the page ----------
// marks: where they are, in points from the top of the page. Each goes with its picture and the box round that. One that a headline lies on keeps its place, in a plain color
function takeOut([marks, players]) {
  const all = [...document.body.querySelectorAll('*')], HEAD = 'h1,h2,header,nav', at = e => { const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; }, size = b => b.w * b.h;
  const mid = b => [b.x + b.w / 2, b.y + b.h / 2], holds = (b, [x, y]) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h, says = e => (e.innerText || '').replace(/[\d:\s]/g, '');
  const picture = e => /^(IMG|VIDEO|IFRAME|CANVAS)$/.test(e.tagName) || /url\(/.test(getComputedStyle(e).backgroundImage), B = all.filter(picture).map(e => ({ e, b: at(e) })).filter(x => size(x.b) > 0).sort((p, q) => size(p.b) - size(q.b));
  const found = [...all.filter(e => e.matches(players)).map(e => ({ what: 'play', e, b: at(e) })).filter(x => size(x.b) > 0), ...marks.map(m => {
    const c = mid(m), play = m.what === 'play', hit = B.find(({ b }) => holds(b, c) && (play ? b.w > m.w * 3 && b.h > m.h * 2 && Math.abs(c[0] - mid(b)[0]) < b.w * 0.2 && Math.abs(c[1] - mid(b)[1]) < b.h * 0.25 : b.w > m.w * 0.8 && b.h > m.h * 0.8)); // a play button sits in the middle of its picture
    return hit && { ...m, ...hit, c };
  }).filter(Boolean)];
  const out = found.map(({ what, e, b, c, w }) => {
    const head = all.find(x => x.matches(HEAD) && size(at(x)) > 0 && holds(b, mid(at(x))));
    if (head) return () => { // the header of the page over a picture
      const [r, g, u] = getComputedStyle(head).color.match(/[\d.]+/g).map(Number), plain = r * 0.3 + g * 0.59 + u * 0.11 > 140 ? '#17181b' : '#f5f5f3';
      if (/^(IMG|VIDEO|IFRAME|CANVAS)$/.test(e.tagName)) { e.style.visibility = 'hidden'; e = e.parentElement; } e.style.background = plain;
      if (what === 'play' && c) for (const x of all) { const q = at(x); if (q.w < w * 6 && holds(q, c)) x.style.visibility = 'hidden'; }
    };
    const alone = p => !B.some(x => p.contains(x.e) && !e.contains(x.e) && size(x.b) > size(b) * 0.5); // the small pictures under a video go with it, another one as big stays
    for (let p = e.parentElement; p && p !== document.body && !p.querySelector(HEAD) && size(at(p)) < size(b) * (says(p) ? 1.4 : 2.5) && alone(p); p = p.parentElement) e = p;
    return () => e.style.setProperty('display', 'none', 'important');
  });
  out.forEach(f => f()); return found.map(x => x.what);
}
// how a word is looked for in a text. "$" is every price, also one in two pieces, and "re:" starts a pattern of our own
export const wordRe = t => (t.startsWith('re:') ? t.slice(3) : /^[$€£]$/.test(t) ? `\\${t}\\s*\\d|\\d\\s*\\${t}` : (/^\w/.test(t) ? '\\b' : '') + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (/\w$/.test(t) ? '\\b' : ''));
// the lines of the page that say one of these words ([[word, its pattern]]), with the box they are alone in and the number beside them. Code is left as it is
function leaveOut(texts) {
  const all = [...document.body.querySelectorAll('*')].filter(e => e.getClientRects().length && !/^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName) && !e.closest('pre,code')), says = e => (e.innerText || '').trim();
  return texts.filter(([, src]) => {
    const re = new RegExp(src, 'i'), on = e => re.test(e.textContent) && re.test(says(e)), hit = all.filter(e => on(e) && ![...e.children].some(c => all.includes(c) && on(c)));
    for (let e of hit) { for (let p; (p = e.parentElement) && p !== document.body && !says(p).replace(says(e), '').replace(/[\d\s.,:;+$€£%/()·-]+/g, '');) e = p; e.style.setProperty('display', 'none', 'important'); }
    return hit.length;
  }).map(([t]) => t);
}

// ---------- the three ways in ----------
// page: a Playwright page. go: scrolls it to what is shown (asked again when the page closed up), and says if that is there. tall: how many points from there on are
// shown. without: words whose lines must not be seen ("$", "members"). Returns { found, out: what is gone }
export async function page(p, { go = async () => true, tall = 0, without = [], asIs = false } = {}) {
  let found = await go(); const out = new Set(), asked = [].concat(without || []).map(t => String(t).trim()).filter(Boolean), texts = [...new Set([...asked, ...(asIs ? [] : FINE)])], dir = mkdtempSync(join(tmpdir(), 'still-')), f = join(dir, 'p.jpg');
  try {
    if (texts.length) (await p.evaluate(leaveOut, texts.map(t => [t, wordRe(t)]))).forEach(t => out.add(asked.includes(t) ? `"${t}"` : SAYS.fine));
    for (let i = 0; i < 4 && !asIs; i++) {
      if (out.size) found = await go();
      const v = await p.evaluate(() => ({ w: innerWidth, h: innerHeight, y: scrollY, all: document.documentElement.scrollHeight })), h = Math.min(Math.max(v.h, tall), v.all - v.y);
      await p.screenshot({ path: f, type: 'jpeg', quality: 85, ...(h > v.h ? { fullPage: true, clip: { x: 0, y: v.y, width: v.w, height: h } } : {}) });
      const [s] = await look([f]), k = s ? v.w / s.w : 1, marks = s ? s.marks.filter(m => m.what === 'play' || seen(s).includes(m)).map(m => ({ what: m.what, x: m.x * k, y: m.y * k + v.y, w: m.w * k, h: m.h * k })) : [];
      const gone = await p.evaluate(takeOut, [marks, PLAYERS]); if (!gone.length) break;
      gone.forEach(g => out.add(SAYS[g])); await p.waitForTimeout(300);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  return { found: out.size ? await go() : found, out: [...out].sort((a, b) => (a === SAYS.fine) - (b === SAYS.fine)) }; // the pictures first, as before
}
// why a picture cannot be shown, or null
export const still = async file => why(seen((await look([file]))[0]));
// the cutaways of a build (cut.json) that have one. A video of people is a video: only its play buttons count, and the faces on pictures. A file the person put in
// themselves ("own", kit/studio/lane.mjs) is never looked at: their family and their team are no strangers
export async function flags(build) {
  let cut; try { cut = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')); } catch { return []; }
  const L = (cut.inserts || []).filter(x => x.file && !x.skip && !x.own && +x.dur > 0), P = L.length ? await look(L.map(x => { const f = isAbsolute(x.file) ? x.file : resolve(build, x.file); return PICTURE.test(f) ? f : `${f}@${((+x.in || 0) + x.dur / 2).toFixed(2)}`; })) : [];
  return L.flatMap((x, i) => { const w = why(seen(P[i]).filter(m => m.what === 'play' || PICTURE.test(x.file))); return w ? [{ check: 'still', at: +(+x.at).toFixed(2), end: +(+x.at + +x.dur).toFixed(2), words: [basename(x.file)], what: `the cutaway shows ${w}`, fix: 'Show the page itself instead: capture_page takes such pictures out and keeps its header, name and text. Then put the new capture on that spot.', start: +x.at }] : []; });
}
