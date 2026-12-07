// B-roll ledger: every B-roll shot of a reel in one list, so the same footage never plays twice and a shot that cannot look good is named before the
// person sees it. After the footage ledger of nateherkai/herk-edit-kit (MIT, with the kit's use-permission notice: .claude/skills/short-form-edit/
// scripts/validate-footage.mjs and docs/EDITING-PLAYBOOK.md, read 2026-12-06): a shot has a source identity, a fingerprint of its file and the interval
// it plays, and the same scene or an overlapping interval of the same file is a repeat. Its rules from mistakes that Studio can measure come with it:
// "use each B-roll scene once per reel", "video beats images" (a still as a full-frame shot), and footage blown up past what it holds reads soft (the elk
// shot of 2026-12-06 was a 1280 x 720 stock clip filling a 1080 x 1920 frame, 2.7 times its size). The idea is theirs, the code is ours: Studio's
// shots live in cut.json "inserts", not a plan.json and ledger file, so this reads them where they are and asks for no ledger to be kept by hand.
// Whatever it finds is a warning: Studio's agent reads it in the judge (kit/studio/judge.mjs, a note with id "b-roll ledger") and nothing waits on it.
// In:  a build folder (cut.json "inserts": [{ file, at, dur, in, place, image, region, clip, src: { extId }, nativeFrame: { w, h }, skip }]), or the
//      inserts themselves and the folder their files are relative to
// Out: ledger(inserts, dir) [{ i, at, end, key, print, from, to, file, place, image, w, h }]; repeats(rows) [{ kind: 'repeat' | 'reuse', a, b }];
//      soft(rows) [{ i, at, end, scale }]; stills(rows) [{ i, at, end }]; flags(dir) [{ check: 'b-roll ledger', drift, at, end, words, what, fix, start }];
//      row(dir) the judge's note (ok null), none when there is nothing; NOTE, LIMITS
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
// near: two moments of one file this close (seconds) are one scene. scale: a shot blown up more than this many times its own pixels reads soft.
// head: the bytes of a file its fingerprint reads (with its size), so a copy under another name is the same footage and a long video is not read whole
const LIMITS = { near: 2, scale: 2, head: 1 << 20, frame: [1080, 1920] };
const r2 = x => +(+x).toFixed(2), s1 = x => (+x).toFixed(1), base = f => path.basename(String(f || ''));
const NOTE = 'Warnings from the B-roll ledger (video-ai-skills/reel-craft/broll.md, after the footage ledger of herk-edit-kit). Never a flag: nothing waits on them. Fix the ones that make the reel better in your next draft, and tell the person only what you change, in plain words.';

