// Measure the contrast of the caption inks against the picture, then try a clearer band.
// A reference keeps its palette. A caption that still reads below 3:1 gets a tight edge shadow.
// In: the folder of a draft (cut.json, captions.js, its clips) and the look's caption inks and line (kit/look.cjs)
// Out: those captions with their ink per scene, or shadow and contrast (and contrastRead, the ratio read); lines for the log
'use strict';
const fs = require('fs'), path = require('path'), LK = require('./look.cjs'), CSC = require('./caption-scene-color.cjs');
// floor: the least contrast. band: the height of the caption line that is read, and how much of the width (the middle of it)
const LIMIT = { floor: 3, band: 70, width: 0.6 };
const lum = ([r, g, b]) => { const l = v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * l(r) + 0.7152 * l(g) + 0.0722 * l(b); };
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
// a draft is done, or a render starts: each caption is read scene by scene in the inks it is drawn in, at the 20th percentile, and gets the
// ink that reads there, or the treatment (kit/caption-scene-color.cjs). read: a stand-in for kit/band_ink.py, for a test
function into(build, read) {
  const capF = path.join(build, 'captions.js'), cutF = path.join(build, 'cut.json'); if (!fs.existsSync(capF) || !fs.existsSync(cutF)) return [];
  const { look } = LK.open(build), w = look.words || {}, C = (w.theme || {}).colors || {}, hx = v => (/^#[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : null);
  const col = k => hx(k) || (k === 'text' ? hx(C.text) : hx(C.accent)) || '#ffffff', lk = w.lockup || {}, style = w.captionStyle || 'kinetic';
  // the inks of a caption line: its own colour (the look's caption colour, else the theme's text; the one-word style is in the accent), and the bold word's in a kinetic line
  const inks = [...new Set([hx(w.captionColor) || (/one-?word/.test(style) ? col('accent') : col('text')), ...(style === 'kinetic' ? [col(lk.heroColor || 'accent'), col(lk.partnerColor || 'text')] : [])])];
  // where the caption line is drawn: its height in the look, and never under the app's caption area (the layout pass keeps it above that)
  const y0 = +w.captionAt ? +w.captionAt * 1920 : +w.captionY || 1300, sb = +(((w.safeFrame || {}).safe || {}).bottom) || 0, y = sb ? Math.min(y0, 1920 - sb - LIMIT.band / 2) : y0;
  return CSC.into(build, { inks, y, bottom: Math.min(1660, 1920 - sb - LIMIT.band / 2), own: (w.theme || {}).name !== 'reference' }, read);
}
module.exports = { LIMIT, lum, ratio, into };
