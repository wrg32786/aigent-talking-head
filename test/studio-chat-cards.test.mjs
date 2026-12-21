// The questions the chat answers in place on the new Studio page (kit/studio/web/src/studio/cards.js, ChatCards.jsx), with
// no Chrome: the transcript waiting for a sign-off and the copied reference's colours show as the chat page showed them
// (drawTx, colBanner), and only the person's own click on the card answers them, through the page's own routes.
// Run: node --test test/studio-chat-cards.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { txKey, txCard, colorCard, APPROVE, KEEP } from '../kit/studio/web/src/studio/cards.js';

const SRC = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit', 'studio', 'web', 'src', 'studio'), read = f => readFileSync(join(SRC, f), 'utf8');
const WORDS = [[0.1, 0.4, 'Here'], [0.4, 0.6, 'are'], [0.6, 0.9, 'three'], [0.9, 1.3, 'signs']];

test('the transcript card: only words waiting for a sign-off, with the agent\u2019s changes marked', () => {
  for (const tx of [null, { status: 'none', words: null }, { status: 'transcribing' }, { status: 'error', words: WORDS }, { status: 'approved', words: WORDS }, { status: 'waiting', words: [] }]) assert.strictEqual(txCard(tx), null, JSON.stringify(tx));
  const c = txCard({ status: 'waiting', words: WORDS, changes: [{ start: 0.6, end: 0.9 }] });
  assert.strictEqual(c.title, 'The transcript waits for your sign-off');
  assert.deepStrictEqual(c.words.map(w => [w.text, w.changed]), [['Here', false], ['are', false], ['three', true], ['signs', false]]);
  assert.match(c.says, /^The agent changed one place, marked in the words\./);
  assert.match(txCard({ status: 'waiting', words: WORDS }).says, /^The agent has not changed anything\./);
  assert.strictEqual(txKey({ state: { job: 'j', footage: ['a.mp4'], txRev: 3 }, task: { status: 'running' } }), 'j|a.mp4|3|running');
});

test('the colour question: a copied look with colours not yet kept, never in AI-first mode, and a line when the agent asks', () => {
  const ref = { mode: 'recreate', out: 'o', extracted: { colors: [{ hex: '#ffcc00', role: 'key words' }, { hex: '#ffffff', role: 'small words' }] } };
  const v = (r, agent) => ({ state: { reference: r }, env: { agent: agent || {} } });
  assert.deepStrictEqual(colorCard(v(ref), 'gated'), { ask: true, title: 'Keep the reference\u2019s colours?', colors: [{ hex: '#ffcc00', role: 'key words' }, { hex: '#ffffff', role: 'small words' }] });
  assert.strictEqual(colorCard(v(ref), 'ai-first'), null, 'AI-first: the agent asks with the fonts');
  assert.strictEqual(colorCard(v(ref), undefined), null, 'not before the board has said its mode, nor when it failed to load');
  assert.strictEqual(colorCard(v({ ...ref, colors: { for: 'o|#ffcc00|#ffffff' } }), 'gated'), null, 'kept already');
  assert.strictEqual(colorCard(v({ ...ref, mode: 'influence' }), 'gated'), null);
  assert.deepStrictEqual(colorCard(v(ref, { connected: true }), 'gated'), { ask: false, says: 'You pick the colours and fonts of your titles in the chat.' });
  assert.deepStrictEqual([APPROVE, KEEP], [{ route: '/api/transcript/approve', body: { by: 'page' } }, { route: '/api/state', body: { reference: { colors: 'keep' } } }]);
});

test('only the person\u2019s own click answers: a click a script makes does nothing, and nothing answers by itself', () => {
  const cc = read('ChatCards.jsx');
  assert.match(cc, /const approve = async e => \{\r?\n\s+if \(!e\.isTrusted \|\| busy\) return;/);
  assert.match(cc, /const keep = async e => \{\r?\n\s+if \(!e\.isTrusted \|\| busy\) return;/);
  assert.match(cc, /<button type="button" className="btn" aria-disabled=\{busy === 'tx' \|\| undefined\} onClick=\{approve\}>/);
  assert.match(cc, /<button type="button" className="btn" aria-disabled=\{busy === 'col' \|\| undefined\} onClick=\{keep\}>/);
  assert.strictEqual((cc.match(/APPROVE\.route/g) || []).length, 1, 'one call that approves, in the click');
  assert.strictEqual((cc.match(/KEEP\.route/g) || []).length, 1, 'one call that keeps, in the click');
  assert.match(cc, /ask\('In the transcript, change '\)/); assert.match(cc, /ask\('Switch the colors to '\)/);
});
