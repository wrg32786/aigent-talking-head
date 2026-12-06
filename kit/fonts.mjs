// Resolve a font pairing name (kit/fonts/pairings.json, then kit/fonts/local/pairings.json) or a pairing .json path
// into what overlay.html loads: { name, display, secondary, script, lockup } with absolute file:// URLs. 'theme' -> null.
import { existsSync, readFileSync } from 'fs';
import { dirname, join, isAbsolute, resolve } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';
const FONTS = join(dirname(fileURLToPath(import.meta.url)), 'fonts'), { fontFaces: FACES, SCRIPT } = createRequire(import.meta.url)('./rules.cjs');
// the pairings of your own: kit/fonts/local (FONTS_LOCAL elsewhere, for a test)
const LOCAL = () => process.env.FONTS_LOCAL || join(FONTS, 'local');
export function listPairings() {
  const read = f => (existsSync(f) ? Object.entries(JSON.parse(readFileSync(f, 'utf8')).pairings || {}).map(([k, v]) => [k, v, dirname(f)]) : []);
  return Object.fromEntries([...read(join(FONTS, 'pairings.json')), ...read(join(LOCAL(), 'pairings.json'))].map(([k, v, d]) => [k, { ...(v || {}), _dir: d, _null: v === null, ...(d !== FONTS ? { yours: true } : {}) }]));
}
const HAND = family => { const k = Object.values(FACES()).filter(f => f.family === family).map(f => f.kind).join(' '); return { ...(SCRIPT.test(k) ? { hand: true } : {}), ...(/brush/.test(k) ? { brush: true } : {}) }; }; // a brush or a script; a brush may be made heavier in the page (kit/brush-title.cjs thick)
// one face of kit/fonts/faces.json, as overlay.html loads it. A face that leans is asked for in italic, which its file does not have, so the browser slants it. as: what the
// file is. A width is one point of a variable file, and a size makes up for small capitals.
export function oneFace(id) {
  const f = FACES()[id];
  const as = { ...(f.lean ? { style: 'normal' } : {}), ...(f.width ? { stretch: f.width + '%' } : {}), ...(f.size ? { sizeAdjust: f.size + '%' } : {}) };
  return { family: f.family, weight: f.weight, style: f.lean ? 'italic' : f.style || 'normal', url: pathToFileURL(join(FONTS, f.file)).href, vf: /-VF\./.test(f.file), ...HAND(f.family), ...(Object.keys(as).length ? { as } : {}), ...(f.wordSpace ? { wordSpace: f.wordSpace } : {}), ...(f.capitalI ? { capitalI: f.capitalI } : {}) };
}
export function resolveFonts(want) {
  if (!want || want === 'theme') return null;
  let p, dir;
  if (/\.json$/i.test(want)) { const f = resolve(want); if (!existsSync(f)) throw new Error('No font pairing file ' + f); p = JSON.parse(readFileSync(f, 'utf8')); dir = dirname(f); }
  else { const all = listPairings(); if (!all[want]) throw new Error(`Unknown font pairing "${want}". Have: ${Object.keys(all).join(', ')}`); if (all[want]._null) return null; p = all[want]; dir = p._dir; }
  const role = r => {
    if (!r) return null;
    const out = { family: r.family, weight: r.weight || 400, style: r.style || 'normal', tracking: r.tracking, upper: r.upper, scale: r.scale, ...(r.wordSpace ? { wordSpace: r.wordSpace } : {}), ...(r.capitalI ? { capitalI: r.capitalI } : {}), ...HAND(r.family) };
    if (r.file) { const f = isAbsolute(r.file) ? r.file : join(dir, r.file); if (!existsSync(f)) throw new Error(`Font file missing: ${f}`); out.url = pathToFileURL(f).href; out.vf = /-VF\.|\[wght\]|Variable/i.test(r.file); }
    return out;
  };
  return { name: want, display: role(p.display), secondary: role(p.secondary), script: role(p.script), lockup: p.lockup || null, contrast: p.contrast || null };
}

