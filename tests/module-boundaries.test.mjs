// New skills, tools and effects stay modules of their own. The rule is in AGENTS.md ("Changing the kit"). This reads every module under kit/ and
// fails when one of them
//   private  uses a private part of another module. kit/ and kit/studio/ hold modules, one file each. Any other folder in there is one module made
//            of parts (kit/motion/, kit/teardown/), and its parts are private, but for the ones kit/modules.json lists. In Python a name that
//            starts with _ is private too. In JavaScript nothing else can be reached: what a file does not export is not there for others.
//   style    reads or sets the look by itself: a style setting of cut.json or captions.js (kit/look.cjs has their names), or our own presets, packs,
//            themes and saved looks. A module gets the look from resolve() or open() in kit/look.cjs. For what draws, tests/look-boundary.test.mjs
//            is stricter
//   paint    has a color or a font of its own. The ones of the reel are in look.paint and look.words.theme
//   new      came after kit/modules.json and is not in it, or does not say at its top what goes in (In:) and what comes out (Out:)
// What did one of these before there was a rule is listed below, with the reason. The lists only get shorter: an entry that is not needed any more
// fails too. A file of more than 400 lines fails, and so does a longer one from before that grows past the room.
// Run: node tests/module-boundaries.test.mjs   (npm run check runs it too)
import { left } from './fixtures/tools.cjs';
import assert from 'assert';
import { execFileSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { createRequire } from 'module';
import { dirname, join, posix } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), LOOK = createRequire(import.meta.url)('../kit/look.cjs'), read = f => readFileSync(join(ROOT, f), 'utf8');
// every problem is told in one go, so a merge is not fixed one round at a time
const bad = [], t = (name, fn) => { const l = (fn() || []).filter(Boolean); bad.push(...l); console.log((l.length ? 'FAIL ' : 'ok ') + name); };

// ---------- from before the rule: the reason, and the files (from kit/) ----------
const PRIVATE = {
  'the parts in kit/teardown/ are its own': 'teardown.mjs videomd2reel.cjs',
  'takes how light a color is from teardown/palette.cjs': 'ref-look.cjs',
  'compares two words with teardown/util.cjs': 'phrase-group.cjs',
  'writes a color the way titlelook.py does, with its _snap': 'title_roles.py',
};
const STYLE = {
  'part of the look: kit/look.cjs asks it': 'ref-look.cjs rules.cjs',
  'keeps our presets, packs and saved looks': 'brand-import.mjs packs.cjs preset.cjs stylelook.cjs',
  'plans or edits a reel: it writes style into the two files, and open() reads it there': 'autocaption.mjs beats.cjs choices.cjs grade-pick.cjs locks.cjs recreate.cjs reel.cjs reelmd.cjs reframe.cjs sections.cjs title-mix.cjs word-edits.cjs',
  'writes captions, so it has to know which words already show': 'word-cover.cjs',
  'a check: it judges what the two files say': 'check.mjs fidelity.cjs joins.cjs legibility.py picturecheck.cjs plan-check.mjs smoke.mjs verify.mjs studio/judge.mjs studio/render-review.mjs',
  'has to know if a picture can be used again': 'export-frame.cjs placing.cjs',
  'shows our presets, packs and themes to pick from, or takes the pick': 'menu.mjs pack-preview.mjs sheets.mjs showcase.mjs studio/core.mjs studio/reference.mjs studio/server.mjs',
  'a preview: it shows a pick, or the cuts, before they are rendered': 'studio/board-preview.mjs studio/look-sample.mjs studio/preview.mjs studio/quick-render.mjs studio/step-sample.mjs studio/storyboard.mjs',
  'saves, mixes or describes looks': 'studio/lookmix.mjs studio/reel-style.mjs studio/ref-effects.mjs studio/style-memory.mjs studio/stylelooks.mjs studio/templates.mjs teardown/palette.cjs',
  'brings the look of an earlier reel back with it': 'snapshots.cjs',
};
// the two files that must not grow may not read more of it either
const STYLE_MOST = { 'reel.cjs': 47, 'studio/server.mjs': 2 };
// with how many colors and fonts it has
const PAINT = {
  'follows no reference yet (LOOK-PATH.md): motion tracks, repo cards, spoken effects': { 'motion/blender.mjs': 1, 'motion/blender/scene3d.py': 1, 'motion/library.cjs': 60, 'repo-mockups.mjs': 19, 'spoken_fx/effects.py': 15 },
  'things in the colors people know them by: a heart, window buttons, code': { 'overlay.html': 41 },
  'the light of a film burn, and a red ribbon': { 'xfx.cjs': 11 },
  'a label, confetti or flare whose color was not read or given': { 'scenes.cjs': 9 },
  'the frame round the split panel, until a reel sets its own': { 'split.cjs': 1 },
  'the named colors a person picks from in the chat': { 'studio/palettes.mjs': 14 },
  'pictures for the menu or a contact sheet, not a reel': { 'pack-preview.mjs': 1, 'render-menu.mjs': 4, 'showcase.mjs': 4, 'studio/look-sample.mjs': 1, 'teardown.py': 1 },
  'a test, an example in a message, the last letter there is (0x10ffff)': { 'smoke.mjs': 15, 'studio/wizard/plan.mjs': 1, 'title_roles.py': 1, 'web-media.mjs': 1 },
};
// more than 400 lines, with how many
const LONG = {
  'studio/server.mjs': 2328, 'overlay.html': 1944, 'studio/web/src/studio.css': 1522, 'reel.cjs': 1360, 'smoke.mjs': 1315, 'studio/core.mjs': 1043, 'teardown.py': 927, 'showcase.mjs': 857, 'spoken_fx/effects.py': 665,
  'mcp.mjs': 669, 'brain.cjs': 602, 'reelmd.cjs': 600, 'check.mjs': 562, 'studio/broll-api.mjs': 583, 'clip.py': 501, 'assemble.cjs': 496, 'motion/library.cjs': 493, 'studio/reference.mjs': 491, 'menu.mjs': 478,
  'mask.py': 508, 'titlelook.py': 448, 'studio/wizard/plan.mjs': 446, 'brand_art.py': 423, 'studio/web/src/BRoll.jsx': 421, 'repo-broll.mjs': 418, 'mask_refine.py': 407, 'rules.cjs': 408,
};
const MOST = 400, ROOM = 20;

