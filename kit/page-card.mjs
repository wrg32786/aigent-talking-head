// A web page that is shown over the video looks like the page: the top of it with its name and its picture, cut out of the capture. Where the capture has no picture
// to show (a page of text, or one whose picture was a video or a stranger) it is the head of the page, its own bar and name, as far as there is no fine print in it.
// A page with neither is a card with the name of the page, in the colors and fonts of the reel. Never the
// body text of the page, and never its fine print: a price, a member count, a guarantee, a discount (kit/clean-still.mjs FINE). The card leaves the line of the
// captions free, and it cuts in and out, so nothing fades over a face. Studio does this by itself when a captured page goes on a spot (kit/studio/broll-run.mjs),
// and the storyboard is not ready while a page is shown another way (kit/render.mjs). kit/page_card.py reads the pictures and draws the cards.
// In: a B-roll insert of the lane that is a captured page ({ file, place, page: { name, url } }) and its build; or a build with its cutaways
// Out: the insert as it is shown (the card as its file, the line its captions keep, plain cuts; on a split screen the strip of the page with its name and stars,
//      covering the panel from edge to edge, and the captions on the person's half), or one flag for each
//      page that is shown another way
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'fs';
import { basename, dirname, isAbsolute, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { PY, py, slugOf } from './logo-fetch.mjs';
import { FINE, wordRe } from './clean-still.mjs';

const require = createRequire(import.meta.url), LK = require('./look.cjs'), SPL = require('./split.cjs'), X = require('./exports.cjs'), N = require('./names.cjs'), CB = require('./caption-breaks.cjs'), SF = require('./safe-fit.cjs');
const KIT = dirname(fileURLToPath(import.meta.url)), PICTURE = /\.(jpe?g|png|webp)$/i, VERSION = 7; // invalidate older inset page cards
// these cover the person, so nothing on them may be half there; and the room the captions need on each side of their line
const COVERS = ['full', 'top', 'frame'], SOFT = ['fade', 'pop'], BAND = 165, GROWS = 1.08; // a still grows by that much while it is up (kit/assemble.cjs)
const PLAIN = join(KIT, 'fonts', 'InterTight-VF.ttf'); // for a reel that has no fonts of its own yet
const json = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } }, key = (...x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 10);
const stamp = f => { const s = statSync(f); return [s.size, Math.round(s.mtimeMs)]; };
const draw = (...a) => { const j = JSON.parse(execFileSync(PY, [join(KIT, 'page_card.py'), ...a], { env: { ...process.env, PYTHONUTF8: '1' }, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30e3 }).toString().trim().split('\n').pop()); if (j.error) throw new Error(j.error); return j; };

