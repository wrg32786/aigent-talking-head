// Storyboard sign-off from the AIgent Inbox (kit/studio/inbox-approve.mjs): only a Yes signed with the person's pinned key counts,
// for the board as it was when the card was made. A key made here stands in for theirs; the pin file is a temp one.
// Run: node --test test/inbox-approve.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const work = mkdtempSync(join(tmpdir(), 'inbox-approve-')), slug = '11111111-2222-4333-8444-555555555555', job = 'take-two';
process.env.STUDIO_INBOX_PIN = join(work, 'inbox-pin.json');
const IA = await import('../kit/studio/inbox-approve.mjs'), SBR = await import('../kit/studio/sb-ready.mjs');
const key = () => { const k = generateKeyPairSync('ed25519'); return { priv: k.privateKey, pub: k.publicKey.export({ format: 'jwk' }).x }; };
const will = key(), fp = 'ABCD-0123-4567-89AB-CDEF-0123-4567-89AB';
writeFileSync(process.env.STUDIO_INBOX_PIN, JSON.stringify({ [slug]: { version: 'v1', pub: will.pub, fp } }));
const board = { signature: 'd22efcd65016ed70', cards: [1, 2, 3, 4, 5].map(n => ({ n, start: n - 1, end: n, said: 'line ' + n })) };
const answer = (cards, o = {}, k = will) => {
  const a = { decision: IA.decisionId(job, board.signature, cards), rev: 1, seat: 'pheme', kind: 'ship', word: true, ...IA.cardText(job, cards), choice: 'Yes', text: '', at: Date.now(), fp, ...o };
  return { ...a, sig: sign(null, Buffer.from(IA.signedText(slug, a), 'utf8'), k.priv).toString('base64url') };
};
const root = () => { const r = mkdtempSync(join(work, 'root-')); mkdirSync(join(r, 'jobs', job), { recursive: true }); return r; };
const ready = r => Object.keys(JSON.parse(readFileSync(join(r, 'jobs', job, 'storyboard.ready.json'), 'utf8')).ready || {});

test.after(() => rmSync(work, { recursive: true, force: true }));

test('an unsigned answer is refused, however it reads', () => {
  const { sig, fp: _, ...unsigned } = answer([5]);
  assert.throws(() => IA.check({ slug, answer: unsigned, job, board }), /not signed/);
});

test('a Yes signed with their key signs off exactly the cards it names, once', () => {
  const r = root(), a = answer([5]);
  assert.deepEqual(IA.card(job, board, [5]), { id: a.decision, q: a.q, yes: a.yes, ctx: 'Studio\'s checks found nothing wrong.', word: true }, 'the card Studio gives agents to post is the one it accepts');
  assert.deepEqual(IA.approve({ root: r, slug, answer: a, job, board }).cards.map(c => c.n), [5]);
  assert.deepEqual(ready(r), ['5']);
  assert.throws(() => IA.approve({ root: r, slug, answer: a, job, board }), /used already/, 'the same signed answer does not sign off twice');
  assert.deepEqual(IA.approve({ root: r, slug, answer: answer('all'), job, board }).cards.length, 5, 'all names every card');
});

// Pheme 12-13, take 2 v7: all nine signed cards read "changed since you checked it" and the signature was spent. The sign-off was
// stored with the key's fingerprint over the card's own (setReady spreads how after fp), so no card could ever read ready
test('a signed sign-off reads ready: the card keeps its own fingerprint, the key\'s is kept beside it', () => {
  const r = root();
  IA.approve({ root: r, slug, answer: answer([2, 3]), job, board });
  assert.deepEqual(SBR.status(r, job, board.cards).filter(s => s.ready).map(s => s.n), [2, 3], 'both cards read ready');
  const got = JSON.parse(readFileSync(join(r, 'jobs', job, 'storyboard.ready.json'), 'utf8')).ready['2'];
  assert.equal(got.fp, SBR.cardFp(board.cards[1])); assert.equal(got.keyFp, fp); assert.equal(got.by, 'inbox');
});

test('a storyboard changed since the card was made voids the answer', () => {
  assert.throws(() => IA.check({ slug, answer: answer([5]), job, board: { ...board, signature: '0123456789abcdef' } }), /storyboard changed/);
});

test('a signature from another key is refused, and so is an answer changed after it was signed', () => {
  assert.throws(() => IA.check({ slug, answer: answer([5], {}, key()), job, board }), /does not match their key/);
  assert.throws(() => IA.check({ slug, answer: { ...answer([5]), decision: IA.decisionId(job, board.signature, 'all') }, job, board }), /does not match their key/, 'cards widened after signing');
  assert.throws(() => IA.check({ slug, answer: answer([5], { decision: IA.decisionId(job, board.signature, 'all') }), job, board }), /does not name the cards/, 'a card that reads card 5 but carries the id .all, signed as it was');
  assert.throws(() => IA.check({ slug, answer: answer([5], { choice: 'No' }), job, board }), /not Yes/);
  assert.throws(() => IA.check({ slug, answer: answer([5], { fp: 'FFFF-0123-4567-89AB-CDEF-0123-4567-89AB' }), job, board }), /pinned key/);
  assert.throws(() => IA.check({ slug, answer: answer([5], { at: Date.now() - 8 * 24 * 3600e3 }), job, board }), /older than a week/);
  assert.throws(() => IA.check({ slug, answer: answer([5], { word: false }), job, board }), /word card/);
  assert.throws(() => IA.check({ slug, answer: answer([9]), job, board }), /no card 9/);
  assert.throws(() => IA.check({ slug, answer: answer([5]), job: 'other-video', board }), /open video is other-video/);
});

// the routes are reached through the real server, not only the module: main 6ca6b643 answered both with 404 "no such
// endpoint" because server.mjs sent only storyboard/approve and /waive on to the memory routes
test('the real server answers both Inbox routes', async () => {
  const { spawn } = await import('node:child_process'), { fileURLToPath } = await import('node:url');
  const p = spawn(process.execPath, [fileURLToPath(new URL('../kit/studio/server.mjs', import.meta.url)), '--port', '0', '--no-open'], { env: { ...process.env, CI: '1', STUDIO_DIR: mkdtempSync(join(work, 'studio-')) } });
  try {
    const url = await new Promise((ok, bad) => { let out = ''; p.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); p.stderr.on('data', d => { out += d; }); p.on('close', c => bad(new Error('server exited ' + c + ': ' + out))); });
    for (const [path, init] of [['/api/storyboard/inbox-card?cards=5', {}], ['/api/storyboard/approve-signed', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug, answer: answer([5]) }) }]]) {
      const r = await fetch(url + path, init), j = await r.json();
      assert.deepEqual([r.status, j.error], [409, 'there is no storyboard yet: draft first'], path);   // a fresh session has no board
    }
  } finally { p.kill(); }
});
