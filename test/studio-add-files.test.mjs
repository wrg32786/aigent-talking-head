// Adding files, recording and the teleprompter on the new Studio page (kit/studio/web/src/studio/files.js, useAdd.jsx,
// RecordPanel.jsx), with no Chrome: what Studio takes and what the chat says about it, the same as the server's own lists; a
// video is asked about, music is not; and the recorder is never closed over a running take.
// Run: node --test test/studio-add-files.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCEPT, sortFiles, leftOut, asksOf, KINDS, cutTouched, losesEdit, losesSaid, uploadTo, addingSaid, addedSaid, hasFiles } from '../kit/studio/web/src/studio/files.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), read = f => readFileSync(join(ROOT, 'kit/studio', f), 'utf8'), src = f => read('web/src/studio/' + f);
const f = (name, size = 1) => ({ name, size });

test('the page takes the files the server takes, and no others', () => {
  const m = read('server.mjs').match(/const VIDEO = (\[[^\]]*\]), AUDIO = (\[[^\]]*\]);/);
  const [video, audio] = [m[1], m[2]].map(x => JSON.parse(x.replaceAll("'", '"')));
  assert.strictEqual(ACCEPT, [...video, ...audio].join(','));
  const s = sortFiles([f('Take 1.MP4'), f('bed.wav'), f('notes.pdf'), f('folder')]);
  assert.deepStrictEqual([s.video, s.music, s.other].map(l => l.map(x => x.name)), [['Take 1.MP4'], ['bed.wav'], ['notes.pdf', 'folder']]);
  assert.match(leftOut(s.other), /Left out: notes\.pdf, folder$/);
});

test('a video is asked about by name; of several, one at a time', () => {
  assert.deepStrictEqual(asksOf([f('take.mp4')]), { title: 'What is take.mp4?', more: '' });
  assert.deepStrictEqual(asksOf([f('a.mp4'), f('b.mov')]), { title: 'What is a.mp4?', more: '1 more after this one' });
  assert.match(src('useAdd.jsx'), /add\(asked\.slice\(0, 1\), kind\); setAsked\(a => a\.slice\(1\)\)/, 'an answer is for the first one only');
});

test('every kind is one the server knows, its name is safe in the address, and the agent is told in the chat page\u2019s words', () => {
  const known = read('server.mjs').match(/kind: footage, reference, music, plate or brand/);
  assert.ok(known); for (const k of KINDS) assert.ok(known[0].includes(k.kind), k.kind);
  assert.strictEqual(uploadTo('footage', 'a & b #1.mp4'), '/api/upload?kind=footage&name=a%20%26%20b%20%231.mp4');
  assert.strictEqual(addingSaid(f('take.mp4', 120_400_000)), 'Adding take.mp4, 120.4 MB');
  const old = read('web/static/chat.html');
  for (const kind of ['footage', 'reference', 'plate', 'music']) assert.ok(old.includes(addedSaid(kind, '${f.name}')), kind + ': ' + addedSaid(kind, 'x.mp4'));
});

test('only files from outside the page are files: an effect on its way to a card is none', () => {
  assert.strictEqual(hasFiles({ dataTransfer: { types: ['Files'] } }), true);
  assert.strictEqual(hasFiles({ dataTransfer: { types: ['application/x-studio-effect'] } }), false);
  assert.strictEqual(hasFiles({ dataTransfer: null }), false);
});

test('files go in one after another, and only a reference may come before there is a video', () => {
  assert.match(src('useAdd.jsx'), /line\.current = line\.current\.then\(\(\) => addFile\(f, kind\)\)/);
  assert.match(src('store.jsx'), /if \(kind !== 'reference'\) await needVideo\(\);/);
});

