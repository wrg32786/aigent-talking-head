// The new Studio page's drawers (kit/studio/web/src/studio/drawers.js, Drawer.jsx, shell.css), with no Chrome: Effects and
// Music list the kit's catalog as the chat page's drawLib and drawMusic did, with this video's music and its player; the
// Teardowns bank reads its pictures by file name on any system; Connectors is the step-by-step page's own list in the
// drawer, not a jump to another page; and the drawer's motion stays inside the plan's bounds.
// Run: node --test test/studio-drawers.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { effectsOf, bedsOf, musicNow, bankImg, bankRows, bankOne, hasLine, noFiles, wordsAsk } from '../kit/studio/web/src/studio/drawers.js';
import { DRAWERS } from '../kit/studio/web/src/studio/shell.js';

const SRC = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit', 'studio', 'web', 'src', 'studio'), read = f => readFileSync(join(SRC, f), 'utf8');
const CAT = {
  items: {
    'effect:backdrop-word': { kind: 'effect', id: 'backdrop-word', label: 'A giant word rises in behind you.', preview: { src: 'docs/menu/effects/backdrop-word.webp', still: 'showcase/media/effect/backdrop-word.jpg' } },
    'effect:tape-label': { kind: 'effect', id: 'tape-label', label: 'A strip of yellow tape with your line. look=sparkle adds glitter.', preview: { still: 'showcase/media/effect/tape label.jpg' } },
    'transition:whip': { kind: 'transition', id: 'whip', label: 'A whip pan.' },
  },
  beds: [{ id: 'awaken-freedom', title: 'Awaken Freedom', seconds: 51.2, energy: 'high', file: 'kit/music/awaken-freedom.mp3' }, { id: 'vinyl', title: 'Vinyl Sunrise', seconds: 120, energy: 'mid', file: 'kit/music/vinyl.mp3' }],
};

test('Effects: only the effects, every word of the search in the name or the line, a use that only fills the chat box', () => {
  assert.deepStrictEqual(effectsOf(CAT).map(x => x.id), ['backdrop-word', 'tape-label']);
  assert.deepStrictEqual(effectsOf(CAT, 'yellow TAPE').map(x => x.id), ['tape-label']);
  assert.deepStrictEqual(effectsOf(CAT, 'tape rises').map(x => x.id), [], 'every word, not any word');
  assert.deepStrictEqual(effectsOf(null), []);
  const [a, b] = effectsOf(CAT);
  assert.strictEqual(a.ask, 'Use the backdrop-word effect');
  assert.strictEqual(a.name, 'backdrop word', 'as the storyboard writes it; the chat gets the id');
  assert.strictEqual(a.src, '/files/docs/menu/effects/backdrop-word.webp');
  assert.strictEqual(a.still, '/files/showcase/media/effect/backdrop-word.jpg');
  assert.strictEqual(b.src, '/files/showcase/media/effect/tape%20label.jpg', 'no moving preview: its still, encoded');
  assert.strictEqual(b.label, 'A strip of yellow tape with your line.', 'no setting only the agent sets');
});

