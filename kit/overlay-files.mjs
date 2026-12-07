// The small script files kit/overlay.html loads next to captions.js, built the same way for a render (kit/render.mjs
// writes them into build/) and for the Studio live preview (kit/studio/preview.mjs serves them). One place, so the
// preview draws what the render draws.
import framing from './insert-framing.cjs';
import { pageRows } from './page-card.mjs';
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
// A video has two fonts and one accent: a word that asks for another face gets the one of the video with its job. The first accent is the accent
function inPair(words, fp, roles, kept) {
  const F = RULES.fontFaces(), r = roles || {}, own = [fp && fp.display, fp && fp.secondary].filter(Boolean), hand = id => F[id].roles.includes('accent') && !F[id].roles.includes('hero'), first = words.find(id => hand(id) && !own.some(f => f.family === F[id].family));
  const accent = r.accent ? oneFace(r.accent) : (fp && fp.script) || (first && oneFace(first)), mine = [...own, accent, F[r.sub]].filter(Boolean).map(f => f.family);
  return id => {
    const f = F[id], to = mine.includes(f.family) ? null : hand(id) ? accent : own.length < 2 ? null : f.roles.includes('hero') ? fp.display : fp.secondary; if (!to) return oneFace(id);
    kept.push(`a word in ${f.family} is in ${to.family}: a video has two fonts and one accent. Make ${f.family} one of them (fontRoles) if it should stay`); return to;
  };
}
// caps: captions.js. A face that lacks a letter of what it has to write comes with a spare face that has it
export function fontsDoc(want, roles, words = [], caps = {}) {
  const names = (Array.isArray(want) ? want : String(want || 'theme').split(',')).map(s => String(s).trim()).filter(Boolean);
  const R = roles && Object.keys(roles).length && !RULES.fontRoleErrs(roles).length ? Object.fromEntries(Object.entries(roles).map(([k, id]) => [k, oneFace(id)])) : null;
  const dress = p => (R ? { ...(p || { name: 'theme' }), ...(R.hero ? { display: { ...R.hero, upper: (p && p.display || {}).upper, tracking: 0 } } : {}), // the spacing the font has: what the pairing takes off is for its own font, and heavy letters run together
    ...(R.small ? { secondary: R.small } : {}), ...(R.accent ? { accent: R.accent, ...(p && p.script ? { script: { ...R.accent, scale: p.script.scale } } : {}) } : {}) } : p);
  const said = (caps.flips || []).filter(f => f.mode === 0 || f.mode === RULES.TITLE_MODE), text = l => { const t = JSON.stringify(l); return t + t.toUpperCase(); };
  const lend = p => { for (const [role, r] of Object.entries(p || {})) { const spare = said.length && r && r.url && spareFor(r, text(role === 'accent' ? said.filter(f => f.stack || f.keyFont) : said)); if (spare) r.spare = spare; } return p; };
  const sets = names.map(n => lend(dress(resolveFonts(n))) || { name: 'theme' }), fp = lend(dress(resolveFonts(names[0]))), kept = [], face = inPair(words, sets.length > 1 ? null : fp, roles, kept);
  return { fp, sets, kept, text: 'window.FONTS=' + JSON.stringify(fp) + ';\n' + (sets.length > 1 ? 'window.FONTSETS=' + JSON.stringify(sets) + ';\n' : '') + (words.length ? 'window.WORDFONTS=' + JSON.stringify(lend(Object.fromEntries(words.map(id => [id, { ...face(id) }])))) + ';\n' : '') };
}

// gfx.js: the graphic fonts, each graphic's default place and layer rule (kit/graphics.json), and the assets
export function gfxDoc(assets = {}, url = f => pathToFileURL(f).href) {
  const F = join(KIT, 'fonts'), GJ = JSON.parse(readFileSync(join(KIT, 'graphics.json'), 'utf8'));
  const defaults = Object.fromEntries(GJ.graphics.map(g => [g.mode, g.defaults || {}])), panelModes = GJ.graphics.filter(g => g.mode >= 11).map(g => g.mode);
  return { fonts: { serif: url(join(F, 'InstrumentSerif-Italic.ttf')), label: url(join(F, 'ArchivoBlack-Regular.ttf')), mono: url(join(F, 'RedHatMono-VF.ttf')), slam: url(join(F, 'Anton-Regular.ttf')), code: url(join(F, 'JetBrainsMono-VF.ttf')), sans: url(join(F, 'InterTight-VF.ttf')), over: url(join(F, 'PlayfairDisplay-Italic-VF.ttf')) }, defaults, autoBehindY: GJ.autoBehindY, panelModes, assets };
}

