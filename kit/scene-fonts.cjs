// A scene (kit/scenes.cjs) is drawn on its own page, and its HTML asks for fonts by name: 'Inter Tight', Anton, Archivo Black. A name only draws if the
// computer has that font installed, so the same scene drew in one face on the box it was made on and in Arial on a clean machine (a laptop, CI), and its
// lines wrapped differently: the text check then named other words, or none. Here every font of ours (kit/fonts/faces.json) that a scene names is written
// into its page, from its own file, so the scene is the same everywhere. A name we do not ship is left to the computer, as before.
// In:  the text of a scene's CSS and HTML
// Out: css, a string of @font-face rules (data URLs: a scene page may load nothing else); '' when the scene names none of ours
'use strict';
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, 'fonts'), URLS = new Map();
let FACES = null;
const faces = () => FACES || (FACES = Object.values(JSON.parse(fs.readFileSync(path.join(DIR, 'faces.json'), 'utf8')).faces || {}));
const url = file => { if (!URLS.has(file)) URLS.set(file, `data:font/ttf;base64,${fs.readFileSync(path.join(DIR, file)).toString('base64')}`); return URLS.get(file); };
const decls = text => [...String(text).matchAll(/font(?:-family)?\s*:([^;}<>]*)/gi)].map(m => m[1].replace(/['"!]|\bimportant\b/gi, ' ').replace(/\s+/g, ' ').toLowerCase());
// a family is named when it stands between commas, or at the end of a font shorthand ("900 40px Anton")
const names = (asked, family) => { const f = String(family).toLowerCase(); return asked.some(d => d.split(',').some(x => x.trim() === f || (/\d/.test(x) && x.trim().endsWith(' ' + f)))); };
function css(text) {
  const asked = decls(text), seen = new Set(), out = [];
  for (const f of faces()) {
    if (!names(asked, f.family) || !f.file || !fs.existsSync(path.join(DIR, f.file))) continue;
    const vf = /-VF\./.test(f.file), key = `${f.family}|${f.file}`; if (seen.has(key)) continue; seen.add(key);
    out.push(`@font-face{font-family:"${f.family}";src:url(${url(f.file)});font-weight:${vf ? '100 900' : f.weight || 400};font-style:${f.style || 'normal'}${f.width ? `;font-stretch:${f.width}%` : ''}}`);
  }
  return out.join('');
}
module.exports = { css };
