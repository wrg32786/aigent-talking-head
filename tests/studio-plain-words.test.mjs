// Plain words in Studio (real-user test, 2026-11-27, findings 12 and 14):
// - tiles: an option only an agent can set (a raw id, no preview: accent-script, place-left, title-places) is not a tile
// - b-roll: a card made in Studio says "Made in Studio", never the raw source id "agent"
// - Render: every output says its version and when it was made; Past videos: each video names its newest render
// - Buffer: drafts by default, said plainly; schedule and post now are choices you make on purpose
// No Chrome, no keys, no network. Run: node tests/studio-plain-words.test.mjs
import assert from 'assert';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), TMP = mkdtempSync(join(tmpdir(), 'plain-words-')), JOB = 'plain-words-' + process.pid;
process.env.STUDIO_DIR = TMP;
process.env.BUFFER_API_KEY = '';
const C = await import('../kit/studio/core.mjs'), SZ = await import('../kit/studio/sizes.mjs'), P = await import('../kit/studio/post.mjs'), KEYS = await import('../kit/studio/keys.mjs');
const src = f => readFileSync(join(ROOT, 'kit', 'studio', 'web', 'src', f), 'utf8');
const jobDir = join(ROOT, 'jobs', JOB);
try {
  // tiles
  const cat = C.catalog(), info = Object.values(cat.items).filter(it => it.mode === 'info').map(it => it.ref);
  assert.ok(['editing:accent-script', 'editing:place-left', 'editing:place-face', 'editing:title-places'].every(r => info.includes(r)), 'the raw-id entries are the agent-only ones');
  const { tileOf } = await import('../kit/studio/conflicts.mjs'), tiles = cat.layers.flatMap(l => l.groups.flatMap(g => g.items)).map(r => cat.items[r]).filter(tileOf);
  assert.ok(!tiles.some(it => ['accent-script', 'place-left', 'place-face', 'title-places'].includes(it.id)), 'the raw-id entries are not tiles');
  const sounds = Object.values(cat.items).filter(it => it.kind === 'sfx');
  assert.ok(sounds.length > 30 && sounds.every(it => tiles.includes(it)), 'every sound is still a tile');
  assert.ok(tiles.some(it => it.kind === 'sfx' && it.id.includes('whoosh')), 'and a search for "whoosh" still finds one');
  assert.ok(tiles.some(it => it.ref === 'beatSync:beatWindow'), 'the beat window stays too');
  assert.ok(/pickable = r => tileOf\(CAT\.items\[r\]\)/.test(src('AllOptions.jsx')) && /items: g\.items\.filter\(pickable\)/.test(src('AllOptions.jsx')), 'the tile grid uses that rule');
  console.log('ok tiles: agent-only entries (raw ids, "Place face") are not shown as tiles');
  // b-roll source
  const br = src('BRoll.jsx');
  assert.ok(/agent: 'Made in Studio'/.test(br) && !/\{c\.source\}|clip\.source\}/.test(br), 'a clip shows where it came from in words, not the source id');
  console.log('ok b-roll: a made card says "Made in Studio"');
  // render versions and past videos
  mkdirSync(jobDir, { recursive: true });
  for (const f of ['reel-v1.mp4', 'reel-v2.mp4']) writeFileSync(join(jobDir, f), 'x');
  const outs = C.outputsOf({ job: JOB }), v = SZ.viewOf({ job: JOB }, outs, ROOT);
  assert.deepStrictEqual(outs.map(o => v.files[o].v), [2, 1], 'each output says its version');
  assert.ok(outs.every(o => !isNaN(Date.parse(v.files[o].at))), 'and when it was made');
  assert.ok(/Version \$\{f\.v\}/.test(src('Render.jsx')), 'Render shows it');
  const mine = C.listVideos().find(x => x.job === JOB);
  assert.strictEqual(mine.newest, `jobs/${JOB}/reel-v2.mp4`, 'a past video names its newest render'); assert.ok(mine.at, 'and its date');
  assert.ok(/x\.newest \? <video className="nv-thumb"/.test(src('NewVideo.jsx')), 'Past videos shows a frame of it');
  console.log('ok Render labels each version with its time; Past videos has the newest render and the date');
  // Buffer
  assert.strictEqual(P.MODES[0], 'draft');
  const ig = { id: 'c1', service: 'instagram', type: 'business' }, inp = P.postInput(ig, { url: 'https://cdn.example.com/f.mp4', text: 'hi' });
  assert.strictEqual(inp.saveToDraft, true, 'a post with no mode is a draft'); assert.ok(!inp.dueAt && inp.mode !== 'shareNow' && inp.mode !== 'customScheduled', 'never scheduled or published by default');
  await assert.rejects(P.send({ reel: 'x.mp4', channels: ['c1'], mode: 'now' }), /on purpose|confirmNow/, 'post now needs a clear yes');
  assert.ok(/useState\('draft'\)/.test(src('Post.jsx')), 'the Post page starts on Drafts');
  const say = KEYS.PROVIDERS.find(x => x.id === 'buffer').for;
  assert.ok(/Send reels to Buffer as drafts\. Nothing is published until you say so/.test(say) && !/scheduled posts/.test(say), 'the key row says drafts plainly');
  console.log('ok Buffer: drafts by default, nothing published without a clear yes\nPLAIN WORDS PASS');
} finally { rmSync(TMP, { recursive: true, force: true }); rmSync(jobDir, { recursive: true, force: true }); }
