// One more open font, from Google Fonts with its license. github.com/google/fonts keeps every family in a folder named after its license; only
// SIL OFL 1.1 and Apache 2.0 are taken, the two Studio may pass on. It lands in kit/fonts/local (yours, never committed) with what its letters
// measure, so the matcher (kit/title_fonts.py) can choose it. Nothing is sent but the name of the font.
// In: names of fonts on Google Fonts
// Out: their files in kit/fonts/local and what their letters measure, or why a font was not taken
//   node kit/font-fetch.mjs "Finger Paint" ["Barlow Condensed 600" ...]      the agent does it with studio_match_font { fetch }
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join, relative } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { safeGet } from './repo-broll.mjs';
import { py } from './logo-fetch.mjs';

const FONTS = join(dirname(fileURLToPath(import.meta.url)), 'fonts'), SRC = 'https://raw.githubusercontent.com/google/fonts/main/';
const LICENSES = [['ofl', 'OFL.txt', 'OFL', /SIL Open Font License,? Version 1\.1/i], ['apache', 'LICENSE.txt', 'LICENSE', /Apache License\s+Version 2\.0/i]];
// what kind of face it is, from its family's category and its own letters: the kinds of kit/fonts/faces.json
export const kindOf = (category, t) => (t.rough > 0.5 ? 'rough brush' : category === 'HANDWRITING' ? (t.weight > 0.1 ? 'brush' : 'script') : category === 'SERIF' ? 'serif' : t.width < 0.7 ? 'condensed' : t.width > 1.1 ? 'wide' : 'heavy sans');

// want: the name as Google Fonts writes it, with a weight when it should not be the heaviest. Returns the id and the entry of the new face
export async function fetchFont(want, { dir = join(FONTS, 'local'), get = (url, kind) => safeGet(url, { kind, max: 4 << 20, deadline: 30000 }) } = {}) {
  const [, family, w] = String(want).trim().match(/^([A-Za-z][A-Za-z0-9 ]{1,40}?)(?: ([1-9]00))?$/) || [], slug = (family || '').toLowerCase().replace(/ /g, '');
  if (!slug) throw new Error(`"${want}": the name of one font, as Google Fonts writes it (with a weight after it if you like: Barlow Condensed 600)`);
  for (const [folder, file, mark, is] of LICENSES) {
    const at = `${SRC}${folder}/${slug}/`; let meta; try { meta = (await get(at + 'METADATA.pb', 'text')).body.toString('utf8'); } catch (e) { if (/^404/.test(e.message)) continue; throw e; }
    const one = (s, k) => (s.match(new RegExp(`^\\s*${k}: "?([^"\\n]*)`, 'm')) || [])[1], license = (await get(at + file, 'text')).body.toString('utf8'); if (!is.test(license)) throw new Error(`${family}: its license file is not the one it should be, so it was left out`);
    const cuts = [...meta.matchAll(/^fonts \{([\s\S]*?)^\}/gm)].map(m => ({ file: one(m[1], 'filename'), style: one(m[1], 'style'), weight: +one(m[1], 'weight') })).filter(c => /^[\w-]+(\[[\w,]+\])?\.ttf$/.test(c.file || '')), up = cuts.filter(c => c.style === 'normal');
    const cut = (up.length ? up : cuts).sort((a, b) => Math.abs(a.weight - (w || 900)) - Math.abs(b.weight - (w || 900)))[0]; if (!cut) throw new Error(`${family}: no font file to fetch`);
    const body = (await get(at + encodeURIComponent(cut.file), 'font')).body; if (![0x00010000, 0x4f54544f].includes(body.readUInt32BE(0))) throw new Error(`${family}: that file is no font`);
    const many = /\[/.test(cut.file), weight = many ? +(w || Math.min(900, (meta.match(/tag: "wght"[^}]*max_value: (\d+)/) || [])[1] || 400)) : cut.weight, name = many ? `${cut.file.split('[')[0]}-VF.ttf` : cut.file;
    mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, name), body); writeFileSync(join(dir, `${mark}-${slug}.txt`), license);
    const traits = await py('title_fonts.py', ['--measure', JSON.stringify({ file: join(dir, name), weight })], 60000), kind = kindOf(one(meta, 'category'), traits), id = family.toLowerCase().replace(/ /g, '-') + (w ? '-' + w : '');
    return { id, face: { family: one(meta, 'name'), file: relative(FONTS, join(dir, name)).split('\\').join('/'), weight, kind, roles: /brush|script/.test(kind) ? ['accent'] : ['hero', 'sub'], traits, license: folder === 'ofl' ? 'OFL-1.1' : 'Apache-2.0' } };
  }
  throw new Error(`Google Fonts has no open font called ${family}`);
}
// into kit/fonts/local/faces.json, read with the ones we ship. o.for: the reel it was fetched for. The list of picks says when and where to use it
// from its kind, its roles and that reel (kit/effect-use.cjs fetchedUse), so nothing has to be written for a font by hand
export async function addFonts(names, o = {}) {
  const f = join(o.dir || join(FONTS, 'local'), 'faces.json'), lib = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : { faces: {} }, out = [];
  for (const n of names) { const x = await fetchFont(n, o); lib.faces[x.id] = o.for ? { ...x.face, for: String(o.for).slice(0, 40) } : x.face; out.push(x.id); }
  mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(lib, null, 1) + '\n'); return out;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) addFonts(process.argv.slice(2)).then(ids => console.log(`added: ${ids.join(', ')}`), e => { console.error(e.message); process.exit(1); });
