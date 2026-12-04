// The small script files kit/overlay.html loads next to captions.js, built the same way for a render (kit/render.mjs
// writes them into build/) and for the Studio live preview (kit/studio/preview.mjs serves them). One place, so the
// preview draws what the render draws.
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { resolveFonts, oneFace, spareFor } from './fonts.mjs';
import { createRequire } from 'module';
const SPL = createRequire(import.meta.url)('./split.cjs'), RULES = createRequire(import.meta.url)('./rules.cjs');

const KIT = dirname(fileURLToPath(import.meta.url));

// fonts.js: a font pairing name (or several, "a,b,c", which titles take in turn) -> window.FONTS (and FONTSETS)
// roles (captions.js "fontRoles"): one face for the key words (hero), the small words (small) or the accent word (accent), over the pairing's own
// words: the faces single words ask for ("font" in a title's "each"), as window.WORDFONTS
export const wordFonts = caps => [...new Set((caps.flips || []).flatMap(f => (f.each || []).map(e => e.font)))].filter(id => RULES.fontFaces()[id]);
// caps: captions.js. A face that lacks a letter of what it has to write comes with a spare face that has it
export function fontsDoc(want, roles, words = [], caps = {}) {
  const names = (Array.isArray(want) ? want : String(want || 'theme').split(',')).map(s => String(s).trim()).filter(Boolean);
  const R = roles && Object.keys(roles).length && !RULES.fontRoleErrs(roles).length ? Object.fromEntries(Object.entries(roles).map(([k, id]) => [k, oneFace(id)])) : null;
  const dress = p => (R ? { ...(p || { name: 'theme' }), ...(R.hero ? { display: { ...R.hero, upper: (p && p.display || {}).upper, tracking: (p && p.display || {}).tracking } } : {}), ...(R.small ? { secondary: R.small } : {}), ...(R.accent ? { accent: R.accent, ...(p && p.script ? { script: { ...R.accent, scale: p.script.scale } } : {}) } : {}) } : p);
  const said = (caps.flips || []).filter(f => f.mode === 0 || f.mode === RULES.TITLE_MODE), text = l => { const t = JSON.stringify(l); return t + t.toUpperCase(); };
  const lend = p => { for (const [role, r] of Object.entries(p || {})) { const spare = said.length && r && r.url && spareFor(r, text(role === 'accent' ? said.filter(f => f.stack || f.keyFont) : said)); if (spare) r.spare = spare; } return p; };
  const sets = names.map(n => lend(dress(resolveFonts(n))) || { name: 'theme' }), fp = lend(dress(resolveFonts(names[0])));
  return { fp, sets, text: 'window.FONTS=' + JSON.stringify(fp) + ';\n' + (sets.length > 1 ? 'window.FONTSETS=' + JSON.stringify(sets) + ';\n' : '') + (words.length ? 'window.WORDFONTS=' + JSON.stringify(lend(Object.fromEntries(words.map(id => [id, oneFace(id)])))) + ';\n' : '') };
}

// gfx.js: the graphic fonts, each graphic's default place and layer rule (kit/graphics.json), and the assets
export function gfxDoc(assets = {}, url = f => pathToFileURL(f).href) {
  const F = join(KIT, 'fonts'), GJ = JSON.parse(readFileSync(join(KIT, 'graphics.json'), 'utf8'));
  const defaults = Object.fromEntries(GJ.graphics.map(g => [g.mode, g.defaults || {}])), panelModes = GJ.graphics.filter(g => g.mode >= 11).map(g => g.mode);
  return { fonts: { serif: url(join(F, 'InstrumentSerif-Italic.ttf')), label: url(join(F, 'ArchivoBlack-Regular.ttf')), mono: url(join(F, 'RedHatMono-VF.ttf')), slam: url(join(F, 'Anton-Regular.ttf')), code: url(join(F, 'JetBrainsMono-VF.ttf')), sans: url(join(F, 'InterTight-VF.ttf')), over: url(join(F, 'PlayfairDisplay-Italic-VF.ttf')) }, defaults, autoBehindY: GJ.autoBehindY, panelModes, assets };
}

// lockover.js: font lockup overrides from cut.json, and where b-roll sits, so captions and titles keep off it and off
// your face (kit/render.mjs writes it; Studio's step samples serve it live)
export const lockoverDoc = C => ({ lockup: C.lockup || null, hero: C.hero || null, titleLayer: C.titleLayer || null,
      // where the picture may glitch: the caption glitch bars follow the cut, not the list a draft wrote (kit/rules.cjs glitchAt)
      glitch: { off: C.glitch === false, cuts: RULES.timeline(C).segs.slice(1).filter(x => x.s.transition).map(x => [+x.start.toFixed(3), x.s.transition === 'glitch']) },
      // a made card in a picture-in-picture box: titles and stickers wait for it too (the box sits where titles do)
      cards: (C.inserts || []).filter(s => !s.skip && s.place === 'pip' && (s.card || s.repo)).map(s => ({ at: +s.at, dur: +s.dur, card: true })), inserts: [...(C.inserts || []).filter(s => !s.skip && (!s.place || s.place === 'full')).map(s => ({ at: +s.at, dur: +s.dur, y: s.y, tint: s.tint, line: s.line, arc: s.arc, ...(s.card || s.repo ? { card: true } : {}) })),
      // split and framed b-roll (kit/split.cjs): the captions sit on the line the layout leaves for them, off your face
      ...(C.inserts || []).filter(s => !s.skip && SPL.SPLIT.includes(s.place)).map(s => ({ at: +s.at, dur: +s.dur, y: s.y || SPL.layout(s, null, { mask: !!C.mask, frame: C.frame || null }).capY, tint: s.tint, split: s.place, light: SPL.lightBg(s), ...(s.card || s.repo ? { card: true } : {}) }))] });
