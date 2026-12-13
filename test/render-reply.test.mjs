// The render route's answer (kit/studio/render-reply.mjs renderReply), built before the render starts so a throw is an error answer with no
// render behind it (row 31e01bda), and the notes told before a render (kit/studio/render-notes.mjs jobNotes, moved out of server.mjs).
// Run: node --test test/render-reply.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderReply } from '../kit/studio/render-reply.mjs';
import { jobNotes } from '../kit/studio/render-notes.mjs';

const base = { exports: { reel: true }, plan: [], notes: [] };

test('renderReply: the effects not placed, the effects with no renderer, and an fx with no unplaced (Pheme 12-11) answer without a throw', () => {
  const placed = renderReply({ ...base, fx: { plan: { effects: [] }, unplaced: ['glitch-hit', 'lens-flare'] }, effects: ['glitch-hit'] });
  assert.equal(placed.effectsUnplaced, 'Not placed, there was no room in the part of the video you chose: glitch hit, lens flare.');
  assert.deepEqual([placed.effectsSkipped, 'fix' in placed], [null, false]);
  const bare = renderReply({ ...base, fx: { plan: { effects: [{ fx: 'glitch-hit' }] } }, effects: [] });
  assert.deepEqual([bare.effectsUnplaced, bare.effectsSkipped], [null, null], 'an fx without unplaced (the ungated plan before PR 209)');
  const off = renderReply({ ...base, fx: null, effects: ['glitch-hit'] });
  assert.match(off.effectsSkipped, /Effects are not set up on this computer/);
  assert.deepEqual(off.fix, ['effects']);
  assert.deepEqual(Object.keys(renderReply({ ...base, fx: null, effects: [] })), ['exports', 'plan', 'notes', 'fx', 'effectsUnplaced', 'effectsSkipped'], 'the keys the route answered with before');
});

test('jobNotes: the spoken effects that use the cut-out are named; a job with none, or no file, gets the notes without them', t => {
  const root = mkdtempSync(join(tmpdir(), 'render-notes-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'kit')); mkdirSync(join(root, 'jobs', 'j'), { recursive: true });
  writeFileSync(join(root, 'kit', 'spoken-fx.json'), JSON.stringify({ effects: [{ id: 'halo-ring', name: 'Halo ring', uses: ['cut-out'] }, { id: 'comic-hit', name: 'Comic hit' }] }));
  const o = { mem: { needGB: 6, freeGB: 2 }, choice: 'front', hasMaskTitles: true, installed: true };
  assert.equal(jobNotes(root, 'j', o).length, 1, 'no spoken-fx.json: the cutout note only');
  writeFileSync(join(root, 'jobs', 'j', 'spoken-fx.json'), JSON.stringify({ effects: [{ id: 'halo-ring', start: 1, end: 2 }, { id: 'comic-hit', start: 3, end: 4 }] }));
  const n = jobNotes(root, 'j', o);
  assert.equal(n.length, 2); assert.match(n[1], /\(Halo ring\)/); assert.doesNotMatch(n[1], /Comic hit/);
});

// Pheme 12-13, take 2 v7: the render opened with "cut out with Studio's light cutout, edges will be rough" while the cloud GPU made the
// cutout (PR 278: the spoken effects take its best cutout when the cloud is set up)
test('jobNotes: with the cloud set up, the cut-out effects are said to be cut out on the cloud GPU, not with the light cutout', t => {
  const root = mkdtempSync(join(tmpdir(), 'render-notes-cloud-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'kit')); mkdirSync(join(root, 'jobs', 'j'), { recursive: true });
  writeFileSync(join(root, 'kit', 'spoken-fx.json'), JSON.stringify({ effects: [{ id: 'presenter-flicker', name: 'Presenter flicker', uses: ['cut-out'] }] }));
  writeFileSync(join(root, 'jobs', 'j', 'spoken-fx.json'), JSON.stringify({ effects: [{ id: 'presenter-flicker', start: 1, end: 1.2 }] }));
  const o = { mem: { needGB: 6, freeGB: 20 }, installed: true }, on = jobNotes(root, 'j', { ...o, cloud: true }), off = jobNotes(root, 'j', o);
  assert.equal(on.length, 1); assert.match(on[0], /\(Presenter flicker\) are cut out on the cloud GPU with Studio's best cutout/); assert.doesNotMatch(on[0], /are cut out with Studio's light cutout/);
  assert.equal(off.length, 1); assert.match(off[0], /\(Presenter flicker\) are cut out with Studio's light cutout/, 'without the cloud: as before');
  const server = readFileSync(new URL('../kit/studio/server.mjs', import.meta.url), 'utf8');
  assert.match(server, /RN\.jobNotes\(ROOT, s\.job, \{[^}]*cloud: require\('\.\.\/cloud\/backend\.cjs'\)\.pick\('setup'\)\.name === 'modal' \}\)/, 'the render asks with the cloud');
});