// look.js: the look of the words (kit/look.cjs). Loaded after captions.js, it takes every style setting out of CAPTIONS, so the page has one place to read them. An empty entry goes too, as in every other reader (kit/rules.cjs readCaptions).
// What draws by it comes along: brush over bold titles (kit/brush-title.cjs), lines that stand over each other (kit/title-stack.cjs), titles on a curve (kit/arc-title.cjs), what goes round the letters (kit/text-ink.cjs) names as they are written (kit/names.cjs), which words it drew (kit/letter-runs.cjs), how a logo sits on its tile (kit/logo-tile.cjs), how a big word comes on (kit/entrance.cjs), and which titles a text card holds back (kit/split-cards.cjs)
const DRAWS = ['caption-evidence.cjs','caption-handoff.cjs','authored-layout.cjs','hero-edit.cjs', 'stem-weight.cjs', 'brush-title.cjs', 'title-stack.cjs', 'arc-title.cjs', 'text-ink.cjs', 'names.cjs', 'letter-runs.cjs', 'safe-fit.cjs', 'head-front.cjs', 'logo-tile.cjs', 'line-graphics/typed-chat.cjs', 'end-card.cjs', 'entrance.cjs', 'split-cards.cjs', 'lockup-rules.cjs', 'place-side.cjs', 'caption-floor.cjs', 'built-list.cjs', 'pile-lead.cjs', 'pile-phrase.cjs','group-placement.cjs','speech-block.cjs','speech-read.cjs','reading-layout.cjs','word-clearance.cjs','insert-caption.cjs','caption-promotion.cjs', 'title-handoff.cjs', 'title-safe.cjs', 'reference-ink.cjs', 'opening-headline.cjs', 'headline-face.cjs', 'phrase-height.cjs', 'page-caption.cjs','caption-subject.cjs'];
export const lookDoc = words => DRAWS.map(f => readFileSync(join(KIT, f), 'utf8')).join('') + `window.LOOK=Object.freeze(${JSON.stringify(words)});for(const k in window.LOOK)if(window.CAPTIONS)delete window.CAPTIONS[k];if(window.CAPTIONS&&Array.isArray(window.CAPTIONS.flips))window.CAPTIONS.flips=window.CAPTIONS.flips.filter(${RULES.realFlip});\n`;

// lockover.js: the hero words set in cut.json, and where b-roll sits, so captions and titles keep off it and off
// your face (kit/render.mjs writes it; Studio's step samples serve it live)
const require = createRequire(import.meta.url);
function spatialLists(build) {
  const picked = require('./word-clusters.cjs').setting(build);
  const isPile = require('./built-list.cjs').pile;
  const edits = require('./word-edits.cjs').read(dirname(build));
  return !!edits?.titles?.some(t => [].concat(t.effect || []).some(isPile)) || !!(picked && (!picked.steady || picked.pileSelected)) ||
    !!require('./plan-fidelity/index.cjs').planOf(build)?.beats.some(b => b.fires?.some(f => isPile(f.id)));
}
export const lockoverDoc = (C,build,picture) => ({ captionCards:require('./shot-captions.cjs').cards(C.inserts), framings:C.turnFraming ? RULES.timeline(C).segs.filter(({i,s})=>i && (s.cadenceCut || !!s.cadence!==!!C.segs[i-1].cadence)).map(g=>g.start) : [], speech: build && require('./speech-layout.cjs').forBuild(build,C,picture), spatialLists: !!build && spatialLists(build), pages:(C.inserts||[]).flatMap(s=>pageRows(s,build,C.frame)), hero: C.hero || null,
      // a made card in a picture-in-picture box: titles and stickers wait for it too (the box sits where titles do)
      cards: (C.inserts || []).filter(s => !s.skip && s.place === 'pip' && (s.card || s.repo)).map(s => ({ at: +s.at, dur: +s.dur, card: true })), inserts: [...(C.inserts || []).filter(s => !s.skip && (!s.place || s.place === 'full')).map(s => ({ at: +s.at, dur: +s.dur, y: s.y, tint: s.tint, line: s.line, arc: s.arc, ...framing.captionBand(s,C.frame), ...(s.card || s.repo ? { card: true } : {}) })),
      // split and framed b-roll (kit/split.cjs): the captions sit on the line the layout leaves for them, off your face
      // a page on the split: its panel, which a title that comes with it keeps off (kit/split-cards.cjs)
      ...(C.inserts || []).filter(s => !s.skip && SPL.SPLIT.includes(s.place)).map(s => { const g = SPL.layout(s, null, { mask: !!C.mask, frame: C.frame || null }), p = g.panel;
        return { at: +s.at, dur: +s.dur, y: s.y || g.capY, tint: s.tint, split: s.place, ...(s.page ? { page: true } : {}), light: SPL.lightBg(s), ...(s.card || s.repo ? { card: true, panel: [p.x, p.y, p.x + p.w, p.y + p.h], ...(Array.isArray(s.pic) ? { pic: [p.x + s.pic[0], p.y + s.pic[1], p.x + s.pic[2], p.y + s.pic[3]] } : {}) } : {}) }; })] });
