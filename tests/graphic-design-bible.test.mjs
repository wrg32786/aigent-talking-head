// The Graphic Design Bible skill (video-ai-skills/graphic-design-bible, ideas from Theo Inglis's The Graphic Design Bible) and its named looks (looks.md):
// every look gives when, type, colour, layout, what Studio sets, why and what to avoid, and sets only what Studio can draw: font pairs and faces of its
// library, picks of its catalog, line treatments of its plan. Its fonts pass type sense's face rules and its word colours its colour rules, and the look
// rules hold: no lime, no outline or glow, the head in front of what sits at the top.
// Run: node tests/graphic-design-bible.test.mjs   (part of npm run check; no network, no render)
import assert from 'assert';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'gdb-'));
process.env.STUDIO_DIR = join(work, 'studio');
const read = f => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'), C = await import('../kit/studio/core.mjs'), PAL = await import('../kit/studio/palettes.mjs'); // a Windows checkout (core.autocrlf) reads as CRLF
const R = require('../kit/rules.cjs'), TS = require('../kit/type-sense/index.cjs'), USE = require('../kit/effect-use.cjs'), { plain } = require('../kit/caption-look.cjs'), { lum, ratio } = require('../kit/caption-contrast.cjs');
const PAIRS = require('../kit/fonts/faces.json').pairs, F = R.fontFaces(), CAT = C.catalog(), L = TS.LIMITS.palette;
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), FIELDS = ['When', 'Type', 'Colour', 'Layout', 'Studio sets', 'Why', 'Avoid'];
const looks = read('video-ai-skills/graphic-design-bible/looks.md').split(/^## /m).slice(1).map(sec => {
  const head = /^(.+?): `([a-z0-9-]+)`\n/.exec(sec) || [], field = Object.fromEntries(FIELDS.map(k => [k, (new RegExp(`^- \\*\\*${k}:\\*\\* (.+)$`, 'm').exec(sec) || [])[1]])), set = field['Studio sets'] || '';
  return { name: head[1], id: head[2], field, pair: (/fontPair `([a-z0-9-]+)`/.exec(set) || [])[1], roles: Object.fromEntries([...set.matchAll(/`(hero|sub|small|accent): ([a-z0-9-]+)`/g)].map(m => [m[1], m[2]])),
    ids: [...set.matchAll(/`([a-zA-Z]+:[a-z0-9-]+)`/g)].map(m => m[1]), colors: Object.fromEntries([...set.matchAll(/`(key|small|accent|ground) (#[0-9a-f]{6})`/g)].map(m => [m[1], m[2]])), set };
});

try {
  await t('ten named looks, each with when, type, colour, layout, what Studio sets, why and what to avoid, the same ten as the skill\'s table', () => {
    assert.strictEqual(looks.length, 10); const skill = read('video-ai-skills/graphic-design-bible/SKILL.md');
    for (const x of looks) {
      assert.ok(x.id && x.name, x.sec); for (const k of FIELDS) assert.ok((x.field[k] || '').length > 20, `${x.id}: ${k}`);
      assert.ok(skill.includes(`| \`${x.id}\` |`), `the skill's table has ${x.id}`); assert.ok(/\d+ (?:to \d+ )?px|percent|frame/.test(`${x.field.Type} ${x.field.Layout}`), `${x.id}: type or layout in phone terms`);
    }
    assert.strictEqual(new Set(looks.map(x => x.id)).size, 10);
  });

  await t('each look sets only what Studio has: a shipped pair or faces of the library in jobs they are drawn for, picks of the catalog and treatments of the plan', () => {
    for (const x of looks) {
      assert.ok(!!x.pair !== !!Object.keys(x.roles).length, `${x.id}: a pair or faces by job, one of them`);
      if (x.pair) assert.ok(PAIRS[x.pair], `${x.id}: no pair ${x.pair}`);
      for (const [role, id] of Object.entries(x.roles)) assert.ok(F[id] && F[id].roles.includes(role), `${x.id}: ${id} is no face for ${role}`);
      assert.ok(x.ids.length >= 2, `${x.id} sets picks`); for (const id of x.ids) assert.ok(CAT.items[id] || USE.useOf(id), `${x.id}: Studio has no ${id}`);
      assert.ok(!/outline|glow/i.test(x.set), `${x.id}: no outline or glow`);
    }
  });

  await t('the fonts of every look pass type sense: no near twins, no close accent, no face in the wrong job, two fonts and one accent at most', () => {
    for (const x of looks) {
      const roles = x.pair ? Object.fromEntries(['hero', 'accent', 'sub', 'small'].filter(k => PAIRS[x.pair][k]).map(k => [k, PAIRS[x.pair][k]])) : x.roles, faces = Object.fromEntries(Object.entries(roles).map(([k, id]) => [k, F[id]]));
      assert.deepStrictEqual(TS.pairing(faces, null, { shipped: !!x.pair }), [], `${x.id}: ${JSON.stringify(roles)}`);
    }
  });

  await t('the colours of every look: never lime, one key colour and one accent with a hue at most on the words, none that almost match, none of one lightness side by side', () => {
    for (const x of looks) {
      const all = Object.values(x.colors), words = [...new Set(['key', 'small', 'accent'].map(k => x.colors[k]).filter(Boolean))];
      assert.ok(x.colors.key && x.colors.small, `${x.id}: a key colour and the colour of the words people read`);
      assert.ok(all.every(c => PAL.nameOf(c) !== 'lime'), `${x.id}: lime in ${all}`);
      for (const [i, a] of words.entries()) for (const b of words.slice(i + 1)) { const d = TS.distance(a, b); assert.ok(d <= L.seen || d > L.same, `${x.id}: ${a} and ${b} almost match (${d})`); }
      const hues = words.filter(c => !plain(c)); assert.ok(hues.length <= L.hues, `${x.id}: ${hues.length} colours with a hue on the words`);
      if (hues.length === 2) assert.ok(ratio(lum(rgb(hues[0])), lum(rgb(hues[1]))) >= L.lightness, `${x.id}: ${hues} are of one lightness`);
      for (const c of all) assert.ok(x.field.Colour && x.set.includes(c), `${x.id}: ${c}`);
    }
  });

  await t('the look rules hold in the skill: no lime unless asked, no outline or glow, the head in front, and looks Studio cannot draw are offered as the nearest one', () => {
    const skill = read('video-ai-skills/graphic-design-bible/SKILL.md'), index = read('skills/aigent-studio/SKILL-INDEX.md');
    assert.ok(/Theo Inglis/.test(skill) && /The Graphic Design Bible/.test(skill) && !skill.includes('\u2014') && /\[looks\.md\]\(looks\.md\)/.test(skill));
    assert.ok(/\*\*No lime unless they ask\.\*\*/.test(skill) && /\*\*No outline and no glow on letters\*\*/.test(skill) && /\*\*The head stays in front\.\*\*/.test(skill));
    assert.ok(/## Looks Studio does not draw/.test(skill) && /Do not promise them/.test(skill));
    for (const f of ['designing-with-type', 'typography-principle', 'visual-design']) assert.ok(skill.includes(`../${f}/SKILL.md`), `points to ${f} for the rules they share`);
    assert.ok(/video-ai-skills\/graphic-design-bible\/looks\.md/.test(index), 'the skill index sends a look by its era or style there');
  });
  console.log(`\ngraphic design bible: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