test('Music: the kit\u2019s beds with the one this video plays marked, and this video\u2019s own music with a file to play', () => {
  const beds = bedsOf(CAT, { bed: 'vinyl', title: 'Vinyl Sunrise', file: 'kit/music/vinyl.mp3' }), at = m => ({ ready: true, music: m });
  assert.deepStrictEqual(beds.map(b => [b.title, b.line, b.on]), [['Awaken Freedom', 'high energy, 51 s', false], ['Vinyl Sunrise', 'mid energy, 120 s', true]]);
  assert.strictEqual(beds[0].ask, 'Use the Awaken Freedom music');
  assert.strictEqual(beds[0].file, '/files/kit/music/awaken-freedom.mp3');
  assert.strictEqual(bedsOf(CAT, null).some(b => b.on), false);
  assert.deepStrictEqual(musicNow(at({ bed: 'vinyl', title: 'Vinyl Sunrise', file: 'kit/music/vinyl.mp3', beatSync: true })), { title: 'Vinyl Sunrise', line: 'Cuts on the beat', file: '/files/kit/music/vinyl.mp3' });
  assert.deepStrictEqual(musicNow(at({ bed: 'none' })), { title: 'No music', line: '', file: '' });
  assert.strictEqual(musicNow(at({})).title, 'Studio picks when it drafts');
  assert.strictEqual(musicNow(null).title, 'Loading this video\u2019s music', 'no board yet: not "no music"');
  assert.strictEqual(musicNow({ ready: false, failed: 'Studio said 500' }).title, 'Could not read this video\u2019s music');
  // the drawer plays it, with one Play button on the drawer's one player: the player the storyboard's music line left out
  assert.match(read('Drawer.jsx'), /\{now\.file \? <Play p=\{p\} id="now" src=\{now\.file\}/);
  assert.match(read('Drawer.jsx'), /audio: <audio ref=\{el\} preload="none"/);
});

test('Teardowns: a picture by its file name whatever the system\u2019s path, the list newest first as sent, and one teardown', () => {
  assert.strictEqual(bankImg('ig-abc', 'C:\\Users\\me\\.studio\\teardowns\\ig-abc\\frames-02.jpg'), '/api/teardowns/bank/ig-abc/file/frames-02.jpg');
  assert.strictEqual(bankImg('ig-abc', '/home/me/.studio/teardowns/ig-abc/frames-02.jpg'), '/api/teardowns/bank/ig-abc/file/frames-02.jpg');
  const rows = bankRows({ teardowns: [{ slug: 'ig-b', title: 'B', seconds: 90.03, shots: 34, breakdown: true, script: true }, { slug: 'ig-a', seconds: 36.4 }] });
  assert.deepStrictEqual(rows.map(r => [r.slug, r.title, r.line, r.has]), [['ig-b', 'B', '90 s, 34 shots', 'Has a breakdown and a script'], ['ig-a', 'ig-a', '36 s', '']]);
  assert.strictEqual(hasLine(['a breakdown', 'a script', 'cues']), 'Has a breakdown, a script and cues');
  assert.strictEqual(hasLine(['cues']), 'Has cues');
  assert.strictEqual(rows[0].img, '/api/teardowns/bank/ig-b/file/frames-01.jpg');
  assert.deepStrictEqual(bankRows(null), []);
  const one = bankOne({ slug: 'ig-b', title: 'B', frames: ['D:\\s\\teardowns\\ig-b\\frames-01.jpg'], breakdown: '# B', script: null });
  assert.deepStrictEqual([one.frames, one.breakdown, one.script], [['/api/teardowns/bank/ig-b/file/frames-01.jpg'], '# B', '']);
  assert.strictEqual(bankOne(null), null);
});

test('a teardown never names a file of this computer, and the words it does not have yet are asked for in the chat', () => {
  assert.strictEqual(noFiles('Fast cuts. The method is in notes/research/method.md. Big type.'), 'Fast cuts. Big type.');
  assert.strictEqual(noFiles('See C:\\Users\\me\\notes\\method.md\nHe holds each shot 2 s.'), '\nHe holds each shot 2 s.');
  assert.strictEqual(noFiles('In /home/me/notes/method.md. He talks fast.'), 'He talks fast.');
  for (const t of ['The reel: https://www.instagram.com/reel/abc/ has 34 shots.', 'Read https://github.com/me/tool/readme.md first.', 'Built with Next.js and 24/7 captions.', '']) assert.strictEqual(noFiles(t), t);
  assert.strictEqual(bankOne({ slug: 'a', breakdown: 'One. In notes/a.md. Two.' }).breakdown, 'One. Two.');
  for (const p of ['frames/f-03.jpg', 'teardown/ig-a/frames/', 'C:\\Users\\Jo Smith\\My Videos\\notes one.md', 'C:\\Users\\Jo\\kit', '/home/me/a.mp3', '`jobs/x/Reel.md`']) assert.strictEqual(noFiles(`The hook is in ${p}. Big type.`), 'Big type.', p);
  // the words to copy keep every line: only the path goes
  const own = bankOne({ slug: 'a', script: 'Here are three signs.', cues: '0:03 zoom on the face (frames/f-03.jpg)\n0:05 cut, see C:\\s\\a\\cut.mp4' });
  assert.deepStrictEqual([own.script, own.cues], ['Here are three signs.', '0:03 zoom on the face\n0:05 cut, see']);
  assert.strictEqual(bankOne({ slug: 'a', cues: '0:03 zoom C:\\My Videos\\cut one.mp4 and hold, w/ music 24/7' }).cues, '0:03 zoom and hold, w/ music 24/7');
  for (const cues of ['From https://a.co/x/f.jpg at 24/7', 'See https://www.instagram.com/reel/abc/ and instagram.com/reel/abc/ on 12/22/2026, w/ music, him/her.']) assert.strictEqual(bankOne({ slug: 'a', cues }).cues, cues);
  const t = { slug: 'ig-b', title: 'Three signs', script: '', cues: '' };
  assert.strictEqual(wordsAsk(t), 'Write the script and cues for the teardown \u201cThree signs\u201d (ig-b) and save them with it.');
  assert.strictEqual(wordsAsk({ ...t, script: 'x' }), 'Write the cues for the teardown \u201cThree signs\u201d (ig-b) and save them with it.');
  assert.strictEqual(wordsAsk({ ...t, title: 'ig-b', cues: 'x' }), 'Write the script for the teardown \u201cig-b\u201d and save them with it.');
  assert.match(read('BankDrawer.jsx'), /onClick=\{\(\) => ask\(wordsAsk\(one\)\)\}/);
});

test('a link in a drawer or in the video\u2019s files is underlined, not told from its line by colour alone', () => {
  const css = read('drawers.css');
  assert.match(css, /\.drawer a \{ color: var\(--foreground\); text-decoration-line: underline;/);
  assert.match(css, /\.files a \{[^}]*text-decoration-line: underline;/);
});

test('Connectors is the step-by-step page\u2019s own list in the drawer, with its Connect agent steps and its Vault', () => {
  assert.deepStrictEqual(DRAWERS.map(d => d.id), ['connectors', 'music', 'effects', 'teardowns']);
  assert.ok(DRAWERS.every(d => !d.link && !d.href), 'no drawer jumps to another page');
  const src = read('Drawer.jsx');
  for (const part of ['<KeysBody ', '<ConnectBody ', '<Vault ']) assert.ok(src.includes(part), part);
});

test('Connectors: a key\u2019s box is there whether one is saved or not, and Higgsfield in the agent shows what the agent said', async () => {
  const keys = readFileSync(join(SRC, '..', 'Keys.jsx'), 'utf8');
  assert.match(keys, /\{!env && <div className="kr-in">/, 'only a key from the environment has no box');
  assert.match(keys, /placeholder=\{k\.whole \? 'key-id:key-secret' : k\.set \? 'Paste a new key' : 'Paste your key'\}/, 'short enough for the box, and the one with a form shows it'); assert.doesNotMatch(keys, /Replace key/);
  assert.match(keys, /placeholder=\{k\.pair\[0\]\}/); assert.match(keys, /placeholder=\{k\.pair\[1\]\}/, 'two boxes keep their own names, saved or not');
  assert.match(read('../../../server.mjs'), /k = `\$\{a\.name\}\|\$\{a\.connected\}\|\$\{a\.listening\}\|\$\{a\.connectors\.higgsfield\}`/, 'the open list changes when the agent answers');
  assert.match(keys, /label=\{hf \? 'Connected' : hf === false \? 'Not connected' : 'Not checked'\}/); assert.match(keys, /label="Ask your agent to check" onClick=\{\(\) => ask\(HF_ASK\)\}/);
  // the agent's own word, through its tool, until another agent takes over
  const dir = mkdtempSync(join(tmpdir(), 'conn-')), was = process.env.STUDIO_DIR; process.env.STUDIO_DIR = dir;
  try {
    const CH = await import('../kit/studio/channel.mjs'), { tools } = await import('../kit/studio/memory-tools.mjs');
    let name = 'claude-code'; const tool = tools({ seen: (x = {}) => CH.touch({ name, ...x }), agentName: () => name || 'agent' }).find(x => x.name === 'studio_my_connectors');
    CH.touch({ name }); assert.deepStrictEqual(CH.presence().connectors, {}, 'nobody has said: not checked');
    tool.direct({ higgsfield: true }); CH.touch({ name, waiting: true }); assert.deepStrictEqual(CH.presence().connectors, { higgsfield: true });
    name = 'codex'; CH.touch({ name }); assert.deepStrictEqual(CH.presence().connectors, {}, 'another agent has connectors of its own');
    tool.direct({ higgsfield: false }); assert.deepStrictEqual(CH.presence().connectors, { higgsfield: false });
    name = null; tool.direct({ higgsfield: true }); assert.deepStrictEqual(CH.presence().connectors, { higgsfield: true }, 'an agent with no name too');
    assert.throws(() => tool.direct({ higgsfield: 'yes' }), /true or false/);
    // only while that agent is connected, and not after it starts again: a new program under the same name has said nothing
    name = 'claude-code'; CH.touch({ name }); tool.direct({ higgsfield: true });
    const gone = CH.presence(Date.now() + CH.CONNECTED_MS + 1); assert.deepStrictEqual([gone.connected, gone.connectors], [false, {}]);
    const again = await import('../kit/studio/channel.mjs?started-again'); again.touch({ name }); assert.deepStrictEqual(again.presence().connectors, {});
    CH.touch({ name, connectors: { by: name, higgsfield: true } }); CH.arrived(); CH.touch({ name }); assert.deepStrictEqual(CH.presence().connectors, {}, 'nor after a new session with a program that stays up (Studio\u2019s own /mcp)');
    assert.match(read('../../../../mcp.mjs'), /clientName = v\.name; Channel\.arrived\(\);/); assert.match(read('../../../mcp-http.mjs'), /M\.named\(server\);/);
    again.touch({ name, connectors: { by: name, higgsfield: true } }); again.touch({ name }); assert.deepStrictEqual(again.presence().connectors, { higgsfield: true }, 'and what it says then stays');
  } finally { if (was === undefined) delete process.env.STUDIO_DIR; else process.env.STUDIO_DIR = was; rmSync(dir, { recursive: true, force: true }); }
});

test('the drawer moves inside the plan\u2019s bounds: in 150 to 200 ms, out in 100, none from the keys, only a fade with reduced motion', () => {
  const css = read('shell.css'), ms = name => +css.match(new RegExp(`--${name}: (\\d+)ms`))[1];
  assert.ok(ms('dur-enter') >= 150 && ms('dur-enter') <= 200, 'enter ' + ms('dur-enter'));
  assert.strictEqual(ms('dur-exit'), 100);
  assert.match(css, /\.drawer \{[^}]*animation: drawer-in var\(--dur-enter\) var\(--ease-out\)/);
  assert.match(css, /\.drawer\.out \{ animation: drawer-out var\(--dur-exit\)/);
  assert.match(css, /\.drawer\.instant, \.drawer\.instant\.out \{ animation: none; \}/);
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /\.drawer \{ animation-name: fade-in; \} \.drawer\.out \{ animation-name: fade-out; \}/);
  assert.match(css, /@keyframes fade-in \{ from \{ opacity: 0; \} \}/);
  // a drawer the keyboard opens: TopBar passes Enter and Space (detail 0), the commands pass instant
  assert.match(read('TopBar.jsx'), /onDrawer\(d\.id, e\.detail === 0, e\.currentTarget\)/);
  assert.match(read('App.jsx'), /setDrawer\(\{ id, instant: instant \|\| !!drawer \}\);/, 'from one drawer to another nothing slides');
  assert.match(read('App.jsx'), /openDrawer\(id\.slice\(7\), true,/);
});

test('the drawer\u2019s own classes stay in the drawer: the storyboard has tags, effects, words and frames of its own', () => {
  const css = read('drawers.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const c of ['tag', 'fx', 'words', 'frames']) assert.doesNotMatch(css, new RegExp('(?:^|[\\n,}])\\s*\\.' + c + '\\b'), '.' + c);
  assert.match(read('shell.css'), /main\.row:has\(\.aim\) > \.drawer \{ opacity: 0; pointer-events: none; \}/, 'pointing at the picture under the drawer shows the crosshair');
});

test('Escape closes the drawer at every width, its sheet too; only a dialog over it (the Vault, the folder list) keeps its own Escape', () => {
  const app = read('App.jsx');
  // asked of the page, not of the key's target: opening an item in the Vault leaves the focus nowhere
  assert.match(app, /if \(document\.querySelector\('\.vault-wrap, dialog\[open\]'\)\) return;/);
  assert.match(read('Drawer.jsx'), /role="dialog" aria-modal=\{sheet\}/, 'under 901 px the sheet is modal, and Escape still closes it');
});

test('a drawer says what happened inside itself, and one that cannot load says so with Try again', () => {
  const app = read('App.jsx'), dr = read('Drawer.jsx'), bank = read('BankDrawer.jsx'), old = f => readFileSync(join(SRC, '..', f), 'utf8'), keys = old('Keys.jsx'), con = old('Connect.jsx');
  assert.match(app, /onToast\(t => \{ if \(t\.msg && !document\.getElementById\('drawer'\)\) S\.note\(t\.msg\); \}\)/, 'the chat gets them only with no drawer open, never an empty one');
  assert.match(dr, /useEffect\(\(\) => onToast\(setSaid\), \[\]\);/);
  assert.match(dr, /<p className=\{'drawer-said'[^\n]*\} role="status">/);
  for (const [src, what] of [[dr, 'the effects'], [dr, "the kit's music"], [bank, 'the teardowns'], [keys, 'your connectors'], [con, 'the steps']]) assert.ok(src.includes(`<Failed what="${what}"`), what);
  for (const src of [keys, con]) assert.match(src, /\.catch\(e => setErr\(e\.message\)\)/);
  assert.match(keys, /label="Save" isDisabled=\{!f\}/, 'nothing to save until the list has loaded');
});

test('under 901 px what acts behind the sheet closes it first, then acts', () => {
  const app = read('App.jsx');
  assert.match(app, /const behind = then => \{ if \(!drawer \|\| drawer\.closing \|\| !matchMedia\('\(max-width: 900px\)'\)\.matches\) return false; opener\.current = \{ focus: then \}; close\(true\); return true; \};/);
  assert.match(app, /if \(!id\.startsWith\('drawer:'\) && behind\(\(\) => \{ runNow\.current\(id, e\);/);
  assert.match(app, /if \(!behind\(showSay\)\) focusSay\(\);/, 'the skip link too');
});

test('an effect\u2019s preview moves only while its row is pointed at or focused, and never with reduced motion', () => {
  const src = read('Drawer.jsx');
  assert.match(src, /<img draggable=\{false\} src=\{live === x\.id && !still\(\) \? x\.src : x\.still \|\| x\.src\}/, 'the still by default');
  assert.match(src, /const still = \(\) => matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches;/, 'the setting itself, not a choice kept from the other page');
  assert.match(src, /onPointerEnter=\{e => \{ if \(e\.pointerType === 'mouse'\) setLive\(x\.id\); \}\}/, 'a finger does not start one');
});

test('the Connectors list stays under the Connect agent steps, and a short window gives the sheet the whole screen', () => {
  assert.match(read('Drawer.jsx'), /<div className="conn-list" hidden=\{steps\}>\s*<KeysBody /, 'what was typed in the list is still there on the way back');
  assert.match(read('drawers.css'), /#drawer \.conn-list\[hidden\] \{ display: none; \}/, 'hidden wins over display: contents');
  assert.match(read('shell.css'), /@media \(max-height: 480px\) \{ \.drawer \{ height: 100dvh; \} \}/);
  assert.match(read('shell.css'), /\.drawer \{ position: fixed;[^}]* height: min\(80dvh, 100dvh - var\(--top-h, 0px\) - 44px\);/, 'one height whatever the list holds, so nothing moves under the finger');
  assert.match(read('Drawer.jsx'), /FULL = '\(max-width: 900px\) and \(max-height: 480px\)'/);
  assert.match(read('Drawer.jsx'), /set\('\.topbar', full\)/, 'the top bar it covers there takes no focus');
});

test('Escape gives the focus back only when it is in the drawer or nowhere; a gone opener sends it to the commands button', () => {
  const app = read('App.jsx');
  assert.match(app, /if \(a && a !== document\.body && !a\.closest\('#drawer'\)\) opener\.current = null; close\(true\);/);
  assert.match(app, /\(to\.isConnected === false \? document\.getElementById\('say'\) : to\)\?\.focus/);
  assert.match(app, /onQuick=\{\(\) => run\('quick'\)\} onNew=\{\(\) => run\('new'\)\}/, 'the top bar goes the way of the commands: a sheet closes first');
});

test('the focus is never lost: a teardown opens at its top, the crosshair closes to its button, and the thread takes over from "Show the new message"', () => {
  assert.match(read('BankDrawer.jsx'), /if \(one\) \{ head\.current\?\.closest\('\.drawer-b'\)\?\.scrollTo\(0, 0\); head\.current\?\.focus\(\{ preventScroll: true \}\); \}/, 'its name is in view, however far down the list it was');
  assert.match(read('Watch.jsx'), /if \(!keep\) \(f && f\.isConnected && f !== document\.body \? f : aimBtn\.current\)\?\.focus\(\{ preventScroll: keep === false \}\);/, 'and back into view, unless the person is scrolling');
  assert.match(read('ChatRail.jsx'), /onClick=\{\(\) => toThread\(true\)\}>Show the new message</);
  assert.match(read('ChatRail.jsx'), /const toThread = focus => \{ land\(\); if \(focus\) th\.current\?\.focus\(\{ preventScroll: true \}\); \};/);
});
