import {authorFixtureBoard} from '../tests/fixtures/approve-board.mjs';
import {asCurrentDraft} from '../tests/fixtures/current-draft.mjs';
// Card playback data and protected hand tweaks through a real throwaway Studio and its real MCP tools:
//  - only the page (page header) can lock, unlock or tweak; the agent's route and tools cannot
//  - get_storyboard carries locked / changed state, the draft's age, and the card's titles with their end times
//  - the agent's set_card_edits, set_spoken_effects, fill_slot and motion tools are refused on a locked card or track, with the reason
//  - a note sent from a playing card carries the card and the exact moment
// Run: node --test test/card-pins-server.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
test('server + MCP: page-only locks, refusals with a reason, state in get_storyboard, note with the exact moment', async () => {
  const STATE = mkdtempSync(join(tmpdir(), 'pins-srv-')), JOB = 'pins-test-' + process.pid, JD = join(ROOT, 'jobs', JOB), BUILD = join(JD, 'build');
  mkdirSync(BUILD, { recursive: true });
  writeFileSync(join(BUILD, 'words.json'), JSON.stringify({'x.mp4': [[0,0.4,'hello'],[0.4,1,'there']]}));
  writeFileSync(join(BUILD, 'cut.json'), JSON.stringify({ segs: [{ file: 'x.mp4', in: 0, out: 6 }], titles: 'ovlt/%04d.png' }));
  writeFileSync(join(BUILD, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', flips: [{ start: 0.2, end: 1.5, text: 'hello there', mode: 0 }, { start: 2, end: 3, text: 'HEY', mode: 7 }] }) + ';\n');
  writeFileSync(join(JD, 'choices.json'), JSON.stringify({ titles: [{ text: 'HEY', start: 2, end: 3 }] }));
  // a draft picture older than the edits: the storyboard must say so (cut.json and captions.js are both newer; which name
  // is shown depends on which file is a millisecond newer, so the test accepts either)
  const recent = new Date(); for (const f of [join(BUILD, 'cut.json'), join(BUILD, 'captions.js'), join(JD, 'choices.json')]) utimesSync(f, recent, recent);
  writeFileSync(join(JD, 'reel-v1.mp4'), 'x'); const old = new Date(Date.now() - 600000); utimesSync(join(JD, 'reel-v1.mp4'), old, old);
  const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_CHAT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_TX_SIGNOFF: '1', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_TX: 'tests/fixtures/fake-tx.mjs', CHROME_PATH: join(STATE, 'no-chrome') };
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
  let client;
  try {
    const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('studio exited ' + c + '\n' + out))); setTimeout(() => bad(new Error('no start\n' + out)), 20000); });
    const req = async (p, body, hdr = {}) => { const r = await fetch(url + p, { method: body !== undefined ? 'POST' : 'GET', headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...hdr }, body: body !== undefined ? JSON.stringify(body) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; };
    const PAGE = { 'x-studio-page': '1' };
    await req('/api/state', { job: JOB });
    await authorFixtureBoard(url, env);
    // This saved draft was generated from its authored word edits.
    const drawn = new Date();
    for (const file of ['cut.json','captions.js']) utimesSync(join(BUILD,file),drawn,drawn);
    await asCurrentDraft(async p => (await req(p)).j, ROOT, STATE, JOB);
    // This saved-board API fixture includes a composed still, as a draft opened from disk would.
    const {sigOf}=await import('../kit/studio/board-preview.mjs');
    const cache=join(BUILD,'storyboard');
    mkdirSync(cache,{recursive:true});
    writeFileSync(join(cache,'previews.json'),JSON.stringify({sig:sigOf(BUILD),shots:[
      {n:1,t:2,file:join(ROOT,'showcase','source','presenter.jpg')}
    ]}));
    const b0 = (await req('/api/storyboard')).j;
    assert.equal(b0.ready, true);
    assert.equal(b0.preview.current, false); assert.match(b0.preview.olderThan, /^(the cut|the captions)$/); assert.ok(b0.preview.file.endsWith('reel-v1.mp4'));
    assert.deepEqual(b0.cards[0].titles.map(t => [t.text, t.at, t.end]), [['HEY', 2, 3]]);
    assert.deepEqual(b0.cards[0].captions.map(c => c.text), ['hello there']);
    assert.deepEqual(b0.cards[0].pin, { locked: false, changed: 0, overrides: { titles: [], captions: [], broll: [] } });

    // the agent's side has no way in: no page header, no lock
    assert.equal((await req('/api/storyboard/pin', { action: 'lock', n: 1 })).status, 403);
    // the person locks card 1 and tweaks the title
    assert.equal((await req('/api/storyboard/pin', { action: 'lock', n: 1 }, PAGE)).status, 200);
    const t = await req('/api/storyboard/pin', { action: 'set', kind: 'title', start: 2, end: 3, text: 'HEY YOU' }, PAGE);
    assert.equal(t.status, 200, JSON.stringify(t.j)); assert.match(t.j.note, /every new draft puts it back/);
    assert.equal((await req('/api/storyboard/pin', { action: 'set', kind: 'title', start: 3, end: 2, text: 'x' }, PAGE)).status, 400);
    assert.equal((await req('/api/storyboard/pin', { action: 'lock', n: 99 }, PAGE)).status, 404);
    assert.equal((await req('/api/storyboard/pin', { action: 'set', kind: 'broll', at: 2, clip: 'nope' }, PAGE)).status, 404);
    assert.equal((await req('/api/storyboard/pin', { action: 'lock', kind: 'motion' }, PAGE)).status, 409, 'no motion track in this video');
    const b1 = (await req('/api/storyboard')).j;
    assert.equal(b1.cards[0].pin.locked, true); assert.equal(b1.cards[0].pin.changed, 1); assert.equal(b1.cards[0].pin.overrides.titles[0].text, 'HEY YOU');
    assert.equal(b1.pins.changes, 1); assert.deepEqual(b1.pins.locks.cards, [{ start: 0, end: 6 }]); assert.deepEqual(b1.pins.lost, []);
    // a hand change that could not follow a re-cut is listed on the board until the person dismisses it (the page only)
    { const f = join(JD, 'card-pins.json'), d = JSON.parse(readFileSync(f, 'utf8')); writeFileSync(f, JSON.stringify({ ...d, lost: [{ kind: 'title', what: 'Twice', why: 'its words are said 2 times in the new cut' }] }));
      assert.deepEqual((await req('/api/storyboard')).j.pins.lost, [{ kind: 'title', what: 'Twice', why: 'its words are said 2 times in the new cut' }]);
      assert.equal((await req('/api/storyboard/pin', { action: 'dismiss-lost' })).status, 403);
      const dl = await req('/api/storyboard/pin', { action: 'dismiss-lost' }, PAGE); assert.equal(dl.status, 200); assert.deepEqual(dl.j.pins.lost, []); }
    assert.equal(b1.preview.current, false); assert.equal(b1.preview.olderThan, 'your hand changes', 'the draft is older than the person\'s own tweak');

    // the agent's tools
    client = new Client({ name: 'pins-test', version: '1.0.0' });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(ROOT, 'kit', 'mcp.mjs')], cwd: ROOT, env: { ...process.env, STUDIO_DIR: STATE, STUDIO_PORT: url.split(':').pop() } }));
    const call = (name, args) => client.callTool({ name, arguments: args });
    const text = r => (r.content || []).map(c => c.text).join(' ');
    let r = await call('set_card_edits', { edits: { titles: { add: [{ start: 1, end: 2, text: 'Nope' }] } } });
    assert.ok(r.isError); assert.match(text(r), /Locked by the user.*0:00\.0 to 0:06\.0.*only they can lock or unlock/s);
    r = await call('set_spoken_effects', { effects: [{ id: 'halo-ring', start: 1, end: 2 }] });
    assert.ok(r.isError); assert.match(text(r), /Locked by the user/);
    r = await call('fill_slot', { beat: 1, clip: 'x' });
    assert.ok(r.isError); assert.match(text(r), /Locked by the user|no beat|make a draft/);
    const sb = await call('get_storyboard', {});
    assert.equal(sb.structuredContent.cards[0].pin.locked, true, 'the agent can read the lock state');
    assert.equal(sb.structuredContent.pins.changes, 1);
    // no tool lets the agent lock or unlock
    const names = (await client.listTools()).tools.map(x => x.name);
    assert.ok(!names.some(n => /lock_card|unlock|pin/i.test(n)), 'no lock tool: ' + names.filter(n => /lock|pin/i.test(n)));

    // a motion track the video uses: it shows on the board, the person tweaks a scene and locks it, the agent's motion tools refuse
    r = await call('motion_new_track', { name: 'pt-track', duration: 5 }); assert.ok(!r.isError, text(r));
    r = await call('motion_new_track', { name: 'other-track', duration: 5 }); assert.ok(!r.isError, text(r));
    writeFileSync(join(JD, 'motion.json'), JSON.stringify({ track: 'pt-track' }));
    const bm = (await req('/api/storyboard')).j; assert.equal(bm.motion.track, 'pt-track'); assert.equal(bm.motion.locked, false);
    assert.equal((await req('/api/storyboard/pin', { action: 'lock', kind: 'motion' }, PAGE)).status, 200);
    assert.equal((await req('/api/storyboard')).j.motion.locked, true);
    for (const [name, args, re] of [['build_scene', { track: 'pt-track', scene: { id: 's1', start: 0, end: 1, template: 'stamp', params: { word: 'X' } } }, /motion track "pt-track" is locked/], ['remove_scene', { track: 'pt-track', id: 's1' }, /is locked/], ['use_motion_in_video', { track: 'pt-track', off: true }, /take it out of the video/], ['use_motion_in_video', { track: 'other-track' }, /swap it for another track/]]) {
      r = await call(name, args); assert.ok(r.isError, name); assert.match(text(r), re, name); assert.match(text(r), /only they can lock or unlock/);
    }
    assert.equal((await req('/api/storyboard/pin', { action: 'unlock', kind: 'motion' }, PAGE)).status, 200);
    r = await call('use_motion_in_video', { track: 'pt-track', off: true }); assert.ok(!r.isError, text(r));

    // unlocked: the same call goes through
    assert.equal((await req('/api/storyboard/pin', { action: 'unlock', n: 1 }, PAGE)).status, 200);
    r = await call('set_card_edits', { edits: { titles: { add: [{ start: 1, end: 2, text: 'Fine now' }] } } });
    assert.ok(!r.isError, text(r));

    // a note from a playing card: the card, its times, the line and the moment being watched
    const nt = await req('/api/storyboard/note', { n: 1, text: 'slower here', at: 2.5 }); assert.equal(nt.status, 200, JSON.stringify(nt.j));
    const st = (await req('/api/state')).j, chat = (st.state || st).chat || [];
    assert.ok(chat.some(m => m.role === 'user' && /^\[Card 1, 0:00\.0 to 0:06\.0, ".*"\] \(watching at 0:02\.5 of the draft\) slower here$/.test(m.text)), JSON.stringify(chat.map(m => m.text)));
    await req('/api/storyboard/note', { n: 1, text: 'no moment' });
    assert.ok(((await req('/api/state')).j.state || (await req('/api/state')).j).chat.some(m => /^\[Card 1, [^\]]*\] no moment$/.test(m.text)), 'without a playhead the note is the old format');
  } finally { try { if (client) await client.close(); } catch {} try { srv.kill('SIGKILL'); } catch {} rmSync(STATE, { recursive: true, force: true }); rmSync(JD, { recursive: true, force: true }); }
});