// ---------- the modules ----------
const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); } catch { return []; } };
const FILES = git('ls-files', '-co', '--exclude-standard', 'kit').filter(f => /\.(cjs|mjs|jsx?|py|html|css)$/.test(f) && !/^kit\/(example|themes|studio\/public)\//.test(f) && existsSync(join(ROOT, f)));
if (!FILES.length) { left('git cannot list the files of the kit here, so its modules were not checked'); process.exit(0); }
const OPEN = JSON.parse(read('kit/modules.json')).modules, PAGE = /^kit\/studio\/web\//; // Studio's page is no reel, and has a guide of its own (docs/DESIGN.md)
const PY = Object.fromEntries(FILES.filter(f => f.endsWith('.py')).map(f => [posix.basename(f, '.py'), f]));
const home = f => (/^kit\/(?:studio\/)?(?!studio\/)[^/]+(?=\/)/.exec(f) || [null])[0]; // the folder a part is in; null for a module that is one file

// ---------- what a module does ----------
const all = (code, re) => [...code.matchAll(re)].map(m => m.slice(1).find(Boolean));
// our own style: the files it is in, and the modules that keep it
const HOUSE = /\b(?:readFileSync|readdirSync|copyFileSync|writeFileSync|join|require|import|from)\b[^;]*?['"`/](theme\.js|look\.json|presets|packs|themes|(?:preset|packs|stylelook|lookplan|ref-look)\.cjs)['"`/]|process\.env\.(?:THEME|FONTS)\b|window\.THEME\b/;
// the edit: its files, what modules call them, and the style settings in them. A module may call them something else, or read a setting right off the file
const EDIT = [[String.raw`cut\.json`, 'cut|C', LOOK.PICTURE], [String.raw`captions\.js|readCaptions\(`, 'caps|CAP', LOOK.WORDS]];
const SHOTS = /\bconst (\w+) of [^;{\n]*?\bsegs\b|\bsegs\b(?: \|\| \[\]\))?\)?\.(?:map|forEach|filter|find|findIndex|some|every|flatMap)\(\(?(\w+)/g;
const setting = (names, keys, file = '(?!)') => {
  const who = String.raw`\b(?:${names.join('|')})\b`, key = String.raw`\b(?:${keys.join('|')})\b(?!\()`;
  return new RegExp(String.raw`(?:${who}(?: ?\|\| ?\{\}\))?|(?:${file})[^;]*?\))(?:\??\.|\.get\(['"]|\[['"])${key}|\{[^{}=]*${key}[^{}]*\} ?= ?${who}(?![.(])`, 'g');
};
const settings = code => [...EDIT.map(([file, usual, keys]) => setting([usual, ...all(code, new RegExp(String.raw`\b(\w+)\s*=(?![=>])\s*[^;=]*?(?:${file})`, 'g'))], keys, file)), setting(['(?!)', ...all(code, SHOTS)], LOOK.SHOT)];
// a color with a hue (white, black and grey are nobody's), and a font or a color by its name
const COLOR = /(?<![&\w])(?:#(?=[a-f]*\d|[0-9a-f]{6})|0x(?=[0-9a-f]{6}\b))([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|(?:\brgba?|\bfill ?= ?)\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/gi;
const NAME = /\bhsla?\(|(?:color|fill|stroke|background)\w*\s*[:=]\s*['"]?(?:lime|yellow|gold|orange|red|pink|magenta|purple|blue|cyan|teal|green)['";}]|(?:font-family: ?|\bfont\s*[:=]\s*['"`]?[^;'"`}]*?\d(?:px|r?em|v[wh])\S*\s+)['"\\]*(?!look-|inherit|sans|serif|mono|system|ui-)[a-z][\w ]*/gi;
const hue = ([, hex, ...rgb]) => { const v = hex ? (hex.length < 6 ? [...hex].map(c => c + c) : hex.match(/../g)).slice(0, 3).map(c => parseInt(c, 16)) : rgb; return Math.max(...v) - Math.min(...v) > 40; };
const DOC = /^\s*(?:\/\*[\s\S]*?\*\/|"""[\s\S]*?""")/gm;
function reach(f, text) {
  const out = { private: [], style: [], paint: [] }, comment = f.endsWith('.py') ? /(^|\s)# .*$/ : /(^|\s)\/\/ .*$/, lines = text.replace(DOC, d => d.replace(/.+/g, '')).split(/\r?\n/).map(l => l.replace(comment, '')), code = lines.join('\n');
  const draws = f !== 'kit/look.cjs' && !PAGE.test(f), looks = draws ? settings(code) : [], as = Object.fromEntries([...code.matchAll(/\b(\w+) as (\w+)/g)].map(m => [m[2], m[1]]));
  lines.forEach((l, i) => {
    const add = (rule, what) => out[rule].push(`${f}:${i + 1} ${what}`);
    const uses = to => { if (home(to) && home(to) !== home(f) && !OPEN[to] && FILES.includes(to)) add('private', to); };
    for (const p of all(l, /['"`](\.{1,2}\/[\w./-]+\.(?:cjs|mjs|jsx?))['"`]/g)) uses(posix.join(posix.dirname(f), p));
    if (f.endsWith('.py')) {
      for (const m of all(l, /^\s*(?:from (\w+) import|import ([\w, ]+))/g)) for (const mod of m.split(',')) uses(PY[mod.trim().split(' ')[0]] || '');
      for (const [, from, dot, name] of l.matchAll(/(?:\bfrom (\w+) import .*?\b|\b(\w+)\.)(_[a-z]\w*)/g)) if (PY[as[dot] || from || dot]) add('private', `${as[dot] || from || dot}.${name}`);
    }
    if (!draws) return;
    for (const m of [HOUSE.exec(l), ...looks.flatMap(re => [...l.matchAll(re)])]) if (m) add('style', m[1] || m[0]);
    for (const m of [...[...l.matchAll(COLOR)].filter(hue), ...l.matchAll(NAME)]) add('paint', m[0]);
  });
  return out;
}
// what a module that came after the list still needs. A part of a folder with a listed file needs nothing
function todo(f, text, open) {
  if (!open[f] && home(f) && Object.keys(open).some(x => home(x) === home(f))) return null;
  const says = ['In', 'Out'].every(k => new RegExp(String.raw`^\W*${k}:`, 'm').test(text.slice(0, 4000)));
  const needs = [!open[f] && 'a line in kit/modules.json', !says && 'what goes in (In:) and what comes out (Out:) at its top'].filter(Boolean);
  return needs.length ? `${f} is new and needs ${needs.join(', and ')}` : null;
}

// ---------- the checks ----------
const found = { private: {}, style: {}, paint: {} }; for (const f of FILES) for (const [rule, l] of Object.entries(reach(f, read(f)))) if (l.length) found[rule][f.slice(4)] = l;
// known: how many each file had before the rule, or Infinity when it may have any number
function same(rule, known, how) {
  return [...new Set([...Object.keys(found[rule]), ...Object.keys(known)])].map(f => {
    const l = found[rule][f] || [], n = l.length, was = known[f] || 0;
    if (n > was) return `${was ? `kit/${f} has ${n} now, ${was} before` : l[0] + (n > 1 ? ` and ${n - 1} more` : '')}: ${how}`;
    return n < (was === Infinity ? 1 : was) ? `kit/${f} has ${n ? `only ${n}` : 'none'} now: ${n ? 'lower its number' : 'take it off the list'}` : null;
  });
}
// the files of a list that gives a reason only
const any = groups => Object.fromEntries(Object.values(groups).flatMap(fs => fs.split(' ').map(f => [f, Infinity])));

t('no module uses a private part of another', () => same('private', any(PRIVATE), 'private. If it is for others too, list the file in kit/modules.json, or take the _ off the name'));
t('no module reads or sets the look by itself', () => same('style', { ...any(STYLE), ...STYLE_MOST }, 'take it from resolve() or open() in kit/look.cjs'));
t('no module has colors or fonts of its own', () => same('paint', Object.assign({}, ...Object.values(PAINT)), 'take a new color or font from the look (look.paint, look.words.theme)'));
t('a new module is in kit/modules.json, and says what goes in and what comes out', () => {
  // new: not there yet when git got the list. A clone without history, as CI has, sees nothing new
  const since = git('log', '-1', '--diff-filter=A', '--format=%H', '--', 'kit/modules.json')[0], before = new Set(since ? git('ls-tree', '-r', '--name-only', since, 'kit/') : FILES);
  return [...FILES.filter(f => !before.has(f) && /\.(cjs|mjs|js|py)$/.test(f) && !PAGE.test(f)).map(f => todo(f, read(f), OPEN)), ...Object.keys(OPEN).filter(f => !existsSync(join(ROOT, f))).map(f => `${f} is gone: take it out of kit/modules.json`)];
});
t('no long file but the ones from before', () => {
  const long = Object.fromEntries(FILES.map(f => [f.slice(4), read(f).split('\n').length - 1]).filter(([, n]) => n > MOST));
  const grew = Object.entries(long).filter(([f, n]) => n > (LONG[f] ? LONG[f] + ROOM : MOST))
    .map(([f, n]) => `kit/${f} has ${n} lines (${LONG[f] ? `${LONG[f]} before` : `${MOST} is the most for a new file`}): put new work in a module of its own`);
  return [...grew, ...Object.keys(LONG).filter(f => !long[f]).map(f => `kit/${f} is not long any more: take it off the list`)];
});

t('the check finds one that does, and leaves a good one alone', () => {
  const M = 'kit/pick-moments.mjs', B = 'kit/blob_check.py', rules = (f, text) => Object.entries(reach(f, text)).filter(x => x[1].length).map(x => x[0]);
  for (const [rule, f, text] of [
    ['private', M, "import { lev } from './teardown/util.cjs';"], ['private', 'kit/studio/moments.mjs', "const { lum } = require('../teardown/palette.cjs');"],
    ['private', B, 'from fontmatch import FONTS, _bgr'], ['private', B, 'import titlelook as TL\nc = TL._snap(c)'], ['private', B, 'import os, plate as P'],
    ['style', M, 'if (cut.grade === false) return;'], ['style', M, 'const z = (draft.cut || {}).punch;'], ['style', M, 'const { segs, finish } = cut;'], ['style', M, 'const c = caps?.captionColor;'], ['style', M, "const plan = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8'));\nconst zoom = plan.punch;"], ['style', M, 'const cuts = plan.segs.map(s => s.transition);'], ['style', M, "for (const s of JSON.parse(read('cut.json')).segs) {\n  if (s.transition) n++;\n}"],
    ['style', M, "const size = R.readCaptions(file).captionSize;"], ['style', B, "color = caps.get('captionColor')"], ['style', M, "const P = require('./preset.cjs');"], ['style', M, "const T = readFileSync(join(KIT, 'themes', 'aigent.js'), 'utf8');"],
    ['paint', M, "ctx.fillStyle = '#ffcc33';"], ['paint', M, "const box = 'drawbox=color=0xffd400';"], ['paint', M, "el.style.color = 'lime';"], ['paint', M, 'const css = `b{background:lime}`;'],
    ['paint', M, 'const css = `b{background:rgba(207,255,0,.5)}`;'], ['paint', M, 'const css = `b{font-family:Anton}`;'], ['paint', M, "ctx.font = '900 80px Anton';"], ['paint', B, 'd.text(at, word, fill=(207, 255, 0))'],
  ]) assert.deepStrictEqual(rules(f, text), [rule], text);
  assert.deepStrictEqual(rules(M, "const { look, cut, caps } = require('./look.cjs').open(build), E = require('./motion/engine.cjs');\nconst key = look.paint.colors[0] || '#fff', ends = cut.segs.map(s => s.out), said = caps.flips;"), []);
  assert.deepStrictEqual(rules(B, '"""Finds a blob.\nOut: [{"fill": "#fbc03e"}]\n"""\nimport cv2  # not fontmatch._bgr'), [], 'what a file says about itself is not what it does');
  const doc = '// Picks.\n// In: words\n// Out: moments', needs = (f, text, open) => (todo(f, text, open) || '').match(/modules\.json|In:/g);
  assert.deepStrictEqual([needs(M, '', {}), needs(M, doc, {}), needs(M, '', { [M]: 'x' }), needs(M, doc, { [M]: 'x' }), needs('kit/moments/part.mjs', '', { 'kit/moments/pick.mjs': 'x' })], [['modules.json', 'In:'], ['modules.json'], ['In:'], null, null]);
});
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
