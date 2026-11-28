// Titles stay off a b-roll card that has its own text (real-user test, 2026-11-27: a Quote card got a big "sign" title
// over its words). The real overlay (kit/overlay.html through kit/render.mjs) draws stills with a title up for the
// whole clip and a text card on screen in the middle: the still on the card is as empty as one before the title, the ones beside it are not.
// The same b-roll without the card flag keeps its title. Also: Studio marks a made card, the render passes it on.
// Run: node tests/title-off-card.test.mjs   (needs Chrome)
import assert from 'assert';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { inserts } from '../kit/studio/lane.mjs';
const KIT = join(dirname(fileURLToPath(import.meta.url)), '..', 'kit');
const TITLE = { start: 1, end: 4, text: 'Terms', hero: [0], mode: 7 };
let layout = null; // the last render's layout.json
const sizes = (ins, caps = { flips: [TITLE] }) => {
  const d = mkdtempSync(join(tmpdir(), 'offcard-'));
  writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ titleLayer: 'front', ...caps }) + ';\n');
  writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [], inserts: [ins] }));
  execFileSync('node', [join(KIT, 'render.mjs'), '5', '0.5,1.8,2.5,3.5,2.6'], { cwd: d, stdio: 'ignore' });
  const s = ['0.50', '1.80', '2.50', '3.50', '2.60'].map(t => readFileSync(join(d, 'stills', `t${t}.png`)));
  layout = JSON.parse(readFileSync(join(d, 'layout.json'), 'utf8'));
  rmSync(d, { recursive: true, force: true });
  return s;
};
for (const [name, ins] of [['a made card, full screen', { place: 'full', card: true }], ['a repo card in its split', { place: 'top', repo: true, image: true }], ['a made card in a picture-in-picture box', { place: 'pip', card: true }]]) {
  const [empty, before, on, after] = sizes({ file: 'x.mp4', at: 2, dur: 1, ...ins });
  assert.ok(on.equals(empty), `${name}: nothing is drawn over the card`);
  assert.ok(!before.equals(empty) && !after.equals(empty), `${name}: the title is up before and after the card`);
  console.log(`ok ${name}: the title waits while the card is up`);
}
{ const [empty, , on] = sizes({ file: 'x.mp4', at: 2, dur: 1, place: 'full' });
  assert.ok(!on.equals(empty), 'plain b-roll (no text of its own) keeps its title');
  console.log('ok plain b-roll keeps its title'); }
{ // one-word captions: a word said while the title is hidden by the card is shown; with no card the title holds it back
  const caps = { captionStyle: 'one-word', flips: [TITLE, { start: 0, end: 5, text: 'so money grows', mode: 0, words: [[0.2, 0.5, 'so'], [2.5, 2.9, 'money'], [4.3, 4.6, 'grows']] }] };
  const [empty, , , , said] = sizes({ file: 'x.mp4', at: 2, dur: 1, place: 'full', card: true }, caps);
  assert.ok(!said.equals(empty), 'the word said at 2.6 s is on screen over the card');
  const [none, , , titled, under] = sizes({ file: 'x.mp4', at: 2, dur: 1, place: 'full' }, caps);
  assert.ok(under.equals(titled) && !under.equals(none), 'with no card the title is up alone');
  console.log('ok one-word captions keep their words while a card hides the title'); }
{ // a caption does not move or hide for a title that a card hides for the caption's whole time
  const caps = { flips: [TITLE, { start: 2.1, end: 2.9, text: 'money grows', mode: 0, y: 345 }] }, cap = () => layout.elements.find(e => e.kind === 'caption');
  sizes({ file: 'x.mp4', at: 2, dur: 1, place: 'full' }, caps);
  assert.notStrictEqual(cap().action, 'none', 'with no card the caption gives way to the title: ' + cap().action);
  sizes({ file: 'x.mp4', at: 2, dur: 1, place: 'full', card: true }, caps);
  assert.strictEqual(cap().action, 'none', 'under a card it stays where it is');
  console.log('ok a caption does not dodge a title the card hides'); }
{ const beats = [{ n: 1, start: 2, seconds: 3 }], clip = src => ({ id: 'c1', kind: 'video', seconds: 5, source: src });
  const made = inserts({ 1: { clip: 'c1' } }, beats, () => clip('agent'), () => '/x.mp4'), stock = inserts({ 1: { clip: 'c1' } }, beats, () => clip('pexels'), () => '/x.mp4');
  assert.strictEqual(made[0].card, true, 'a card made in Studio is marked as a text card');
  assert.strictEqual(stock[0].card, undefined, 'stock b-roll is not');
  console.log('ok Studio marks made cards'); }
console.log('TITLE OFF CARD PASS');
