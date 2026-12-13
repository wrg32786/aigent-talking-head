process.env.STUDIO_MODE = 'gated'; // Legacy per-flag waiver and sign-off.
import { bookPlan } from './fixtures/book-plan.mjs';
// A drift from the plan the person chose on purpose is waived, one flag at a time (lap4a/lap4d, 2026-12-05: "go with small letters for now", "keep AWAY as
// is" and a dropped title kept every card unready and refused the render, so no lap could render). The agent waives it with their message and why
// (waive_flag: POST /api/storyboard/waive, kit/studio/sb-ready.mjs waive); it is written down in the notes, shown on its card, blocks neither the sign-off
// nor the render, and stays waived through later drafts. Text nobody can read is never waived: it is fixed.
// Run: node tests/plan-waiver.test.mjs   (part of npm run check; needs nothing but Node)
import assert from 'assert';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'plan-waiver-')), JOB = `plan-waiver-${process.pid}`;
process.env.STUDIO_DIR = join(work, 'studio');
const C = await import('../kit/studio/core.mjs'), SBR = await import('../kit/studio/sb-ready.mjs'), NOTES = await import('../kit/studio/notes.mjs'), API = await import('../kit/studio/memory-api.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const plan = (drift, words, at, what) => ({ check: 'plan', drift, at, end: at + 1, words, what, fix: 'draw it as the plan has it' });
const board = (shift = 0) => ({ ready: true, changedAt: 0, cards: [
  { n: 1 + shift, start: 0, end: 3, said: 'aigent-os is their operating system.', problems: [plan('hero-case', ['aigent-os'], 1 + shift, '"aigent-os" is drawn in small letters')] },
  { n: 2 + shift, start: 3, end: 6, said: 'Want two weeks away, too?', problems: [plan('hero-small', ['two', 'weeks'], 4 + shift, '"TWO WEEKS" is drawn 8.2% of the frame high'), { check: 'text', at: 5, end: 5.5, words: ['too'], what: 'letters on letters', fix: 'move it' }] },
] });
let B = board();
const route = API.mount({ json: (res, code, body) => { res.code = code; res.body = body; return true; }, readBody: async req => req.body, update: f => { const x = C.load(); f(x); C.save(x); }, boardNow: () => B, beatsNow: () => [] });
const post = async (path, body) => { const res = {}; try { await route({ method: 'POST', headers: {}, body }, res, new URL('http://x' + path)); } catch (e) { return { code: e.code, error: e.message }; } return res; };
const say = text => { const s = C.load(), id = Math.max(0, ...s.chat.map(m => m.id)) + 1; s.chat.push({ id, role: 'user', from: 'ui', to: 'agent', text, at: new Date().toISOString() }); C.save(s); return id; };
const open = () => SBR.summary(C.ROOT, JOB, B.cards).text.map(p => `${p.n} ${p.drift || p.check}`);

try {
  const s = C.load(); s.job = JOB; C.save(s);
  NOTES.setPlan(JOB, bookPlan());
  await t('every flag blocks the board at first', () => assert.deepStrictEqual(open(), ['1 hero-case', '2 hero-small', '2 text']));
  await t('lap4a: "go with small letters for now" waives that one flag, with their words and why, in the notes too', async () => {
    const m = say('yes, go with small letters for now'), r = await post('/api/storyboard/waive', { card: 1, drift: 'hero-case', why: 'they want small letters for now, until capitals work', message: m });
    assert.strictEqual(r.code, 200, JSON.stringify(r)); assert.deepStrictEqual(open(), ['2 hero-small', '2 text']);
    const w = Object.values(SBR.read(C.ROOT, JOB).waived); assert.deepStrictEqual([w.length, w[0].why, w[0].message, w[0].said], [1, 'they want small letters for now, until capitals work', m, 'yes, go with small letters for now']);
    assert.match(NOTES.text(JOB), /Kept as they chose, card 1: "aigent-os" is drawn in small letters \(they want small letters for now, until capitals work\)/);
  });
  await t('text nobody can read is never waived, a waiver needs why and their own message, and a flag must be on the card', async () => {
    const m = say('keep it');
    assert.deepStrictEqual([(await post('/api/storyboard/waive', { card: 2, drift: 'text', why: 'they like it', message: m })).code, (await post('/api/storyboard/waive', { card: 2, drift: 'hero-small', message: m })).code, (await post('/api/storyboard/waive', { card: 2, drift: 'hero-small', why: 'x', message: 999 })).code, (await post('/api/storyboard/waive', { card: 2, drift: 'hero-case', why: 'x', message: m })).code], [409, 400, 400, 404]);
  });
  await t('lap4d: "keep AWAY as is" waives the size flag; the card signs off with no textOk and the render gate is clear once every card is checked', async () => {
    assert.strictEqual((await post('/api/storyboard/waive', { card: 2, drift: 'hero-small', why: 'they keep the brush word at the size they chose', message: say('go, keep AWAY as is') })).code, 200);
    B.cards[1].problems.pop(); // the text fault is fixed in the next draft
    const r = await post('/api/storyboard/approve', { message: say('looks good, render it') }); assert.strictEqual(r.code, 200, JSON.stringify(r)); assert.strictEqual(SBR.gateMessage(SBR.summary(C.ROOT, JOB, B.cards)), null);
  });
  await t('a later draft keeps the waiver (the card moved), and the card shows it as kept', () => {
    B = board(1); B.cards[1].problems.pop(); assert.deepStrictEqual(open(), []);
    assert.deepStrictEqual(SBR.marked(SBR.read(C.ROOT, JOB), B.cards[0].problems).map(p => p.waived.why), ['they want small letters for now, until capitals work']);
  });
  await t('it is wired in: the agent\'s tool, the storyboard cards and the page', () => {
    const src = f => readFileSync(join(ROOT, f), 'utf8');
    assert.ok(src('kit/studio/memory-tools.mjs').includes("name: 'waive_flag'") && src('kit/studio/server.mjs').includes('storyboard\\/(approve|waive|approve-signed|inbox-card)$'));
    assert.ok(src('kit/studio/storyboard.mjs').includes('SBR.marked(') && src('kit/studio/public/chat.html').includes('Kept as you chose'));
  });
  console.log(`\nplan waiver: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); rmSync(join(ROOT, 'jobs', JOB), { recursive: true, force: true }); }