// the fine print a text says, or null: the words kit/clean-still.mjs takes off a page, read the same way
export const fine = text => FINE.find(t => new RegExp(wordRe(t), 'i').test(String(text))) || null;
// the name of a page is the first part of its title that is not the name of its site, written the way the person writes it (kit/names.cjs). Its address has no
// "https", no "www" and no "/about"
const nameOf = (title, names, url) => {
  let site = ''; try { site = new URL(url).hostname.split('.').slice(-2)[0]; } catch { /* no address: every part may be the name */ }
  const parts = String(title || '').split(/\s+[|·•–—-]\s+|:\s+/).map(p => p.trim()).filter(Boolean), all = (parts.find(p => p.toLowerCase() !== site) || parts[0] || '').split(/\s+/).filter(Boolean); // "GitHub - you/repo": the site is no name
  let k = Math.min(all.length, 10); while (k < all.length && k > 3 && CB.leans(all, k - 1) >= 2) k--; // a long one ends on a whole thought
  const w = all.slice(0, k), own = N.find(w, N.list(names || []), true); return w.map((x, i) => own[i] || x).join(' ');
};
const addressOf = url => { try { const u = new URL(url), host = u.hostname.replace(/^www\./, ''), a = (host + u.pathname).replace(/\/(?:about|home|index(?:\.\w+)?)?\/*$/i, ''); return a.length > 44 ? host : a; } catch { return ''; } };
// the line the captions of a reel keep (as kit/overlay.html has it), and the room a card has in each place: the size of its picture and the part of it that is free
const lineOf = w => Math.round(+w.captionAt ? +w.captionAt * 1920 : { top: 300, middle: 1000, bottom: 1320 }[w.captionPosition] || (w.captionStyle === 'pill' ? +w.pillY || 1480 : +w.kineticY || +w.captionY || 1320));
// the part of a free room [x0, y0, x1, y1] in a picture w wide and h tall that is still inside it when the picture has grown: from its middle, and on the top half
// maybe from its foot (low), so each side takes the case that asks for more
const held = ([x0, y0, x1, y1], w, h, low = h / 2) => [w / 2 - (w / 2 - x0) / GROWS, low - (low - y0) / GROWS, w / 2 + (x1 - w / 2) / GROWS, y1 > h / 2 ? h / 2 + (y1 - h / 2) / GROWS : y1].map(Math.round);
export function room(place, words = {}, x = {}) {
  // the frame Studio lays a video out in: the Reels export and the app it is posted on (kit/safe-fit.cjs), so a card keeps out of that app's bars and buttons too
  const F = SF.frame(X.frameOf('reels'), words.safeFrame), SAFE = F.safe, SIDE = Math.max(SAFE.left, SAFE.right) + 10, col = SF.column(F);
  // half the frame or a framed card (kit/split.cjs): the captions keep the line that layout has, which is low on the top half, over the head
  if (SPL.SPLIT.includes(place)) { const g = SPL.layout({ ...x, place }, null, { mask: true }), p = g.panel, side = place === 'top' ? SIDE : 40; const free = [side, Math.max(40, SAFE.top + 10 - p.y), p.w - side, Math.min(p.y + p.h - 40, g.capY - 120) - p.y]; return place === 'top' ? { size: [p.w, p.h], free: held(free, p.w, p.h, p.h), fill: true, line: Math.min(lineOf(words), 1920 - SAFE.bottom - 60) } : { size: [p.w, p.h], free, fill: true }; } // a split screen: the page fills the top half and the captions stand on the person's half, on time
  if (place !== 'full') return { size: [960, 600], free: [40, 40, 920, 560] }; // a box beside the person: the captions are somewhere else
  const line = lineOf(words), top = SAFE.top + 10, low = 1920 - SAFE.bottom, [y0, y1] = line - BAND - top >= low - line - BAND ? [top, line - BAND] : [line + BAND, low];
  // the app's buttons stand low on the right. The card ends over them when that leaves it most of its room, else it is as much narrower on both sides
  const under = col && y1 > col.y0, over = under && col.y0 - 10 - y0 >= 0.55 * (y1 - y0), side = under && !over ? Math.max(SIDE, 1080 - col.x0 + 10) : SIDE;
  return { size: [1080, 1920], line, free: held([side, y0, 1080 - side, over ? col.y0 - 10 : y1], 1080, 1920) };
}
// where the head of a page with no picture ends: under its last line that has no fine print over it, with its bar and its name still in it. 0: no head to show
const headOf = R => { if (!R.head) return 0; const bad = (R.words || []).filter(l => fine(l.text)).map(l => l.box[1]), end = Math.max(0, ...R.head.filter(y => !bad.some(b => b < y))); return end && (!R.words || R.words.filter(l => l.box[1] + l.box[3] <= end).length >= 2) ? end : 0; };
// which part of a page the split shows in its strip (lap5c: it landed on the byline, and nobody could choose another): its top down to its rating under the name
// ('rating', the default: its name and its stars), down to its name ('name'), its own bar ('header'), or a part given as [x0, y0, x1, y1] shares of the capture.
// A reader takes a capital I for a small l (AIgent read as Algent), so a name is found either way. Without the line asked for: its name, else its whole head.
// R: the reading; head: where its head ends. -> the crop [x, y, w, h] in pixels of the capture, or null
export const PAGE_REGION = ['rating', 'name', 'header'];
const RATING = /(^|\s)[0-5][.,]\d(\s|$)|[\u2605\u2606\u2b50]|\b\d[\d,.]*\s*(reviews?|ratings?)\b/i, said = t => String(t || '').toLowerCase().replace(/[l1|]/g, 'i').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function stripOf(R, head, name, region = 'rating') {
  if (Array.isArray(region)) { const [a, b, c, d] = region.map(Number); return c > a && d > b ? [a * R.w, b * R.h, (c - a) * R.w, (d - b) * R.h].map(Math.round) : null; }
  if (!head) return null;
  const L = (R.words || []).filter(l => l.box[1] + l.box[3] <= head), nm = said(name), mine = nm ? L.filter(l => said(l.text).includes(nm)) : [], own = mine[mine.length - 1];
  const under = l => { const b = l.box[1] + l.box[3]; return Math.min(head, (R.head || []).find(y => y >= b) ?? Math.round(b + 0.04 * R.w)); }; // the cut under a line, in the room after it
  const rate = region === 'rating' ? L.find(l => RATING.test(l.text) && (!own || l.box[1] >= own.box[1])) : null, end = region === 'header' && mine.length ? mine[0] : rate || own;
  return [0, 0, R.w, end ? under(end) : head];
}
// The title the person needs to read, and room for the star icons to the left of the rating.
function focusOf(R, crop, name, region) {
  if (Array.isArray(region)) return null;
  const lines = (R.words || []).filter(l => l.box[1] >= crop[1] && l.box[1] + l.box[3] <= crop[1] + crop[3]);
  const title = lines.filter(l => said(name) && said(l.text).includes(said(name))).at(-1);
  if (!title) return null;
  const rate = region !== 'header' && region !== 'name' && lines.find(l => l.box[1] >= title.box[1] && RATING.test(l.text));
  const headers = lines.filter(l => l !== title && said(l.text).includes(said(name)) && l.box[1] < title.box[1]).map(l => l.box);
  if (!rate) return [title.box, ...headers];
  const [x, y, w, h] = rate.box, left = Math.max(0, Math.min(title.box[0], x - 7 * h));
  return [title.box, ...headers, [left, y, x + w - left, h]];
}
// what a picture holds (kit/page_card.py read), kept beside the build so a page is read once
function reading(file, dir) { const f = join(dir, `rd-${key(VERSION, file, stamp(file))}.json`); let r = json(f); if (!r) { r = draw('read', file, '--words'); mkdirSync(dir, { recursive: true }); writeFileSync(f, JSON.stringify(r)); } return r; }

// x: one insert of the lane, with the capture as its file. Returns it as it is shown. Anything that is no captured page comes back as it is
// Measure the final JPEG. This also works for archived cards drawn before rows were recorded.
const rowCache=new Map();
export function pageRows(s,build,frame) {
  if(!s.page || !s.card || s.skip || !s.file) return [];
  const file=resolve(build||'.',s.file);
  const note=json(file.replace(/\.\w+$/,'.json')) || {};
  let measured=s.pageRows || note.pageRows;
  if(!measured && existsSync(file)){
    const key=file+'|'+stamp(file).join('/');
    if(!rowCache.has(key))try{rowCache.set(key,measureRows(file));}catch{rowCache.set(key,null);}
    measured=rowCache.get(key);
  }
  const g=SPL.layout(s,null,{frame}), pip=s.place==='pip', w=+s.pipW||460, h=Math.round(w*9/32)*2;
  const p=g?.panel || (pip?{x:(s.pipX??(1080-w-52))+4,y:(frame?frame.y0+(s.pipY!=null?s.pipY*frame.h/1920:frame.top+30):s.pipY??170)+4,w,h}:{x:0,y:frame?.y0||0,w:1080,h:frame?.h||1920});
  const [sw,sh]=measured?.size || note.size || [p.w,p.h], scale=Math.max(p.w/sw,p.h/sh);
  const boxes=measured?.rows?.length?measured.rows:note.titleBox?[note.titleBox]:[[0,0,sw,sh]];
  const rows=boxes.map(([a,b,c,d])=>{
    const x=v=>p.x+p.w/2+(v-sw/2)*scale, y=v=>p.y+p.h/2+(v-sh/2)*scale;
    // Split cards hold still. Elsewhere the baked still grows around its centre through the shot.
    const outer=(v,mid,low)=>g?v:(low?Math.min:Math.max)(v,mid+(v-mid)*1.08);
    return {x0:Math.max(p.x,outer(x(a),p.x+p.w/2,true)),y0:Math.max(p.y,outer(y(b),p.y+p.h/2,true)),x1:Math.min(p.x+p.w,outer(x(c),p.x+p.w/2,false)),y1:Math.min(p.y+p.h,outer(y(d),p.y+p.h/2,false))};
  }).filter(r=>r.x1>r.x0 && r.y1>r.y0);
  return [{at:+s.at,dur:+s.dur,rows}];
}
function measureRows(file){
  const r=draw('read',file,'--words');
  const rows=[...(r.textRows||[]),...(r.words||[]).map(w=>w.box)].map(([x,y,w,h])=>[x,y,x+w,y+h]);
  return {size:[r.w,r.h],rows};
}
const failed = new Set(); // a capture that could not be read or drawn is not tried again by this process: Studio asks on every look at the storyboard
export function onLane(x, build) {
  if (!x || !x.page || !PICTURE.test(x.file || '') || failed.has(x.file)) return x;
  try {
    const dir = join(build, 'pages'), file = isAbsolute(x.file) ? x.file : resolve(build, x.file), R = reading(file, dir); if (!R.page) return x; // a photo that came from a page stays a photo
    const { look, caps } = LK.open(build), place = x.place || 'full', { size, free, line, fill } = room(place, look.words, x), C = look.paint.cards[LK.inkOn(look.words.captionColor || '#ffffff') === '#111' ? 'dark' : 'light'], F = look.paint.faces || {};
    // the top of the page down to the foot of its picture, or with no picture down to the foot of its head, unless the reader finds fine print in it
    // on a split the strip shows the page's name and rating, or the part asked for (stripOf; lap3b: the band showed half the name, then the byline under it)
    const pageName = nameOf(x.page.name, (caps || {}).names, x.page.url);
    const head = R.hero ? R.header : headOf(R), cut = SPL.SPLIT.includes(place) ? stripOf(R, head, pageName, x.region || 'rating') : head ? [0, 0, R.w, head] : null;
    const read = cut ? (R.words || []).filter(l => l.box[1] < cut[1] + cut[3] && l.box[1] + l.box[3] > cut[1]).map(l => l.text) : [], crop = cut && !read.some(fine) ? cut : null, address = addressOf(x.page.url), name = crop ? '' : pageName;
    const spec = { picture: file, size, free, crop, ...(fill && crop ? { fill: true, focus: focusOf(R, crop, pageName, x.region) } : {}), logo: crop ? null : R.logo, name, address, colors: { ground: C.bg, panel: C.panel, line: C.line, name: C.accent, small: C.muted }, faces: { name: F.hero || { file: PLAIN, weight: 800 }, small: F.small || F.hero || { file: PLAIN, weight: 500 } } };
    const out = join(dir, `page-${slugOf(x.page.name) || 'card'}-${key(VERSION, stamp(file), spec)}.jpg`), note = out.replace(/\.jpg$/, '.json'); // the storyboard shows this name
    if (!existsSync(out)) { // the picture is there last, so whoever finds it finds what is on it beside it
      const part = out + '.new.jpg', ask = note + '.ask'; mkdirSync(dir, { recursive: true }); writeFileSync(ask, JSON.stringify({ ...spec, out: part })); const { content, picture, titleBox } = draw('make', ask);
      writeFileSync(ask, JSON.stringify({ card: crop ? 'page' : 'name', from: file, place, size, content, pageRows: measureRows(part), ...(titleBox ? { titleBox } : {}), ...(picture ? { picture } : {}), words: [...read, name, address].filter(Boolean) })); renameSync(ask, note); renameSync(part, out);
    }
    const fx = x.fx && COVERS.includes(place) ? { fx: { ...x.fx, ...Object.fromEntries(['in', 'out'].filter(k => SOFT.includes(x.fx[k])).map(k => [k, 'cut'])) } } : {};
    const nt = json(note) || {}, pic = nt.picture || (nt.card === 'page' && place === 'top' && Array.isArray(nt.content) ? [0, nt.content[1], size[0], size[1]] : null); // where the page's picture lies in its panel: a title stands on it or off it
    return { ...x, file: out, card: true, ...(nt.pageRows ? {pageRows:nt.pageRows} : {}), ...(fill && crop ? { fit: 'fill' } : {}), ...(line ? { y: line } : {}), ...(pic ? { pic } : {}), ...fx }; // card: it has words of its own, so titles wait for it (kit/overlay-files.mjs)
  } catch { failed.add(x.file); return x; } // no picture tools here: the capture stays as it is
}

const FIX = {
  wall: 'A captured page is shown as a page card, which Studio draws by itself: the top of the page with its name and picture, or its name. Capture the page again (capture_page) and put the new capture on that spot.',
  fine: 'Capture the page again and put the new capture on that spot. A page on screen never shows a price, a member count, a guarantee or a discount.',
  caption: 'Give the page the top half or a box beside them (fill_slot place top or pip), or let it go before that caption starts.',
  fade: 'Let it cut in and out. A page that covers the person never fades.',
  head: 'Draft again: Studio places the head under the page, or over its edge with the person cut-out. If it stays, give the page a shorter span or a box beside them (fill_slot place pip), and tell them why.',
};
// the captured pages among the cutaways and panels of a build that are not shown as a page card should be: a block of body text, fine print, a caption on it, a
// fade over the face, a page on the split over the top of the head. Only what Studio captured as a page, or made a card of, is looked at: a screenshot in a recipe or a picture of a repo is theirs to show
export async function flags(build) {
  let o; try { o = LK.open(build); } catch { return []; }
  const abs = f => (isAbsolute(f) ? f : resolve(build, f)), shown = json(join(build, 'shown.json')) || {}, fps = shown.fps || 24, said = (shown.words || []).filter(w => w.kind === 'caption' && Array.isArray(w.box)), out = []; // every word as it was drawn (kit/render.mjs)
  const fz = json(join(build, 'facezone.json')); // the face on every moment, for the head under a page on the split (kit/split.cjs headCovered)
  const up = [...(o.cut.inserts || []).filter(x => x.file && !x.skip && !x.own && +x.dur > 0).map(x => ({ file: abs(x.file), at: +x.at, end: +x.at + +x.dur, place: x.place || 'full', fx: (x.look || {}).fx || {}, page: !!x.page, x })),
    ...((o.caps || {}).flips || []).filter(f => f.mode === 11 && f.src).map(f => ({ file: abs(String(f.src)), at: +f.start, end: +f.end, place: 'card', fx: {} }))].filter(s => PICTURE.test(s.file) && existsSync(s.file));
  for (const s of up) {
    const card = (c => (c && c.card ? c : null))(json(s.file.replace(/\.\w+$/, '.json'))); let R = null;
    if (!card) { if (!s.page) continue; try { R = await py('page_card.py', ['read', s.file, '--words'], 60e3); } catch { continue; } if (!R.page) continue; } // not a captured page, nothing to measure with, or a photo
    const flag = (id, what, fix) => out.push({ check: 'still', at: +s.at.toFixed(2), end: +s.end.toFixed(2), words: [basename(s.file), ...id], what, fix, start: s.at });
    if (R && R.wall) flag(['text'], 'the cutaway is a block of small page text, which nobody reads in two seconds', FIX.wall);
    const small = (card ? card.words : (R.words || []).map(l => l.text)).filter(fine); if (small.length) flag(['fine print'], `the page on screen shows fine print: ${small.slice(0, 3).map(t => `"${String(t).slice(0, 40)}"`).join(', ')}`, FIX.fine);
    // where it has something to read, in shares of the frame: the card's own content, else all of the picture
    const box = card && ['full', 'top'].includes(s.place) ? card.content.map((v, i) => v / (i % 2 ? 1920 : 1080)) : s.place === 'full' ? [0, 0, 1, 1] : s.place === 'top' ? [0, 0, 1, 0.5] : null;
    const on = box ? said.filter(w => Math.min(w.b, s.end * fps) - Math.max(w.a, s.at * fps) >= 0.15 * fps && w.box[0] < box[2] && w.box[0] + w.box[2] > box[0] && w.box[1] < box[3] && w.box[1] + w.box[3] > box[1]).sort((p, q) => p.a - q.a || p.box[0] - q.box[0]).map(w => w.w) : [];
    if (on.length) flag(['caption'], `the caption "${on.slice(0, 6).join(' ')}" sits on the page, so neither can be read`, FIX.caption);
    const soft = COVERS.includes(s.place) ? ['in', 'out'].filter(k => SOFT.includes(s.fx[k])) : []; if (soft.length) flag(['fade'], `the page fades over the face as it ${soft.includes('out') ? 'leaves' : 'comes in'}`, FIX.fade);
    const hit = s.x ? SPL.headCovered(s.x, fz, { mask: !!o.cut.mask, frame: o.cut.frame || null }) : []; // lap3i: the Skool page came down across the top of his cap
    if (hit.length) flag(['head'], `the page on the split covers the top of the head at ${hit[0].t.toFixed(1)} s, by up to ${Math.max(...hit.map(h => h.by))} px, on ${hit.length} moment${hit.length > 1 ? 's' : ''}`, FIX.head);
  }
  return out;
}