// ---------- letters: no title shows an empty box because its font lacks a letter ----------
// every character a font file has, from its cmap table (formats 4 and 12). null for a file that is no ttf or otf, or is damaged: nothing is known of it
const HAS = new Map();
function charsOf(url) { if (!HAS.has(url)) { let has = null; try { has = readChars(url); } catch {} HAS.set(url, has); } return HAS.get(url); }
function readChars(url) {
  const b = readFileSync(fileURLToPath(url)), u16 = o => b.readUInt16BE(o), u32 = o => b.readUInt32BE(o), has = new Set(); let t = 0;
  if (![0x00010000, 0x4f54544f].includes(u32(0))) return null;
  for (let i = 0; i < u16(4); i++) if (b.toString('latin1', 12 + i * 16, 16 + i * 16) === 'cmap') t = u32(20 + i * 16);
  for (let i = 0; t && i < u16(t + 2); i++) {
    const s = t + u32(t + 8 + i * 8), kind = u16(s);
    if (kind === 12) for (let g = s + 16; g < s + 16 + u32(s + 12) * 12; g += 12) for (let c = u32(g); c <= u32(g + 4); c++) has.add(c);
    if (kind !== 4) continue;
    const n = u16(s + 6), end = s + 14, start = end + n + 2, delta = start + n, range = delta + n; // n: two bytes a segment
    for (let k = 0; k < n; k += 2) for (let c = u16(start + k); c <= u16(end + k) && c < 0xffff; c++) { const r = u16(range + k); if (r ? u16(range + k + r + (c - u16(start + k)) * 2) : (c + u16(delta + k)) & 0xffff) has.add(c); }
  }
  return has.size ? has : null;
}
// the letters of text that a face { url } does not have. An emoji comes from the computer's own emoji font
export function lacking(face, text) {
  const has = charsOf(face.url); return has ? [...new Set(String(text).normalize('NFC'))].filter(c => !has.has(c.codePointAt(0)) && !/[\s\p{C}\p{M}\p{Extended_Pictographic}]/u.test(c)) : [];
}
// the face of ours that fills in for one that lacks letters of text: the one with most of them ("has"), of the same kind when there is a choice. null when none is needed
export function spareFor(face, text) {
  const no = lacking(face, text); if (!no.length) return null;
  const F = FACES(), own = Object.values(F).find(f => f.family === face.family), has = id => no.filter(c => !lacking(oneFace(id), c).length).join(''), kin = id => F[id].kind === (own ? own.kind : 'heavy sans');
  const id = Object.keys(F).sort((a, b) => has(b).length - has(a).length || kin(b) - kin(a))[0], f = oneFace(id);
  return has(id) ? { ...f, name: f.family, family: `${face.family} Spare ${f.family}`, weight: own ? f.weight : face.weight, vf: false, has: has(id) } : null; // one weight, also where the face it fills in for asks for another
}
// titles: what each one draws in which face (kit/overlay.html __titleFaces). A line in plain words for every face that lacks a letter: [{ start, end, what }]
// shortcut: a theme's web fonts have no file to look in. Fonts that come as a file are checked: all pairings, --font-roles and every copied reference
export function oddLetters(titles) {
  const list = a => a.join(', ').replace(/, ([^,]*)$/, ' or $1');
  return titles.flatMap(t => t.faces.flatMap(f => {
    const no = lacking(f, f.text), lent = no.filter(c => f.spare && f.spare.has.includes(c)), gone = no.filter(c => !lent.includes(c)), say = what => ({ start: t.start, end: t.end, what: `the title "${t.text}": ${what}` });
    return [...(lent.length ? [say(`the font ${f.family} has no ${list(lent)}, so ${f.spare.name} fills in. Choose another font for those words if it does not fit`)] : []),
      ...(gone.length ? [say(`no font Studio has can write ${list(gone)}, so ${gone.length > 1 ? 'they can show as empty boxes. Write them' : 'it can show as an empty box. Write it'} another way`)] : [])];
  }));
}