test('the recorder: a running take is never closed over, and only its own frame is heard', () => {
  assert.match(src('App.jsx'), /const closeRec = \(\) => \{ if \(live\.current\) return S\.note\(/);
  assert.match(src('RecordPanel.jsx'), /e\.origin !== location\.origin \|\| !frame\.current \|\| e\.source !== frame\.current\.contentWindow/);
  assert.match(src('RecordPanel.jsx'), /allow="camera; microphone; clipboard-write"/);
  assert.match(src('Drawer.jsx'), /const BEHIND = '#chat, #stage, #recorder, \.resizer'/, 'behind a sheet the recorder is out of reach too');
  assert.match(read('web/src/RecordOnly.jsx'), /addEventListener\('drop', no\)/, 'a file dropped on the recorder does not open in its place');
  assert.match(read('web/src/studio/RecordPanel.jsx'), /src="\/record\?framed"/); assert.match(read('web/src/studio.css'), /\.rec-only\.framed \.rec-head \{ display: none; \}/, 'one heading, one close button'); assert.match(read('web/src/studio/RecordPanel.jsx'), /'Saving the take' : held === now.phase \? 'Stop the take first'/, 'the outer line says what the hidden one said');
});

test('a new take clears the edit, so the page says so before My take and before Record, and only when there is an edit', () => {
  const v = (state, more) => ({ state: { job: 'j', footage: ['a.mp4'], ...state }, ...more });
  for (const x of [v({ cut: { scoredBy: 'rules', picked: true } }), v({ pieces: { 'a.mp4': { ids: ['p1'] } } }), v({ lines: { 'a.mp4': {} } }), v({ cleanup: { on: true } }), v({ drafted: { key: 'k' } }), v({}, { draftPreview: { segs: [] } }), v({ broll: { j: { slots: { a: 1 } } } })]) assert.strictEqual(losesEdit(x), true, JSON.stringify(x));
  for (const x of [null, v({}), v({ cut: { scoredBy: 'rules', candidates: [{ id: 'c1' }] }, lines: {}, pieces: {}, cleanup: { on: false } }), v({ draftStale: true, drafted: null, cut: null, broll: { j: { slots: {} } } }, { draftPreview: { segs: [] } }), { state: { cut: {} } }]) assert.strictEqual(losesEdit(x), false, JSON.stringify(x));
  // the same answer as the server's own rule for clips nobody has touched
  const ours = new Function(read('server.mjs').match(/^const oursUntouched = .*$/m)[0] + '\nreturn oursUntouched;')();
  for (const c of [{}, { pending: 'transcript', scoredBy: null }, { scoredBy: 'rules', candidates: [{ id: 'a' }] }, { scoredBy: 'agent' }, { scoredBy: 'rules', picked: true }, { candidates: [{ by: 'you' }] }, { candidates: [{ trimmed: true }] }]) assert.strictEqual(cutTouched(c), !ours(c), JSON.stringify(c));
  assert.match(losesSaid('My take'), /^My take starts this edit over: .*cleared.*New video/);
  assert.ok(src('useAdd.jsx').includes("losesSaid('My take')") && src('RecordPanel.jsx').includes("{loses && !now && <p"));
});

test('a take keeps its video from the countdown on, starts at 0:00, and is said to be saved only once its file is ready', () => {
  assert.match(src('App.jsx'), /if \(id === 'new' && live\.current\) \{ live\.hold\(\); return S\.note\(/);
  assert.match(read('web/src/Recorder.jsx'), /const busy = \['countdown', 'recording', 'paused', 'saving'\]/, 'the countdown counts as a take');
  assert.match(read('web/src/Recorder.jsx'), /setSecs\(0\);[^\n]*\n\s*if \(countdownOn\)/);
  assert.match(src('RecordPanel.jsx'), /status === 'ready' \? `Take \$\{done\} saved`/); assert.ok(read('web/src/RecordOnly.jsx').includes("toChat(framed ? { saved: id } : 'take')"));
});

test('a long file name keeps its extension', () => {
  const safe = new Function('basename', 'extname', read('server.mjs').match(/^const safeName = .*$/m)[0] + '\nreturn safeName;')(basename, extname);
  const long = safe('x'.repeat(97) + '.mp4'); assert.ok(long.length === 80 && long.endsWith('x.mp4'), long);
  assert.deepStrictEqual(['my take #2.MP4', '', '../../a.mov', 'y'.repeat(90)].map(safe), ['my-take-2.MP4', 'file', 'a.mov', 'y'.repeat(80)]);
});

test('a script goes to the teleprompter from the chat and from a saved teardown', () => {
  for (const file of ['ChatRail.jsx', 'BankDrawer.jsx']) assert.ok(src(file).includes('Read it in the teleprompter'), file);
});
