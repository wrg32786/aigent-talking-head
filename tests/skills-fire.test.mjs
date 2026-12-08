// Skills fire on their own: one short main file, topic files that are read when needed, and what fires by itself on each kind of line.
// Run: node tests/skills-fire.test.mjs
import assert from 'assert';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), SK = join(ROOT, 'skills', 'aigent-studio'), work = mkdtempSync(join(tmpdir(), 'skills-')); process.env.STUDIO_DIR = join(work, 'studio');
const C = await import('../kit/studio/core.mjs'), BEATS = await import('../kit/studio/beat-plan.mjs'), FX = await import('../kit/effect-skills.mjs'), USE = createRequire(import.meta.url)('../kit/effect-use.cjs');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); }, read = f => readFileSync(join(SK, f), 'utf8').replace(/\r\n/g, '\n'); // a Windows checkout (core.autocrlf) reads as CRLF
const code = ['kit', 'kit/studio', 'kit/motion'].flatMap(d => readdirSync(join(ROOT, d)).filter(f => /\.mjs$/.test(f)).map(f => readFileSync(join(ROOT, d, f), 'utf8'))).join('\n');

try {
  t('the main file is short, and every topic file it names is there and says when to read it', () => {
    const main = read('SKILL.md'); const gate = 'Book gates are mandatory at storyboard approval and render.'; assert.ok(main.includes(gate)); assert.ok(main.replace('\n'+gate+'\n','').length < 8000, `the main skill file is read every time: ${main.length} characters`); const links = [...main.matchAll(/\]\(((?:beats|topics)\/[a-z-]+\.md|[A-Z-]+\.md)\)/g)].map(m => m[1]); assert.ok(links.length > 12);
    for (const f of links) { assert.ok(existsSync(join(SK, f)), f); if (f.startsWith('topics/')) assert.ok(/^# .+\n\nRead this when /.test(read(f)) || /Read this when/.test(read(f).slice(0, 400)), `${f} says when to read it`); }
    for (const f of readdirSync(join(SK, 'topics'))) assert.ok(links.includes('topics/' + f), `topics/${f} is not in the main file, so nobody reads it`);
    for (const f of [...readdirSync(join(SK, 'topics')).map(x => 'topics/' + x), ...readdirSync(join(SK, 'beats')).map(x => 'beats/' + x), 'SKILL.md']) { assert.ok(!read(f).includes('—'), f + ' has an em dash'); for (const m of read(f).matchAll(/\]\((?!https?:)([^)#]+\.md)/g)) assert.ok(existsSync(join(SK, dirname(f), m[1])), `${f} links to ${m[1]}, which is not there`); }
    const p = read('chat-agent-prompt.md'); assert.ok(/Read skills\/aigent-studio\/SKILL\.md now/.test(p) && /do not read the others before/.test(p) && /studio_judge/.test(p) && /fix every flag in your next draft when they say go: one draft for each go/.test(p));
  });

  t('each kind of line says what it is, what happens, when, where and what to avoid, with things that exist and tools that exist', () => {
    assert.deepStrictEqual(Object.keys(FX.BEATS).sort(), ['contrast', 'cta', 'hook', 'name', 'number', 'proof']); assert.deepStrictEqual(FX.checkSkills(), []);
    for (const [id, b] of Object.entries(FX.BEATS)) {
      for (const k of ['label', 'spot', 'does', 'when', 'where', 'avoid']) assert.ok(String(b[k] || '').length > 3, `${id}.${k}`); assert.ok(b.moments.every(m => USE.MOMENTS[m]), id);
      for (const f of b.first) { const u = USE.useOf(f); assert.ok(u, `${id}: ${f} is not in the catalog`); assert.ok(u.moments.some(m => b.moments.includes(m)), `${f} is not for a ${id}`); } for (const x of b.tools) assert.ok(code.includes(`name: '${x.tool}'`), `${id}: there is no tool ${x.tool}`);
      const f = read(`beats/${id}.md`); assert.ok(f.includes(b.where) && f.includes(b.avoid) && b.first.every(x => f.includes(USE.useOf(x).avoid)), `beats/${id}.md has the when, where and avoid of what it names`);
    }
  });

  t('a script in plain words: each kind of line is found, gets something that fits it, and nobody names an effect', () => {
    const lines = ['I left my job to film elk', 'In two weeks I got 10,000 followers', 'Most people buy a camera but I used Beacon', 'My client Anna said it changed everything', 'Comment COD and I send you the guide'], s = { ...C.defaultState(), job: 'x' }, beats = lines.map((said, i) => ({ n: i + 1, start: i * 3, end: i * 3 + 2.8, said }));
    const { beats: P } = BEATS.suggest(s, beats); assert.deepStrictEqual(P.map(b => b.type).filter(Boolean).slice(0, 2), ['hook', 'number']); assert.strictEqual(P[4].type, 'cta'); assert.ok(P[2].moments.includes('objection'), 'most people ... but: a contrast');
    for (const b of P.filter(b => ['hook', 'number', 'cta'].includes(b.type))) { const own = new Set(FX.BEATS[b.type].moments); assert.ok(b.fires.some(f => (USE.useOf(f.id) || { moments: [] }).moments.some(m => own.has(m))), `${b.type}: ${JSON.stringify(b.fires)}`); assert.ok(b.fires.every(f => f.why)); }
    assert.ok(FX.BEATS.number.first.includes(P[1].fires[0].id), `the number gets a number treatment: ${P[1].fires[0].id}`); const logo = P.flatMap(b => b.tools || []).find(x => x.tool === 'fetch_logo'); assert.ok(logo && /beacon/i.test(logo.for), `the real logo is fetched without being asked: ${JSON.stringify(P.flatMap(b => b.tools || []))}`);
  });
  console.log(`\n${n} skill tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