const prints = new Map(), sizes = new Map();
function print(file) {
  try {
    const st = fs.statSync(file), k = `${file}@${st.size}@${st.mtimeMs}`; if (prints.has(k)) return prints.get(k);
    const fd = fs.openSync(file, 'r'), buf = Buffer.alloc(Math.min(LIMITS.head, st.size)); fs.readSync(fd, buf, 0, buf.length, 0); fs.closeSync(fd);
    const p = `${st.size}:${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16)}`; prints.set(k, p); return p;
  } catch { return null; }
}
// width and height of a moving shot when cut.json has no nativeFrame (kit/studio/lane.mjs often leaves it off). Cached like the fingerprint. Images are skipped (soft() does not use their size)
function size(file) {
  try {
    const st = fs.statSync(file), k = `${file}@${st.size}@${st.mtimeMs}`; if (sizes.has(k)) return sizes.get(k);
    const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 }).toString().trim();
    const [w, h] = out.split(/[,x]/).map(Number), r = (w > 0 && h > 0) ? { w, h } : null; sizes.set(k, r); return r;
  } catch { return null; }
}
const same = (a, b) => a.key === b.key || !!(a.print && a.print === b.print);
// one row a shot that plays: what it is (a stock clip's own id, else the resolved file so two folders with the same name stay apart), its fingerprint and the interval of its source it plays
function ledger(inserts, dir = '.') {
  return (inserts || []).map((x, i) => ({ x, i })).filter(({ x }) => x && !x.skip && x.file && +x.dur > 0).map(({ x, i }) => {
    const file = path.resolve(dir, String(x.file)), src = x.src || {}, image = !!x.image || /\.(png|jpe?g|webp|gif)$/i.test(String(x.file));
    const nf = (x.nativeFrame && +x.nativeFrame.w && +x.nativeFrame.h) ? x.nativeFrame : (image ? {} : (size(file) || {}));
    return { i, at: r2(x.at), end: r2(+x.at + +x.dur), key: src.extId ? `${src.source || 'stock'}:${src.extId}` : file, print: print(file), from: r2(+x.in || 0), to: r2((+x.in || 0) + +x.dur), file: base(x.file), place: x.place || 'full', image, region: Array.isArray(x.region), w: +nf.w || null, h: +nf.h || null };
  }).sort((a, b) => a.at - b.at);
}
// the same footage twice: by its id, its resolved path, or its fingerprint under another name. Overlapping intervals are a repeat; another moment of
// the same file within LIMITS.near s is the same scene again (reuse); a moment further off is another scene, and fine. A still has one scene.
// Every earlier matching shot is checked: a far first scene must not hide a later exact replay (find would stop at the first match)
function repeats(rows) {
  const out = [];
  rows.forEach((b, j) => {
    const hits = rows.slice(0, j).filter(a => same(a, b)).map(a => {
      const gap = Math.max(a.from, b.from) - Math.min(a.to, b.to);
      if (a.image || b.image || gap < 0.001) return { kind: 'repeat', a, b };
      if (gap < LIMITS.near) return { kind: 'reuse', a, b, gap: r2(gap) };
    }).filter(Boolean);
    const hit = hits.find(h => h.kind === 'repeat') || hits[0]; if (hit) out.push(hit);
  });
  return out;
}
// a moving shot over the whole frame blown up past LIMITS.scale times its own size: a landscape clip fills the frame's height, a tall one its width
const soft = rows => rows.filter(r => !r.image && r.place === 'full' && r.w && r.h).map(r => ({ ...r, scale: r2(r.w / r.h > LIMITS.frame[0] / LIMITS.frame[1] ? LIMITS.frame[1] / r.h : LIMITS.frame[0] / r.w) })).filter(r => r.scale > LIMITS.scale);
// a still picture over the whole frame, not cropped to the part that is talked about
const stills = rows => rows.filter(r => r.image && r.place === 'full' && !r.region);

function flags(dir) {
  let cut; try { cut = JSON.parse(fs.readFileSync(path.join(dir, 'cut.json'), 'utf8')); } catch { return []; }
  const rows = ledger(cut.inserts, dir), out = [], f = (at, drift, what, fix, end) => out.push({ check: 'b-roll ledger', drift, at: r2(at), end: r2(end), words: [], what, fix, start: r2(at) });
  for (const { kind, a, b, gap } of repeats(rows)) {
    if (kind === 'repeat') f(b.at, 'repeat', `the B-roll at ${s1(b.at)} s plays ${a.file === b.file ? `"${b.file}"` : `the same footage as "${a.file}"`} again${a.image ? '' : ` (${s1(b.from)} to ${s1(b.to)} s of it, which the shot at ${s1(a.at)} s already showed)`}: each scene plays once a reel`, 'Use another clip here, or a moment of this one the reel has not shown, or take the second shot out.', b.end);
    else f(b.at, 'reuse', `the B-roll at ${s1(b.at)} s is the moment just ${s1(gap)} s on from the one at ${s1(a.at)} s in "${b.file}": it reads as the same shot again`, `Pick a moment at least ${LIMITS.near} s away in the clip, another clip, or take it out.`, b.end);
  }
  for (const r of soft(rows)) f(r.at, 'soft', `the B-roll at ${s1(r.at)} s is ${r.w} x ${r.h} footage filling the whole frame, ${s1(r.scale)} times its own size: it will look soft`, 'Find the same thing in sharper footage (1080 tall or more for a landscape clip), or show it in a panel (place top) instead of the whole frame.', r.end);
  for (const r of stills(rows)) f(r.at, 'still', `the B-roll at ${s1(r.at)} s is a still picture over the whole frame: a shot that does not move is the fastest tell of an AI edit`, 'Use moving footage, or crop the picture to the phrase it shows (a region) and let it move in a panel.', r.end);
  return out;
}
function row(dir) {
  let l = []; try { l = flags(dir); } catch { return []; }
  return l.length ? [{ id: 'b-roll ledger', ok: null, ours: `${l.length} warning${l.length === 1 ? '' : 's'}: ${[...new Set(l.map(x => x.drift))].join(', ')}`, note: NOTE, at: l.slice(0, 12).map(({ at, end, what, fix }) => ({ at, end, what, fix })) }] : [];
}

module.exports = { ledger, repeats, soft, stills, flags, row, print, size, same, NOTE, LIMITS };