test('the page: hover and click play a card inside the draft, a stale draft is said once in the banner with what changed, the redraw guard stays', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['kit/studio/web/static/chat.html', 'kit/studio/public/chat.html']) {
    const h = readFileSync(join(ROOT, f), 'utf8');
    assert.match(h, /class="thumbbox"[^>]*data-start="\$\{c\.start\}" data-end="\$\{c\.end\}"/);
    assert.match(h, /from an older draft\$\{b\.preview\.olderThan\?' \('\+esc\(b\.preview\.olderThan\)\+' changed since\)'/); assert.match(h, /v\.currentTime>=z-0\.03/); assert.match(h, /x-studio-page/);
    assert.match(h, /const lost=\(b\.pins&&b\.pins\.lost\)\|\|\[\];if\(lost\.length\)h\+=`<div class="bar lostbar" role="status">.*could not follow the new cut\./, f + ': lost hand changes listed on the board');
    assert.match(h, /e\.target\.dataset\.lostok\)\)return;e\.target\.disabled=true;try\{await pinPost\(\{action:'dismiss-lost'\}\)/, f + ': Dismiss clears them');
    // the PR #148 redraw guard: no redraw while a clip plays or a note has text; editing by hand holds it too
    assert.match(h, /input\[data-note\],textarea/); assert.match(h, /!m\.paused&&!m\.ended/); assert.match(h, /details\.cardedit\[open\]/);
    assert.match(h, /\.\.\.\(pa&&Date\.now\(\)-pa\.ts<120000\?\{at:pa\.t\}:\{\}\)/);
  }
});
