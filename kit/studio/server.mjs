import { typeOf, fileHeaders } from './file-headers.mjs';
import { renderEffects } from './render-effects.mjs';
import { renderReply } from './render-reply.mjs';
import { draftStyle, prepareBoard, drawingStatus } from './storyboard-export.mjs';
import { referenceSpots } from './ref-spots.mjs';
import { renderPreflight } from './render-preflight.mjs';
import { gated } from './editor-mode.mjs';
import { clipSteps } from '../book-gates/clip.mjs';
import { reviseDraft, planLaneChange } from '../book-gates/revise.mjs';
import * as BookGates from '../book-gates/studio.mjs';
// Studio: a local web page over the kit. Drop in footage and a reference, click effects from a visual menu, set the
// music and pace, chat the vibe, read what was picked and why, render and download. Everything runs on this computer;
// the page only talks to this server, and this server only runs the kit's own commands (reel, teardown, choices, fx).
//   npm run studio                    -> http://127.0.0.1:4757 opens in your browser (the chat page, with the sign-offs on)
//   npm run studio -- --port 5000 --no-open
// The session lives in jobs/.studio/state.json (STUDIO_DIR to move it). The MCP tools studio_get_state and
// studio_set_selections read and write the same file, and the page updates live when they do.
import http from 'http';
import { spawn } from 'child_process';
import { createHash, randomBytes } from 'crypto';
import { copyFileSync, cpSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, watchFile, writeFileSync } from 'fs';
import { join, dirname, extname, basename, resolve, sep } from 'path';
import { createRequire } from 'module';
import * as C from './core.mjs';
import * as LLM from './llm.mjs';
import * as S from './settings.mjs';
import * as F from './fetch.mjs';
import * as CH from './channel.mjs';
import * as AG from './agui.mjs';
import * as RV from './review.mjs';
import * as REC from './record.mjs';
import * as RECS from './recordings.mjs';
import * as SC from './scripts.mjs';
import * as AGT from './agents.mjs';
import { openBrowser } from './launch.mjs';
import * as CL from './cloud.mjs';
import * as SETUP from '../setup.mjs';
import * as FX from './fixes.mjs';
import { refFailure } from './ref-error.mjs';
import * as CUT from './cut.mjs';
import * as MEDIA from './media.mjs';
import * as KEYS from './keys.mjs';
import { capture as capturePage } from '../capture.mjs';
import { findChrome } from '../chrome.mjs';
import { mount as mountBroll } from './broll-api.mjs';
import * as PIECES from './pieces.mjs';
import * as TOPICS from './topics.mjs';
import * as PACING from './pacing.mjs';
import * as BD from './brain-defaults.mjs';
import { pointLine } from './point.mjs';
import * as WIZ from './wizards.mjs';
import * as STG from './stages.mjs';
import * as SLK from './stylelooks.mjs';
import * as TPL from './templates.mjs';
import { mount as mountFolders } from './folders.mjs';
import { mountScenes } from './scene-routes.mjs';
import { mount as mountPost } from './post-api.mjs';
import { mount as mountHighlights } from './highlights-api.mjs';
import { mount as mountPublish } from './publish-api.mjs';
import * as SIZES from './sizes.mjs';
import { mount as mountRefTitles } from './ref-titles.mjs';
import * as RFX from './ref-effects.mjs';
import * as FMT from './font-match.mjs';
import { mount as mountPlan, planOf } from './wizard/api.mjs';
import * as VP from './wizard/plan.mjs';
import * as PREVIEWS from './previews.mjs';
import * as LIVE from './preview.mjs';
import { storyboard as storyboardOf, linesOf as spokenLines } from './storyboard.mjs';
import * as SBR from './sb-ready.mjs';
import * as BP from './board-preview.mjs';
import { keepAhead, keepLane } from './as-rendered.mjs';
import * as JUDGE from './judge.mjs';
import * as QR from './quick-render.mjs';
import * as EST from './estimate.mjs';
import * as RSTYLE from './reel-style.mjs';
import * as MEM from './memory.mjs';
import * as VER from './versions.mjs';
import * as PT from './point-at.mjs';
import * as BRLIB from './broll.mjs';
import * as RN from './render-notes.mjs';
import * as TXR from './tx-review.mjs';
import * as TXQ from './tx-queue.mjs';
import * as NAMES from './names.mjs';
import * as MOTION from './ref-motion.mjs';
import * as CN from './chat-notes.mjs';
import * as PF from './preview-fails.mjs';
import * as DL from './draft-loop.mjs';
import * as DA from './dead-air.mjs';
import * as TB from './td-bank.mjs';
import * as NOTES from './notes.mjs';
import * as KEPT from './kept-lines.mjs';
import * as BEATS from './beat-plan.mjs';
import { remoteReader } from '../cloud/teardown.mjs';
import { bankReads } from '../cloud/bank-reads.mjs';
import { warmReference } from '../cloud/stages.mjs';
import * as REFMEM from './ref-memory.mjs';
import { mount as mountMemory } from './memory-api.mjs';
import * as MCPH from './mcp-http.mjs';
import * as GA from './grade-ask.mjs';

const require = createRequire(import.meta.url);
const PINS = require('../card-pins.cjs'), CE = require('../card-edits.cjs'), RP = require('../render-priority.cjs');
const SNAP = require('../snapshots.cjs');
const K = require('../packs.cjs');
const MC = require('../memcheck.cjs');
const { ROOT, KIT, STUDIO } = C;
const argv = process.argv.slice(2);
const flag = k => argv.includes('--' + k);
const opt = k => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined; };
const VALUED = new Set(['port']);
// --signoff (npm run studio, npm run studio:agent and studio_start pass it): Studio is the chat page, so the transcript sign-off and the
// storyboard stop (STUDIO_TX_SIGNOFF=1) are on. STUDIO_TX_SIGNOFF=0 in the environment still turns them off. Started
// without it (the tests, an old launcher) Studio works as before.
if ((flag('signoff') || process.env.npm_lifecycle_event === 'studio') && !String(process.env.STUDIO_TX_SIGNOFF || '').trim()) process.env.STUDIO_TX_SIGNOFF = '1';
const PORT = +(opt('port') || process.env.STUDIO_PORT || 4757);
const HOST = '127.0.0.1';

// what the page may load from the repo
const SERVE = ['inbox/studio/', 'teardown-in/studio/', 'docs/menu/', 'showcase/media/', 'showcase/source/', 'packs/', 'kit/music/', 'kit/sfx/', 'kit/fonts/', 'jobs/', 'teardown/', 'docs/studio/'];
const VIDEO = ['.mp4', '.mov', '.m4v', '.webm', '.mkv'], AUDIO = ['.mp3', '.wav', '.m4a', '.aac', '.flac'];

// ---------- live updates ----------
const clients = new Set();
const send = (ev, data) => { const s = `event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of clients) c.write(s); if (ev !== 'log') aguiTick(); };
// AG-UI observers (kit/studio/agui.mjs): the same session as AG-UI events
const aguiClients = new Set();
function aguiTick() { if (!aguiClients.size) return; const s = C.load(); for (const c of aguiClients) for (const ev of c.obs.next(s, task)) c.res.write(AG.encode(ev)); }
let lastRev = -1;
let HL = null;
// when the footage of the video changes (an upload, a link, a recording, a take picked) its words are read in the background (readOnLand)
let landKey = null, booted = false;
const landed = s => { const k = [s.job, s.asIs ? 1 : 0, s.clips, ...(s.footage || [])].join('|'); if (booted && k !== landKey) { landKey = k; setImmediate(readOnLand); } };
const pushState = force => { const s = C.load(); landed(s); if (s.rev !== lastRev || force === true) { lastRev = s.rev; send('state', view(s)); } };
const update = fn => { const s = C.load(); const r = fn(s); C.save(s); pushState(); return r === undefined ? s : r; };

// ---------- setup check (kit/setup.mjs): cached, refreshed in the background, so a page load never waits on it ----------
let setupCache = null, setupAt = 0;
function setupStatus(fresh) {
  // STUDIO_SETUP_STATUS: a saved status to use instead of checking this computer (the tests: a fixed set of missing things)
  if (fresh || !setupCache || Date.now() - setupAt > 5 * 60e3) { try { setupCache = process.env.STUDIO_SETUP_STATUS ? JSON.parse(readFileSync(process.env.STUDIO_SETUP_STATUS, 'utf8')) : SETUP.status(); } catch (e) { setupCache = { ready: false, items: [], missing: 0, forUser: [], error: e.message }; } setupAt = Date.now(); }
  return setupCache;
}
// a breakdown stopped: look at this computer again, so the page can offer Fix it for what is missing or broken
const recheckSetup = () => setTimeout(() => { setupStatus(true); pushState(true); }, 50).unref();
// only what is missing: { id: { label, feature, need } } and whether the core is ready. The page shows the fix buttons
// for an id (kit/studio/fixes.mjs, env.fixes); no command ever goes to the page as text.
function setupBrief() {
  if (!setupCache) return null;
  return { ready: setupCache.ready, missing: Object.fromEntries(setupCache.items.filter(x => x.status !== 'ready').map(x => [x.id, { label: FX.describe(x.id) ? FX.describe(x.id).label : x.label, feature: x.feature, need: x.need, user: !!x.user, ...(x.broken ? { broken: true } : {}) }])) };
}
// the setup list for the page: the same items, with the command fix swapped for the fix id
function setupForPage(st) {
  // items.fix is the fix id the page posts; forUser uses the original text (walkthroughs have no FX.describe)
  const items = st.items.map(x => ({ ...x, fix: x.status === 'ready' ? null : x.id }));
  return { ...st, items, forUser: st.items.filter(x => x.status !== 'ready' && x.user).map(x => { const d = FX.describe(x.id); return d ? `${d.label}: ${d.why}` : (x.fix || x.label); }) };
}
// a draft or render that cannot work: say so now, with the fix ids, instead of a failure later
function needFor(kind) {
  if (process.env.STUDIO_REEL) return null; // a stand-in engine (the tests) needs none of the engine's tools
  const miss = new Set(setupStatus().items.filter(x => x.status !== 'ready').map(x => x.id));
  if (!miss.has('ffmpeg') && !F.tools().ffmpeg) miss.add('ffmpeg');
  const need = kind === 'render' ? ['ffmpeg', 'python', 'chrome', 'npm'] : ['ffmpeg', 'python', 'npm'];
  const m = need.filter(k => miss.has(k));
  return m.length ? { error: FX.missingLine(m, `Studio cannot ${kind} yet`), fix: m, setup: true } : null;
}

// ---------- footage from links (kit/studio/cloud.mjs): Dropbox, Google Drive, plain video URLs ----------
if (process.env.STUDIO_CLOUD_DRIVE) CL.BASES.drive = process.env.STUDIO_CLOUD_DRIVE;
if (process.env.STUDIO_CLOUD_DROPBOX) CL.BASES.dropbox = process.env.STUDIO_CLOUD_DROPBOX;
const imports = new Map(); // id -> AbortController
const setImport = (id, fn) => update(st => { const it = (st.imports || []).find(x => x.id === id); if (it) fn(it, st); });
function addFootageLink(raw) {
  const s0 = C.load(); if (!s0.job) throw Object.assign(new Error('name the job first'), { code: 400 });
  const p = CL.parse(raw); if (!p.ok) throw Object.assign(new Error(p.error), { code: 400 });
  const dir = join('inbox', 'studio', s0.job);
  const id = update(st => { st.imports = (st.imports || []).slice(-19); const id = (st.importSeq = (st.importSeq || 0) + 1);
    st.imports.push({ id, url: String(raw).trim(), site: p.site, status: 'downloading', received: 0, size: null, name: p.name, file: null, error: null, at: new Date().toISOString() }); return id; });
  const ac = new AbortController(); imports.set(id, ac);
  let lastSave = 0;
  mkdirSync(join(ROOT, dir), { recursive: true });
  CL.download(p, join(ROOT, dir), { signal: ac.signal, maxBytes: +(process.env.STUDIO_FOOTAGE_MAX_BYTES || 20e9), onProgress: ({ received, size }) => {
    const now = Date.now(); if (now - lastSave < 700 && received !== size) return; lastSave = now;
    setImport(id, x => { x.received = received; x.size = size; });
  } }).then(r => {
    const relp = `${dir}/${r.name}`.split(sep).join('/');
    setImport(id, (x, st) => { Object.assign(x, { status: 'ready', file: relp, name: r.name, received: r.size, size: r.size }); const radd = C.addFootage(st, relp); if (radd.reset) C.applyPatch(st, { reply: radd.note, from: 'studio', kind: 'action' }); });
  }).catch(e => setImport(id, x => { x.status = e.name === 'AbortError' ? 'cancelled' : 'failed'; x.error = e.name === 'AbortError' ? null : e.message; }))
    .finally(() => imports.delete(id));
  return id;
}

function env() {
  const st = S.load(), backend = st.chat.backend, p = backend === 'agent' || backend === 'keywords' ? null : LLM.provider(KEYS.envWithKeys(), st.chat);
  const t = F.tools();
  return { llm: p ? `${p.name}${p.model ? ' (' + p.model + ')' : ''}` : null, backend, agent: CH.presence(), effectsReady: existsSync(join(ROOT, 'effects', '.venv')), port: PORT,
    settings: { downloads: st.downloads, renders: st.renders, actionNotes: st.actionNotes, agent: st.agent, chat: st.chat, from: st.from, defaultDownloads: 'teardown-in/studio/<job>/ (in the kit, not shared)', defaultRenders: 'jobs/<job>/ (in the kit)', defaultDownloadsPath: join(ROOT, 'teardown-in', 'studio'), defaultRendersPath: join(ROOT, 'jobs') },
    keys: { anthropic: KEYS.isSet('anthropic'), openai: KEYS.isSet('openai') }, broll: st.broll, localPresets: S.LOCAL_PRESETS,
    tools: { ytdlp: t.ytdlp ? t.ytdlp.version : null, instaloader: t.instaloader, ffmpeg: t.ffmpeg }, install: F.INSTALL, setup: setupBrief(), fixes: FX.all(), restart: FX.restartPrompt(), refParts: C.REF_PARTS.map(({ id, label }) => ({ id, label })), influenceParts: C.INFLUENCE_PARTS,
    memory: MC.preflight() };
}
// every view carries a rising seq (and this run's boot id) so the page can drop a reply that is older than an event it
// already applied, e.g. a POST answer that lands after the SSE state for a download that failed right away
const BOOT = Date.now().toString(36); let viewSeq = 0;
// natural, tight or very: an ad with no pacing chosen is Very tight, as its draft is
function pacingFor(cut, comp) { const ad = cut.output && cut.output.goal === 'ad' && !comp.args.includes('--tighten') && !comp.args.includes('--no-tighten'); return PACING.pacingOf(ad ? [...comp.args, '--tighten', '0.25'] : comp.args); }
let PUB = null, PLAN = null;
function view(s) {

  let comp; try { comp = C.compose(s, { refPack: refPackName(s) }); } catch (e) { comp = { args: [], errs: [e.message], notes: [] }; }
  let scripts = []; try { scripts = SC.list(s.job); } catch {}
  let cut = null; try { cut = cutView(s); } catch (e) { cut = { error: e.message, candidates: [] }; }
  // the Pacing choice on the Cut step (kit/studio/pacing.mjs), read from the flags the next draft gets
  if (cut && !cut.error) { cut.pacing = pacingFor(cut, comp).id; cut.pacings = PACING.PACING.map(({ id, label, says }) => ({ id, label, says })); cut.point = s.point || ''; }
  let broll = null; try { broll = BRL.view(s); } catch (e) { broll = { error: e.message, beats: [] }; }
  let reopenable = []; try { reopenable = s.job ? SNAP.list(join(ROOT, 'jobs', s.job)).filter(x => x.snapshot).map(x => `jobs/${s.job}/${x.reel}`) : []; } catch {}
  let combo = { pieces: [], seconds: 0, key: '' }; try { combo = comboOf(s); } catch {}
  let edit = null; try { edit = editOf(s, { combo, cut, broll }); } catch (e) { edit = { error: e.message }; }
  let look = null; try { look = lookSources(s); } catch {}
  const outputs = C.outputsOf(s), currentOutputs = currentOutputsOf(s);
  const memory = s.job ? MC.renderCheck(join(ROOT, 'jobs', s.job, 'build'), C.effortOf(s).mask ? { model: C.effortOf(s).mask } : {}) : MC.preflight();
  return { seq: ++viewSeq, boot: BOOT, scenes: C.catalog().scenesSig || '', state: s, look, compose: comp, outputs, currentOutputs, judged: JUDGE.labels(s, outputs), sizes: SIZES.viewOf(s, outputs, ROOT), refFont: C.refFontOf(s, SLK.fontOf(s.styleLook)), boost: C.boostOf(s), motion: C.motionOf(s), savedLook: (() => { try { return C.savedLookOf(s); } catch { return null; } })(), draftPreview: draftPreviewOf(s), match: matchOf(s), styleLooks: SLK.listView(), reopenable, scripts, cut, broll, highlights: HL ? HL.view(s) : null, publish: (() => { try { return PUB ? PUB.view(s) : null; } catch { return null; } })(), refTitles: RTI.view(s), pieces: (() => { try { return piecesOf(s); } catch { return null; } })(), combo: { ...combo, from: draftFrom(s, combo) }, edit, env: env(), memory, swap: noTimeline(s) ? null : swapOf(s), cleanupReady: !!(s.job && existsSync(clipsJsonPath(s))), task: task && { id: task.id, kind: task.kind, status: task.status, ...(task.cancel && task.status === 'running' ? { cancelling: true } : {}), ...(task.fix ? { fix: task.fix } : {}), startedAt: task.startedAt, endedAt: task.endedAt, lines: task.lines.slice(-12), result: task.result || null } };
}

// Copy the look (kit/studio/stylelooks.mjs): the reference's timeline is not used, so no "what to swap" and no spots from it
const noTimeline = s => !!(s.reference && s.reference.mode === 'look');
// how close the current draft is to what it copies (build/match.json), or null
const matchOf = s => (s && s.job && C.draftIsCurrent(s) ? SLK.matchOf(join(ROOT, 'jobs', s.job, 'build')) : null);
// what a finished draft says (a draft is a plan: no video until Render)
const DRAFT_DONE = 'Plan ready, no video yet. Press Render.';
// ---------- tasks (one at a time) ----------
// Two independent lanes: `task` is the work you asked for (draft, render, cuts, install, a file teardown) and
// The reference queue tracks each running item by ID. A link that is still
// downloading never refuses a Draft or a Render. The reference lane stays off the task pill and the task log: its
// progress lives on the queue items.
const refTasks = new Map();
let task = null, seq = 0, activeRequests = 0;
function runTask(kind, steps, done, hooks = {}) {
  const lane = hooks.lane === 'reference', cur = lane ? refTasks.get(hooks.item) : task;
  if (cur && cur.status === 'running') throw Object.assign(new Error(`busy: ${cur.kind} is running`), { code: 409 });
  if (!lane) BP.stop(); // a draft or render needs the machine
  const me = { id: ++seq, kind, status: 'running', startedAt: Date.now(), lines: [], proc: null, notes: Array.isArray(hooks.notes) ? hooks.notes : [] };
  for (const n of me.notes) me.lines.push('NOTE: ' + n);
  if (lane) refTasks.set(hooks.item, me); else task = me;
  // an engine note that names a command (for someone at a terminal) stays out of the page's "What ran": we never show
  // users commands. Hooks still see every line.
  const log = l => { for (const x of String(l).split(/\r?\n/)) if (x.trim()) { if (TERMINAL_LINE.test(x)) { if (hooks.line) try { hooks.line(x); } catch {} continue; } const ui = uiLine(x).slice(0, 400); me.lines.push(ui); if (me.lines.length > 400) me.lines.shift(); if (!lane) send('log', { id: me.id, line: ui }); if (hooks.line) try { hooks.line(x); } catch {} } };
  if (!lane) update(s => { s.task = { id: me.id, kind, status: 'running', at: Date.now() }; }); // at: what a render writes after this is not an output until it ends (render-review.mjs)
  (async () => {
    let out = '';
    let si = 0;
    const list = [...steps()];
    for (const [script, args, stepEnv] of list) {
      if (me.cancel) { me.status = 'cancelled'; return; }
      if (hooks.step) try { hooks.step(si); } catch {}
      si++;
      log(`$ node ${script} ${args.map(a => /\s/.test(a) ? JSON.stringify(a) : a).join(' ')}`);
      const code = await new Promise(res => {
        const p = spawn(process.execPath, [join(ROOT, script), ...args], { cwd: ROOT, env: { ...process.env, ...(stepEnv || {}) } });
        me.proc = p; RP.lower(p.pid); // below the person's own programs (kit/render-priority.cjs)
        p.stdout.on('data', d => { out += d; log(d); }); p.stderr.on('data', d => log(d));
        p.on('close', c => res(c)); p.on('error', e => { log(e.message); res(1); });
      });
      if (me.cancel) {
        // a cancel that lands after the last step finished, or after it wrote its video (assemble prints "wrote <file>
        // len <s>"), does not throw the finished result away: the task ends done, not cancelled. Until the step exits
        // the task still reads running (cancelling: true), so the page never flashes "cancelled" for a kept result.
        const wrote = me.lines.map(l => /^wrote (.+\.(?:mp4|mov)) len /.exec(l)).filter(Boolean).pop();
        if (!me.gone && si === list.length && (code === 0 || (wrote && existsSync(resolve(ROOT, wrote[1]))))) { log('finished before the cancel landed; kept the result'); break; }
        else { me.status = 'cancelled'; return; }
      }
      if (code !== 0) { me.status = 'failed'; me.result = { code }; break; }
    }
    if (me.status === 'running') { me.status = 'done'; try { me.result = (await done(out)) || {}; } catch (e) { me.status = 'failed'; log('error: ' + e.message); }  if (me.status === 'done' && kind === 'draft') log(DRAFT_DONE); }
  })().finally(() => { me.endedAt = Date.now(); if (lane) refTasks.delete(hooks.item); if (hooks.end) try { hooks.end(me.status, me.lines); } catch (e) { log('error: ' + e.message); } if (!lane && !me.gone) { update(s => { s.task = { id: me.id, kind, status: me.status }; s.outputs = C.outputsOf(s); const n = CH.failNotice(me, S.load().chat.backend); if (n) C.applyPatch(s, n); }); send('task', { id: me.id, status: me.status }); if (kind === 'draft' && me.status === 'done') { keepVersion('draft'); if (!gated()) publishBoard(C.load()); } } setImmediate(pump); setImmediate(readOnLand); });
  return me;
}

// ---------- switching videos ----------
// what would be cut off by switching now: a task, a download, a take being saved, a transcript, a generation
function busyWith(s, t = task, { refOk = false } = {}) {
  if (activeRequests) return 'Studio is still saving a change';
  if (t && t.status === 'running') return `${t.kind === 'draft' ? 'A draft' : t.kind === 'render' ? 'A render' : 'A ' + t.kind} is running`;
  if (!refOk && refTasks.size) return C.REF_BUSY;
  return C.videoBusy({ ...s, tx: null, ...(t ? {} : { task: null }) }, { refOk }); // a read of the words never blocks: switchVideo stops it (t null: nor does the saved task)
}
// { name, keepLook } starts a new video; { open: job } opens a past one (kit/studio/core.mjs switchVideo). The current
// video's session is saved first; nothing on disk is deleted.
// A draft the page started by itself (the live sample's first draft, { auto: true }) never refuses a switch: nobody
// asked for it, so it is dropped (stopped, its result and status never land on the next video).
const autoTask = () => (task && task.status === 'running' && task.auto ? task : null);
function switchVideo(o = {}) {
  const auto = autoTask(), busy = busyWith(C.load(), auto ? null : task, { refOk: !C.load().job && o.open == null }); // the first video carries a reference along
  if (busy) throw Object.assign(new Error(`${busy}. Cancel it or let it finish, then switch videos.`), { code: 409 });
  if (auto) { auto.gone = auto.cancel = true; if (auto.proc) auto.proc.kill('SIGTERM'); }
  task = null; // do not show the previous video's finished draft or render
  // a read of the words stops here and picks up from its saved parts when the video is opened again; a draft that waited for it goes
  let r; const s = update(st => { unread(st); delete st.draftWaiting; delete st.draftNote; if (auto) st.task = null; /* the core checks the saved task too */ r = C.switchVideo(st, o); });
  MEDIA.stopTx(); txWaiters.clear(); setImmediate(readOnLand);
  return { s, r };
}

// ---------- the kit's commands, from the session ----------
const refPackName = s => gated() && s.reference && s.reference.mode === 'influence' && s.reference.extracted && s.job ? `ref-${s.job}`.slice(0, 48) : null;
// force: write it whatever the mode (Save as a Look from a reference used whole, or off)
function writeRefPack(s, { force = false } = {}) {
  const name = force ? (s.reference && s.reference.extracted && s.job ? `ref-${s.job}`.slice(0, 48) : null) : refPackName(s); if (!name) return null;
  const pack = C.fitStyle(C.influencePack(s.reference.extracted, s.job, s.pack, force ? null : C.refParts(s.reference)));
  const errs = K.validate(pack);
  if (errs.length) throw new Error('reference pack: ' + errs.join('; '));
  const dir = join(K.LOCAL, name); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'pack.json'), JSON.stringify(pack, null, 2) + '\n');
  writeFileSync(join(dir, 'README.md'), `# ${name}\n\n${pack.description}\n\nMade by Studio. Use it with npm run reel -- <clip> --pack ${name}.\n`);
  return name;
}
// where each option on the Look step came from, for the badges: the Look (the pack's locks and style), the reference
// (what its teardown suggests, and the picks Influence added) and you (your own picks)
function lookSources(s, cat = C.catalog()) {
  const pack = new Set(), ref = new Set(), add = (set, kind, ids) => { for (const id of [].concat(ids || [])) if (id && cat.items[`${kind}:${id}`]) set.add(`${kind}:${id}`); };
  let P = null; try { P = s.pack ? K.load(s.pack) : null; } catch {}
  if (P) { const l = P.locks || {}, st = P.style || {};
    add(pack, 'transition', l.transitions); add(pack, 'entrance', l.titles); add(pack, 'graphic', l.graphics && l.graphics.allow); add(pack, 'finish', l.finishes); add(pack, 'captionEntrance', l.captionEntrance);
    add(pack, 'transition', st.transition); add(pack, 'entrance', st.entranceOrder); add(pack, 'finish', st.finishPool); add(pack, 'effect', st.effectsFavourites); add(pack, 'look', st.look); add(pack, 'captionStyle', st.captionStyle); }
  const ex = s.reference && s.reference.mode !== 'off' ? s.reference.extracted : null;
  if (ex) { for (const r of Object.keys(C.referencePicks(ex, null, cat))) ref.add(r); add(ref, 'look', ex.look); add(ref, 'entrance', ex.entrances); }
  const added = new Set((s.reference && s.reference.added) || []);
  for (const r of added) ref.add(r);
  // why the reference picked each one (its teardown's reasons, kit/studio/reference.mjs summarize), for the Look step
  const why = Object.fromEntries(((ex && ex.summary && ex.summary.suggestions) || []).filter(x => ref.has(x.ref) && x.why).map(x => [x.ref, x.why]));
  return { pack: [...pack], ref: [...ref], added: [...added], why, packName: s.pack || null, refName: ex ? (ex.name || null) : null };
}
// Recreate and Copy the look need the reference's recipe: while it is still being read, Draft says so plainly (never a generic busy)
function refWait(s) {
  const r = s.reference || {}; if (!['recreate', 'look'].includes(r.mode) || (r.mode === 'look' ? SLK.refDir(s, ROOT) : C.recreateRecipe(s, ROOT))) return null;
  const it = (r.queue || []).find(x => !x.alone && C.REF_READING.includes(x.status));
  const what = it ? (it.status === 'tearing' ? 'being broken down' : 'downloading') : r.status === 'running' ? 'being broken down' : null;
  return what ? `The reference is still ${what}. ${r.mode === 'look' ? 'Copy the look' : 'Recreate'} needs it: draft again when it is ready, or choose Just my footage to draft without it.` : null;
}
// repo or tool feature mode on the draft too (kit/repo-broll.mjs), after the reel has written cut.json, so Review's
// draft already holds the split and full screen spots; the render applies it again on the cut as it is then
const repoOn = s => !!(s.videoPlan && s.videoPlan.content && s.videoPlan.content.repoFeature);
const repoStep = s => ['kit/repo-broll.mjs', ['apply', '--name', s.job, '--plan', join('jobs', s.job, 'build', 'video-plan.json')]];
function neededErr(s) {
  const wait = gated() ? VP.needed(planOf(s, C.catalog())) : [];
  if (wait.length) throw Object.assign(new Error(wait.map(x => x.text).join('. ') + ' on Start, under "A GitHub repo", then draft again.'), { code: 400 });
}
function draftSteps(s) {
  const d = draftSteps0(s);
  if (!gated()) d.style = draftStyle(s);
  if (gated() && repoOn(s)) d.steps = [...d.steps, repoStep(s)];
  return d;
}
// the transcript sign-off (kit/studio/tx-review.mjs, STUDIO_TX_SIGNOFF=1): no draft, caption or effect is made from
// words the person has not approved. The agent reads get_transcript, fixes it with correct_transcript, shows the
// person; the person says ok in the chat (approve_transcript) or presses Approve transcript on the page.
function txGateErr(s, { render = false } = {}) {
  if (!TXR.gateOn() || s.clips) return;
  const bad = [];
  for (const f of s.footage || []) { const t = MEDIA.transcript(f);
    if (!t) bad.push(`${basename(f)} is not transcribed yet`);
    else if (!t.review || t.review.status !== 'approved') bad.push(`the transcript of ${basename(f)} is not signed off`);
    else if (render && s.drafted && t.review.approvedAt && t.review.approvedAt > s.drafted.at) bad.push(`the transcript of ${basename(f)} was signed off after the draft, so draft again first`); }
  if (bad.length) throw Object.assign(new Error(`Waiting for the transcript sign-off: ${bad.join('; ')}. Nothing (draft, captions, effects, render) uses the words until the person approves them: read get_transcript, fix wrong words with correct_transcript, show the person the corrected text and what changed, then approve_transcript when they say ok (or they press Approve transcript on the page).`), { code: 409, signoff: true });
}
// the storyboard stop (kit/studio/sb-ready.mjs, same switch as the transcript sign-off): render refuses until the person has checked
// "looks good" under every card, after the last change to it. The agent has no way to check a box.
// the person's locks and hand tweaks (kit/card-pins.cjs) as the page and get_storyboard show them
function pinView(job, b, po = {}) {
  const jd = join(ROOT, 'jobs', job), v = PINS.view(jd, b.cards, po), mo = b.motion ? { ...b.motion, locked: v.locks.motion.includes(b.motion.track), changed: PINS.motionOverrides(jd, b.motion.track) || {} } : null;
  return { cards: v.cards.map(({ n, ...x }) => x), motion: mo, pins: { locks: v.locks, changes: v.changes, stale: v.stale, lost: v.lost || [], note: 'locked: the agent\'s tools refuse on it until the person unlocks it on the page. changed: the person edited it by hand and every draft puts their version back. Only the person can lock, unlock or edit these.' } };
}
// the colours of a reference look, same switch as the transcript sign-off: no draft until the person said keep or switch
function colorGateErr(s) {
  if (!TXR.gateOn() || !C.needsColorOk(s.reference)) return;
  throw Object.assign(new Error(`Waiting for the colors: this reference uses ${s.reference.extracted.colors.map(c => `${c.hex} for ${c.role}`).join(', ')}. Call studio_color_pick: it shows them palettes as swatches and asks which. Their answer goes in with the same tool, and a click on a swatch saves itself. When they already said which in the chat, save it with studio_set_selections reference: { colors: "keep", message: <id of their chat message> } (or only the ones they want: colors: { key: "#rrggbb", small: "#rrggbb" }, with accent when they want a third), and draft again.`), { code: 409, colors: s.reference.extracted.colors });
}
// the effects of a reference look, same switch: listed by the agent, then chosen by the person. Only the agent can list
// them, so a chat that runs on a plain model or on keywords does not wait
const effectsWait = s => TXR.gateOn() && S.load().chat.backend === 'agent' && RFX.waiting(s);
function effectsGateErr(s) {
  const why = effectsWait(s);
  if (why) throw Object.assign(new Error(why), { code: 409, effects: true });
}
// the same switch for a draft the agent starts: it plans first, and the person saw the plan (kit/studio/beat-plan.mjs)
function answerGate(b, draft) {
  if (b?.by !== 'agent') return;
  const s = C.load();
  const why = CN.answerFirst(s) || DL.held(s) || (gated() && draft && (PF.wait(s) || DL.wait(s)));
  if (why) throw Object.assign(new Error(why), { code: 409, answer: true });
}
function planGateErr(s) { const why = TXR.gateOn() && BEATS.waiting(s, beatsNow(s)); if (why) throw Object.assign(new Error(why), { code: 409, plan: true }); }
// the lines of the video as they are now: the storyboard's, or before a draft the words it will use
function beatsNow(s) {
  const b = storyboardOf(ROOT,s,C.catalog()); if (b.ready && currentDraftSource(s)) return b.cards.filter(c => c.said).map(({ n, start, end, said }) => ({ n, start, end, said }));
  const words = [], combo = comboOf(s); let off = 0; const add = (ws, len) => { for (const [a, z, w] of ws || []) words.push({ start: off + a, end: off + z, word: w }); off += len || 0; };
  if (draftFrom(s, combo) === 'pieces') for (const x of combo.pieces) add(CUT.clipWords(wordsOf(x.source || combo.source) || [], x.ranges), x.seconds); else for (const f of s.footage) add(wordsOf(f), durOf(f));
  return spokenLines(words).map((l, i) => ({ n: i + 1, start: l.start, end: l.end, said: l.words.map(w => w.word).join(' ').trim() })).filter(x => x.said);
}
// the B-roll a render would add, kept beside the draft for the storyboard, its pictures and the judge (kit/studio/as-rendered.mjs)
function laneNow(s, finished = false) {
  if (!s.job || (!finished && task && task.status === 'running')) return; let changed; const build = join(ROOT, 'jobs', s.job, 'build');
  try { changed = keepLane(build, BRL.plan(s, { dry: true })); } catch (e) { console.error('b-roll on the storyboard: ' + e.message); }
  // and what the render does after the draft: the safe area it lays the words out in, and the effects of its last pass
  try { const { fx } = effectsAhead(s, C.compose(s, { refPack: refPackName(s) })); changed = keepAhead(build, { size: SIZES.exportArg(s), effects: fx ? fx.plan.effects : [], safe: s.safe }) || changed; } catch (e) { console.error('the render ahead of the storyboard: ' + e.message); }
  if (changed && gated()) planLaneChange(s);
}
function draftBoard(s) {
  laneNow(s);
  return storyboardOf(ROOT, s, C.catalog());
}
function boardNow(s, publish = false) {
  const board = draftBoard(s);
  if (gated()) return board;
  if (!board.ready) return {...board,editorMode:'ai-first'};
  if (!currentDraftSource(s)) return {ready:false, editorMode:'ai-first', why:'Draft the selected footage and lines first.'};
  return prepareBoard(ROOT,s,board,NOTES.read(s.job).plan,{publish});
}
const estimateNow = (s, b = boardNow(s)) => { try { return b.ready ? EST.estimate(s, b) : null; } catch (e) { console.error('render estimate: ' + e.message); return null; } };
// every change after the first draft is a version (kit/studio/versions.mjs); asked again when nothing changed, it keeps nothing
const keepVersion = (by, s = C.load(), b = boardNow(s)) => { if (task && task.status === 'running') return null; /* its files are being made */ try { return VER.snap(s, b, { by }); } catch (e) { console.error('versions: ' + e.message); return null; } };
const publishBoard = s => drawingStatus(boardNow(s,true), b => previewsNow(s,b));
function previewsNow(s,b) {
  const onReady = () => { const current = C.load(); if (!gated() && current.job === s.job) boardNow(current,true); };
  const {status,why,notes} = BP.ensure(join(ROOT,'jobs',s.job,'build'),b.cards,{busy:task?.status === 'running',onReady});
  return {status,...(why && {why}),...(notes && {notes})};
}
function sbSummary(s) { const b = boardNow(s); return b && b.ready ? SBR.summary(ROOT, s.job, b.cards) : null; }
function sbGateErr(s) {
  if (!SBR.gateOn() || gated() && (s.clips || !s.job)) return;
  const sum = s.job && C.draftIsCurrent(s) && sbSummary(s), msg = SBR.gateMessage(sum);
  if (msg) throw Object.assign(new Error(msg), { code: 409, storyboard: sum });
}
const piecesJobs = new Map();
// the speech pieces of a take, [[start, end, onset]] (kit/studio/tx_chunks.py --pieces), cached beside its transcript
function takePieces(rel) {
  const f = MEDIA.txFile(rel).replace(/\.tx\.json$/, '.pieces.json');
  try { return Promise.resolve(JSON.parse(readFileSync(f, 'utf8'))); } catch {}
  if (piecesJobs.has(f)) return piecesJobs.get(f);
  const py = process.env.PYTHON || SETUP.python(); if (!py) return Promise.resolve(null);
  const job = new Promise(ok => { const p = spawn(py, [join(ROOT, 'kit', 'studio', 'tx_chunks.py'), '--pieces', resolve(ROOT, rel)], { cwd: ROOT, env: process.env }); let out = '';
    p.stdout.on('data', d => { out += d; }); p.on('error', () => ok(null));
    p.on('close', c => { try { const ps = JSON.parse(out.trim().split('\n').pop()); if (c === 0 && Array.isArray(ps)) { writeFileSync(f, JSON.stringify(ps)); return ok(ps); } } catch {} ok(null); }); }).finally(() => piecesJobs.delete(f));
  piecesJobs.set(f, job); return job;
}
// word times from the speech for corrected words (kit/studio/tx_chunks.py --align): each change gets heard: [[s, e] | null]
// per word of its text; nothing changes when Python or the model is missing or it takes too long (the words are spread)
function alignHeard(rel, changes) {
  const spans = changes.filter(c => c && typeof c.text === 'string' && c.text.trim() && +c.end > +c.start && +c.end - +c.start <= 12);
  const py = process.env.PYTHON || SETUP.python(); if (!spans.length || !py || process.env.STUDIO_TX) return Promise.resolve();
  const f = join(STATE_TMP(), `align-${Date.now()}.json`); writeFileSync(f, JSON.stringify(spans.map(c => ({ start: +c.start, end: +c.end, text: c.text }))));
  return new Promise(ok => { const p = spawn(py, [join(ROOT, 'kit', 'studio', 'tx_chunks.py'), '--align', resolve(ROOT, rel), f], { cwd: ROOT, env: process.env }); let out = '';
    const kill = setTimeout(() => { try { p.kill(); } catch {} }, 180000);
    p.stdout.on('data', d => { out += d; }); p.on('error', () => { clearTimeout(kill); ok(); });
    p.on('close', () => { clearTimeout(kill); try { const r = JSON.parse(out.trim().split('\n').pop()); spans.forEach((c, i) => { if (Array.isArray(r[i])) c.heard = r[i]; }); } catch {} try { rmSync(f, { force: true }); } catch {} ok(); }); });
}
const STATE_TMP = () => { const d = join(process.env.STUDIO_DIR || join(ROOT, 'jobs', '.studio'), 'tmp'); mkdirSync(d, { recursive: true }); return d; };
function txSource(s, path) { const f = path && (s.footage || []).includes(path) ? path : (s.footage || [])[0]; return f || null; }
async function txView(s, path) {
  const rel = txSource(s, path); if (!rel) return { source: null, status: 'none', gate: TXR.gateOn(), words: null };
  const t = MEDIA.whisperTranscript(rel); if (!t) return { source: rel, status: MEDIA.transcribing(rel) ? 'transcribing' : ((s.tx || {})[rel] || {}).status === 'queued' ? 'queued' : 'none', gate: TXR.gateOn(), words: null };
  const pieces = await Promise.race([takePieces(rel), new Promise(ok => setTimeout(() => ok(null), 25000))]);
  return { ...NAMES.casedView(s, TXR.view(t, MEDIA.txFile(rel), { pieces, seconds: durOf(rel) || t.duration, source: rel })), piecesReady: !!pieces, ...(MEDIA.probe(rel).early ? { tellThem: MEDIA.probe(rel).early } : {}) }; // their words as they write them (kit/studio/names.mjs)
}
// what the person said yes to about the reference's look, and where they said it: the draft keeps it with the look (build/look.json)
function writeLookChoices(s) {
  const f = join(ROOT, 'jobs', s.job, 'look-choices.json'); if (!C.copiesStyle(s.reference)) { rmSync(f, { force: true }); return; }
  const c = C.confirmedColors(s.reference), e = RFX.chosen(s), b = sbSummary(s); mkdirSync(join(ROOT, 'jobs', s.job), { recursive: true });
  writeFileSync(f, JSON.stringify({ reference: s.reference.out || null, colors: c ? { key: c.key, small: c.small, accent: c.accent, message: c.message ?? null } : null, effects: e ? { use: e.use.map(x => ({ ref: x.ref, id: x.id })), message: e.message, at: e.at } : null, fonts: s.fontRoles || FMT.pairOf(s) ? C.fontsNow(s) : null, storyboard: b ? { ready: b.allReady, at: Date.now() } : null }, null, 1) + '\n');
}
function draftSteps0(s) {
  if (!s.job) throw Object.assign(new Error('name the job first'), { code: 400 });
  if (!s.footage.length && !s.clips) throw Object.assign(new Error('add footage first'), { code: 400 });
  neededErr(s);
  txGateErr(s);
  const wait = gated() && refWait(s); if (wait) throw Object.assign(new Error(wait), { code: 409 });
  colorGateErr(s);
  effectsGateErr(s);
  writeLookChoices(s); NAMES.save(s); MOTION.save(s);
  const recreate = gated() && C.recreateRecipe(s, ROOT); // Recreate: the reference's Reel.md, your take re-cut to it (kit/studio/reference.mjs)
  const ref = gated() && !recreate ? writeRefPack(s) : null;
  const comp = C.compose(s, { refPack: ref });
  if (comp.errs.length) throw Object.assign(new Error(comp.errs.join('; ')), { code: 400 });
  let args = comp.args.slice();
  if (!gated()) {
    args.push('--authored');
    if (!s.clips && !args.includes('--as-is')) args.push('--as-is');
  }
  if (recreate) C.recreateArgs(args, recreate);
  // Copy the look, or a saved style look with no reference in use: --style-look, never --recipe or --recut
  const styleLook = recreate || !gated() && !s.styleLook ? null : SLK.forDraft(s, ROOT, args);
  // your pieces (the Combo) when you kept any: cut once, here, and handed to the reel as they are (--as-is). Recreate
  // runs on them too, with the reference's Reel.md as the recipe, so the draft is what Your edit says it is (it used
  // to switch to the whole take, so the draft's key never matched and Render could not come on)
  const combo = comboOf(s), fromPieces = draftFrom(s, combo) === 'pieces';
  if (fromPieces) {
    const cf = comboFiles(s, combo);
    return { steps: [...cf.steps, [process.env.STUDIO_REEL || 'kit/reel.cjs', [...cf.files, '--as-is', '--name', s.job, '--force', '--draft', '--json', ...args, ...(process.env.STUDIO_REEL_ARGS ? process.env.STUDIO_REEL_ARGS.split(' ') : [])]]], lockString: comp.lockString, txPrompt: null, key: draftKey(s, combo), from: 'pieces', pieces: combo.pieces.length, styleLook };
  }
  const cl = cleanupFor(s), src = cl ? ['--clips', relOf(clipsDirOf(s)), '--cleanup', cl] : s.clips ? ['--clips', s.clips] : s.footage;
  // takes filmed from a script: hand the script to Whisper as a hint (TX_PROMPT, kit/tx.py and kit/clip.py), so captions spell its words
  const said = (s.takes || []).filter(t => t.script && t.script.text && s.footage.includes(t.file)).map(t => t.script.text.replace(/\[[a-z]+\]/gi, ' ').replace(/\s+/g, ' ').trim());
  const stepEnv = said.length && !process.env.TX_PROMPT ? { TX_PROMPT: [...new Set(said)].join(' ').slice(0, 800) } : {};
  // one transcript per take: when Studio already has the words of every file (the Cut step's), clip.py uses them
  // instead of running Whisper again, so the draft cuts on the same words as Cut and Lines (not with a script hint)
  let wordsArg = [];
  if (src === s.footage && !stepEnv.TX_PROMPT) {
    const tx = s.footage.map(f => [f, MEDIA.transcript(f)]);
    if (tx.length && tx.every(([, t]) => t && t.words && t.words.length) && new Set(tx.map(([f]) => basename(f))).size === tx.length) {
      const wf = `inbox/studio/${s.job}/words.json`; mkdirSync(join(ROOT, 'inbox', 'studio', s.job), { recursive: true });
      writeFileSync(join(ROOT, wf), JSON.stringify(Object.fromEntries(tx.map(([f, t]) => [basename(f), NAMES.cased(s, t.words)]))));
      wordsArg = ['--words', wf];
    }
  }
  return { steps: [[process.env.STUDIO_REEL || 'kit/reel.cjs', [...src, ...wordsArg, '--name', s.job, '--force', '--draft', '--json', ...args, ...(process.env.STUDIO_REEL_ARGS ? process.env.STUDIO_REEL_ARGS.split(' ') : [])], stepEnv]], lockString: comp.lockString, txPrompt: stepEnv.TX_PROMPT || null, key: 'take:' + C.footageKey(s), from: 'take', styleLook };
}
// a draft starts: remember its locks, drop a saved look that is gone, and say in the task log which look it uses
// the storyboard as the page and get_storyboard read it
function storyPayload(s) {
  const b = publishBoard(s);
  if (!b || !b.ready) return b;
  BookGates.onBoard(s.job,b);
  keepVersion(null, s, b); { const v = VER.list(s.job); b.versions = { at: v.at, count: v.versions.length, undo: v.undo, redo: v.redo }; }
  b.estimate = estimateNow(s, b); if (b.preview) { const l = JUDGE.labelOf(s, b.preview.file); b.preview.checked = /sample/.test(b.preview.kind) ? null : { open: l ? l.open : null, text: JUDGE.inWords(l) }; }
  b.previews = previewsNow(s, b); if (b.previews.status === 'building') b.thumbsPending++; b.fonts = FMT.board(s);
  const sum = SBR.summary(ROOT, s.job, b.cards), by = new Map(sum.cards.map(x => [x.n, x]));
  // ready: true only when the person checked the card and nothing on it changed since; the agent cannot set it
  const pv = pinView(s.job, b); return { ...b, motion: pv.motion, pins: pv.pins, cards: b.cards.map((c, i) => ({ ...c, ready: by.get(c.n).ready, readyWhy: by.get(c.n).why, pin: pv.cards[i] })), signoff: { gate: SBR.gateOn(), total: sum.total, readyCount: sum.readyCount, allReady: sum.allReady, open: sum.open, text: sum.text, ...(sum.text.length ? { fixFirst: SBR.textMessage(sum) } : {}), note: 'Only the person checks "looks good" (on the page). A card they change or write under unchecks. Render is refused until every card is checked.' }, openNotes: SBR.openNotes(ROOT, s.job) };
}
// the last finished board stays on screen while a new draft runs, and after one fails: the person keeps looking at it and
// can make hand changes on it. Those are tied to its cut and its words (kit/card-pins.cjs anchors) and follow them onto
// the new cut when the draft ends (PINS.applyToBuild below). Its stills are copied, since the draft rewrites build/storyboard
let shown = null;
const drafting = () => !!(task && task.status === 'running' && task.kind === 'draft');
// served while the draft runs and until one ends well (a failed or cancelled draft leaves drafted empty); another video drops it
function shownNow(s) {
  if (shown && shown.job !== s.job) { rmSync(join(ROOT, 'jobs', shown.job, 'board-shown'), { recursive: true, force: true }); shown = null; }
  return !!(shown && (drafting() || !s.drafted));
}
function keepShown(s) {
  shown = null; if (!s.job) return;
  try {
    const jd = join(ROOT, 'jobs', s.job), from = join(jd, 'build', 'storyboard'), to = join(jd, 'board-shown', 'storyboard');
    PINS.follow(jd); // hand changes saved on this cut before it is replaced
    const b = storyPayload(s); if (!b || !b.ready) return;
    rmSync(join(jd, 'board-shown'), { recursive: true, force: true }); if (existsSync(from)) cpSync(from, to, { recursive: true });
    const payload = JSON.parse(JSON.stringify(b).split(`jobs/${s.job}/build/storyboard/`).join(`jobs/${s.job}/board-shown/storyboard/`));
    shown = { job: s.job, payload, cut: CE.cutSig(jd), tl: PINS.said(join(jd, 'build')), at: Date.now() };
  } catch (e) { console.error('the board kept during the draft: ' + e.message); shown = null; }
}
const shownOpts = () => ({ cut: shown.cut, tl: shown.tl });
function shownPayload(s) {
  const b = shown.payload, pv = pinView(s.job, b, shownOpts());
  return { ...b, kept: { since: shown.at, drafting: drafting() }, pins: pv.pins, cards: b.cards.map((c, i) => ({ ...c, pin: pv.cards[i] })) };
}
function startDraft(d, done) {
  if (gated()) { const current = C.load(); BEATS.automatic(current, beatsNow(current)); }
  const sl = d.styleLook;
  const tk = runTask('draft', () => d.steps, async out => { const r = await done(out), st = C.load();
    // hand changes made on the kept board while it ran: they follow their words onto the new cut and are drawn now
    if (st.job) { try { const lg = PINS.applyToBuild(join(ROOT, 'jobs', st.job, 'build')); if (lg.length) NOTES.log(st.job, { kind: 'pins', text: lg.join('; ') }); } catch (e) { console.error('hand changes after the draft: ' + e.message); } }
    if (st.drafted && st.job) { shown = null; rmSync(join(ROOT, 'jobs', st.job, 'board-shown'), { recursive: true, force: true }); } // the new board is up: its copy goes
    if (st.job) {
      laneNow(st,true);
      if (gated() && !NOTES.read(st.job).plan?.beats?.length) BEATS.automatic(st,beatsNow(st));
      r.books = gated() ? reviseDraft(st) : BookGates.reviewJob(st.job);
      const note = gated() && !r.books.pass && r.books.report;
      if (note) update(x=>C.applyPatch(x,{reply:note,from:'studio',kind:'action'}));
    }
    if (st.job) NOTES.log(st.job, { kind: 'draft', text: `Draft made from ${d.from === 'pieces' ? 'the picked lines' : 'the whole take'}. ${RFX.warnings(st).join('; ')}`.trim() }); update(x => { const n = DA.note(x, boardNow(x)); if (n) C.applyPatch(x, { reply: n, from: 'studio', kind: 'action' }); const sb = DL.ended(x); if (sb) C.applyPatch(x, { reply: sb, from: 'studio', kind: 'action' }); }); /* pauses of a second or more, and the offer to trim them; the storyboard they asked to see (kit/studio/draft-loop.mjs) */ return r; }); // first: it refuses while something else runs, and a refused draft changes nothing
  keepShown(C.load()); // before drafted goes: the board on screen now
  update(st => { st.lockedAtDraft = d.lockString || ''; st.drafted = null; if (sl && sl.clear) st.styleLook = null; C.dropAutoIdeas(st); /* ideas we made for the older draft go: their search words came from its cut */ });
  writePlanFile(C.load());
  if (sl && sl.note) { tk.lines.push(sl.note); send('log', { id: tk.id, line: sl.note }); }
  // chosen effects Studio cannot draw are in the task's notes, all of it, and in the chat in one plain line when it is something new
  tk.notes.push(...RFX.warnings(C.load())); update(st => { const x = CN.effects(st, RFX.leftOut(st), ((st.reference || {}).effectAsk || {}).items); if (x) C.applyPatch(st, { reply: x, from: 'assistant', kind: 'action' }); });
  return tk;
}
// the builder plan beside the draft, for the agent and the plan check (docs/specs/studio-builder.md section 10)
function writePlanFile(s) {
  if (!s.job) return;
  // no plan any more: its file goes too, so nothing reads an old one (the repo step then takes its inserts out)
  if (!s.videoPlan) { try { rmSync(join(ROOT, 'jobs', s.job, 'build', 'video-plan.json'), { force: true }); } catch {} return; }
  try { const d = join(ROOT, 'jobs', s.job, 'build'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'video-plan.json'), JSON.stringify(planOf(s, C.catalog()), null, 1)); } catch (e) { console.error(e.message); }
}
const renderChecks = { needFor, checkTranscript: txGateErr, syncLane: laneNow };
// the effects the last pass of a render puts on the picture: { fx, pinned }. fx is null when there are none
const effectsAhead = (s, comp) => renderEffects(s, comp, env().effectsReady, readChoices);
function renderSteps(s, memory) {
  if (!gated()) laneNow(s);
  writeLookChoices(s); NAMES.save(s);
  const comp = C.compose(s, { refPack: refPackName(s) });
  const args = ['--rebuild', '--name', s.job, '--json', ...(gated() ? ['--studio-book-gate'] : [])], EF = C.effortOf(s);
  const mask = memory === 'light' ? 'mediapipe' : EF.mask;
  if (mask) args.push('--mask', mask);
  // a reel with spoken effects opens on its own intro title: no glitch hit on frame 0 (kit/reel.cjs --no-open-glitch)
  try { const sp = JSON.parse(readFileSync(join(ROOT, 'jobs', s.job, 'spoken-fx.json'), 'utf8')); if ((sp.effects || []).length || sp.intro) args.push('--no-open-glitch', '--no-vignette'); } catch {}
  if (comp.lockString && comp.lockString !== s.lockedAtDraft) args.push('--lock', comp.lockString);
  if (C.MOTIONS.includes(s.pace && s.pace.motion)) args.push('--motion', s.pace.motion);
  { const c = C.titleColors(s.reference); if (c) args.push('--title-colors', c); } // colours switched after the draft
  { const r = FMT.rolesArg(s, true); if (r) args.push('--title-roles', r); }
  { let off = false; try { off = JSON.parse(readFileSync(join(ROOT, 'jobs', s.job, 'build', 'cut.json'), 'utf8')).sfxClicks === false; } catch {}
    if (s.sound.sfx === 'cuts') args.push('--sfx', 'cuts'); else if (off && s.sound.sfx === 'on') args.push('--sfx', 'on'); }
  if (s.fontRoles || FMT.pairOf(s)) args.push('--font-roles', C.fontRolesArg(s)); // fonts per title role, also when they were changed after the draft
  if (s.keyWords) args.push('--key-words', s.keyWords); // a key words change after the draft reaches the render
  if (s.transitionsWhen) args.push('--transitions-when', s.transitionsWhen); // and a transition timing change
  if (s.finishWhen) { args.push('--finish-when', s.finishWhen); // and where filters show, with which filters said outright
    if (s.finishWhen !== 'none') args.push('--finish-ids', ((s.picks.finish && s.picks.finish.allow) || []).join(',') || 'none'); }
  { const ex = SIZES.exportArg(s); if (ex) args.push('--export', ex); }
  args.push(...C.safeArgs(s), ...C.serifArgs(s)); // and the app it is posted on, when that was picked after the draft (kit/safe-areas), and the serifs on an I
  args.push(...C.boostArgs(s)); // boost off reaches the render, not only the draft
  args.push(...GA.args(s)); // and a grade asked darker or stronger after the draft (set_grade), tuned again on the render
  // the b-roll lane goes into cut.json first (kit/studio/broll-run.mjs), with credits.txt for the clips it uses
  const bp = BRL.plan(s), steps = [];
  if (bp) { const f = join('jobs', s.job, 'broll.json'); writeFileSync(join(ROOT, f), JSON.stringify(bp, null, 1)); steps.push(['kit/studio/broll-run.mjs', ['apply', '--name', s.job, '--plan', f]]); }
  // Explicit repository media follow the selected B-roll lane.
  const hasRepo = () => { try { const c = JSON.parse(readFileSync(join(ROOT, 'jobs', s.job, 'build', 'cut.json'), 'utf8')); return (c.inserts || []).some(x => x.repo) || !!c.repoTakeovers; } catch { return false; } };
  if (gated() && (s.videoPlan || hasRepo())) { writePlanFile(s); steps.push(repoStep(s)); }
  const reel = [process.env.STUDIO_REEL || 'kit/reel.cjs', args, { STUDIO_DRAFT_KEY: draftKey(s), STUDIO_FOOTAGE_KEY: C.footageKey(s), REEL_EFFORT: EF.id }];
  if (memory === 'front') args.push('--no-mask');
  if (memory === 'anyway') reel[2].MASK_FORCE = '1';
  steps.push(reel);
  const { fx, pinned } = effectsAhead(s, comp);
  if (!gated() && pinned.length && !fx) throw Object.assign(new Error('The storyboard uses presenter effects. Enable the effects renderer in Setup to draw them.'),{code:503});
  if (fx && fx.plan.effects.length) { const p = join('jobs', s.job, 'fx.json'); writeFileSync(join(ROOT, p), JSON.stringify(fx.plan, null, 2)); steps.push(['kit/fx.cjs', ['--name', s.job, '--plan', p, ...(mask === 'mediapipe' ? ['--mask', mask] : [])], { REEL_EFFORT: EF.id }]); } // Quick and the light-memory choice keep the effects on MediaPipe; otherwise fx.cjs takes the job's mask, or the best one on the cloud GPU
  // effects placed where their names are said (set_spoken_effects): onto the reel, after the effects pass if there is one
  try { if (JSON.parse(readFileSync(join(ROOT, 'jobs', s.job, 'spoken-fx.json'), 'utf8')).effects.length) steps.push(['kit/spoken-fx.cjs', ['--name', s.job]]); } catch {}
  if (gated() && judges()) steps.push(['kit/studio/judge.mjs', ['--name', s.job, '--on', 'render']]); // the numbers on the finished reel
  if (gated() && judges()) steps.push(['kit/plan-fidelity/refix.mjs', ['--name', s.job, '--steps', JSON.stringify(steps.slice(steps.indexOf(reel)))]]); // a drift of the plan on the render's own frames that Studio can put right: once more, before it is handed over
  return { steps, fx, effects: [...new Set([...pinned.map(p => p.fx), ...comp.effects])] };
}
// every render and quick render is judged right away (kit/studio/judge.mjs); not with a stand-in engine (the tests) or when it is turned off
const judges = () => !process.env.STUDIO_REEL && process.env.STUDIO_JUDGE !== 'off';
const judgedNote = (s, file) => { const x = judges() && file && CN.checked(file, JUDGE.labelOf(s, file)); if (x) update(st => { C.applyPatch(st, { reply: x, from: 'studio', kind: 'action' }); }); };
const choicesPath = s => join(ROOT, 'jobs', s.job || '-', 'choices.json');
// ---------- review: what to swap, the clean-up pass, comments on the preview (kit/studio/review.mjs) ----------
let swapCache = { key: '', val: null };
function swapOf(s) {
  const r = s.reference; if (!r || !r.extracted || !r.out) return null;
  const f = join(ROOT, r.out, 'Reel.md'); let key;
  try { key = f + statSync(f).mtimeMs; } catch { return null; }
  if (swapCache.key !== key) { try { swapCache = { key, val: RV.swapList(f, C.catalog()) }; } catch (e) { swapCache = { key, val: { error: e.message, parts: [] } }; } }
  return swapCache.val;
}
// the clip.py folder the draft used: the session's clips folder, or the job's own clips/
const clipsDirOf = s => s.clips ? resolve(ROOT, s.clips) : join(ROOT, 'jobs', s.job || '-', 'clips');
const clipsJsonPath = s => join(clipsDirOf(s), 'clips.json');
const cleanupFile = s => join('jobs', s.job, 'cleanup.json');
// the clean-up plan the next draft uses: only while it is on and the footage is the footage it was made from
function cleanupFor(s) {
  const c = s.cleanup;
  if (!s.job || !c || !c.on || c.footage !== C.footageKey(s) || !existsSync(clipsJsonPath(s)) || !existsSync(join(ROOT, cleanupFile(s)))) return null;
  return cleanupFile(s);
}
function cleanupView(s, silence) {
  let cj; try { cj = JSON.parse(readFileSync(clipsJsonPath(s), 'utf8')); } catch { return { ready: false, items: [] }; }
  const c = s.cleanup || {}, sil = +(silence || c.silence || 0.7);
  const items = RV.cleanup(cj, { silence: sil }), dec = c.decisions || {};
  for (const it of items) if (dec[it.id] !== undefined) it.remove = !!dec[it.id];
  const rel = relOf(join(clipsDirOf(s), 'x')).replace(/\/x$/, ''), served = rel.startsWith('jobs/') || rel.startsWith('inbox/studio/');
  const clips = Object.fromEntries((cj.clips || []).map(x => [x.id, { file: served ? `${rel}/${basename(x.file)}` : null, dur: +x.dur, status: x.status, text: x.text }]));
  return { ready: true, silence: sil, items, clips, on: !!cleanupFor(s), stale: !!(c.on && c.footage !== C.footageKey(s)), plan: RV.plan(items, {}, cj) };
}
const readChoices = s => { try { return JSON.parse(readFileSync(choicesPath(s), 'utf8')); } catch { return null; } };
function receiptOf(s, ch) {
  const r = RV.receipt(ch); if (!r) return null;
  let pl = null;
  if (cleanupFor(s)) try { pl = JSON.parse(readFileSync(join(ROOT, cleanupFile(s)), 'utf8')); } catch {}
  if (pl) { const n = Object.values(pl.cuts || {}).reduce((a, l) => a + l.length, 0); r.sections.splice(1, 0, { h: 'Clean-up', rows: [{ at: null, what: `${n} cut${n === 1 ? '' : 's'} inside clips, ${pl.saved} s out${pl.keep.length ? `, ${pl.keep.length} retake${pl.keep.length === 1 ? '' : 's'} kept` : ''}`, why: 'your clean-up review' }] }); r.text += `\n\nClean-up\n- ${n} cuts inside clips, ${pl.saved} s out. Why: your clean-up review.`; }
  return r;
}

// ---------- the Cut step: footage player media, the Output choice, candidates, batch render (kit/studio/cut.mjs) ----------
const okFootage = (s, rel) => typeof rel === 'string' && s.footage.includes(rel) && existsSync(join(ROOT, rel));
// the length from ffprobe, or from the transcript when there is no ffprobe (its words end near the end)
const durOf = rel => { try { const d = MEDIA.probe(rel).duration; if (d) return d; } catch {} const t = MEDIA.partial(rel); return (t && (t.duration || (t.words && t.words.length && t.words[t.words.length - 1][1]))) || 0; };
function cutSource(s, rel) {
  if (rel && okFootage(s, rel)) return rel;
  if (s.cut && okFootage(s, s.cut.source)) return s.cut.source;
  let best = null, bd = -1; for (const f of s.footage) { if (!existsSync(join(ROOT, f))) continue; const d = durOf(f); if (d > bd) { bd = d; best = f; } }
  return best;
}
function outputOf(s) { if (s.output && s.output.auto === false) return { ...CUT.defaultOutput(), ...s.output }; const src = cutSource(s); return CUT.defaultsFor(src ? durOf(src) : 0); }
const subJob = (job, id) => `${String(job).slice(0, 48 - id.length)}-${id}`;
function cutView(s) {
  const src = cutSource(s), o = outputOf(s), secs = src ? durOf(src) : 0, c = s.cut && s.cut.source === src ? s.cut : null;
  const saved = src ? (s.tx || {})[src] : null, counted = src && (!saved || (saved.status === 'ready' && saved.words == null)) ? MEDIA.transcript(src) : null; // a ready tx saved before 1.32.1 has no word count
  const tx = counted ? { status: 'ready', words: (counted.words || []).length } : saved || null; // words: 0 is a take we could not hear (Cut says so)
  const cands = c ? (c.candidates || []).slice().sort((a, b) => a.order - b.order).map(x => ({ ...x, job: s.job ? subJob(s.job, x.id) : null, outputs: s.job ? C.outputsOf({ job: subJob(s.job, x.id) }) : [], file: s.job && existsSync(join(ROOT, `inbox/studio/${s.job}/cuts/${x.id}.mp4`)) ? `inbox/studio/${s.job}/cuts/${x.id}.mp4` : null })) : [];
  const formats = Object.fromEntries(Object.entries(CUT.FORMATS).map(([k, f]) => [k, { label: f.label, sub: f.sub, aspect: f.aspect, lengths: Object.fromEntries(CUT.LENGTHS.map(l => [l, CUT.lengthLabel(k, l)])) }]));
  return { formats, footage: s.footage.filter(f => existsSync(join(ROOT, f))).map(f => ({ path: f, seconds: durOf(f) })), source: src, seconds: secs, output: o, summary: CUT.summary(o, secs, c && c.summary === CUT.summary(o, secs) ? ((cands.find(x => x.kind === 'full') || {}).seconds) || 0 : 0), candidates: cands, scoredBy: c ? c.scoredBy : null, pending: c ? c.pending || null : null, outputOf: c ? c.summary : null, tx };
}
function txProgress(rel, st) { update(x => { x.tx = x.tx || {}; x.tx[rel] = { ...(x.tx[rel] || {}), ...st }; }); }
// everyone who asks for a take's words while they are being read hears when the one read ends: file -> [[then, fail]]
const txWaiters = new Map();
const NO_WORDS = 'We could not read the words of your take, so this draft uses the whole take.';
// forget reads that were running or waiting, so they are started again (the transcriber picks up from its saved parts)
const unread = st => { for (const [k, x] of Object.entries(st.tx || {})) if (x && (x.status === 'running' || x.status === 'queued')) delete st.tx[k]; };
function startTranscribe(rel, then, fail) {
  if (MEDIA.transcript(rel)) { if (then) then(); return { status: 'ready' }; }
  if (!txWaiters.has(rel)) txWaiters.set(rel, []);
  txWaiters.get(rel).push([then, fail]);
  if (MEDIA.transcribing(rel)) return { status: 'running' };
  txProgress(rel, { status: 'running', done: 0, total: null, error: null, startedAt: Date.now() });
  return MEDIA.transcribe(rel, {
    onProgress: (done, total) => txProgress(rel, { status: 'running', done, total }),
    onDone: err => {
      txProgress(rel, err ? { status: 'failed', error: err.message, fix: err.fix || null } : { status: 'ready', error: null, words: ((MEDIA.transcript(rel) || {}).words || []).length });
      const w = txWaiters.get(rel) || []; txWaiters.delete(rel);
      for (const [ok, bad] of w) { const fn = err ? bad : ok; if (fn) try { fn(err); } catch (e) { console.error(e.message); } }
      // the read failed: a waiting draft goes ahead with the whole take and Review says why, it is never dropped
      if (err && rel === cutSource(C.load())) draftIfWaiting(NO_WORDS);
      setImmediate(readOnLand);
    },
  });
}
// ---------- read the words as soon as footage lands ----------
// Nobody has to press Find the clips: the take's words are read in the background, one take at a time, after a running
// draft or render and while a reference is read, and then our suggested clips are found (the local rules, what Find the clips makes),
// so the reel defaults to them and not to the whole take. Not for footage that is already trimmed. With several takes
// we read the words and leave the clips to you, because clips come from one take and the draft uses every take.
// STUDIO_AUTOREAD=0 switches it off; the tests that stand in for the reel but not for Whisper never start a real read.
const AUTOREAD = process.env.STUDIO_AUTOREAD ? process.env.STUDIO_AUTOREAD !== '0' : !(process.env.STUDIO_REEL && !process.env.STUDIO_TX);
// the one take we find clips for by ourselves, or null: a single take that is not trimmed, not drafted, not set to
// draft from the whole take, and whose clips are not found yet
function autoTake(s) {
  if (!gated()) return null;
  if (!AUTOREAD || s.asIs || s.clips || s.drafted || s.footage.length !== 1 || (s.finish && s.finish.from === 'take')) return null;
  const rel = cutSource(s), c = rel && s.cut && s.cut.source === rel ? s.cut : null;
  return rel && (!c || c.pending === 'transcript') ? rel : null;
}
const autoCut = rel => findCuts(rel, 'rules')
  // a second take that landed while the clips were being found: they are from one take, so they go
  .then(() => { if (C.load().footage.length !== 1) update(x => { if (x.cut && x.cut.source === rel) x.cut = null; }); })
  // the clips could not be found: a waiting draft goes ahead with the whole take and says so, it never hangs
  .catch(e => { console.error(e.message); update(x => { if (x.cut && x.cut.source === rel && x.cut.pending === 'transcript') x.cut.pending = null; }); draftIfWaiting(NO_WORDS); });
// "My clips are already trimmed" after we found clips: ours go, so the draft uses your files whole. Clips you made,
// trimmed, kept or dropped stay, and so do clips your agent or a model picked.
const oursUntouched = c => !!c && !c.picked && (!c.scoredBy || c.scoredBy === 'rules') && !(c.candidates || []).some(y => y.by === 'you' || y.trimmed);
function readOnLand({ now = false } = {}) {
  if (!AUTOREAD) return;
  let s = C.load();
  // already trimmed: nothing is read, so a read that was waiting its turn is forgotten too
  if ((s.asIs || s.clips) && (oursUntouched(s.cut) || Object.values(s.tx || {}).some(x => x && x.status === 'queued')))
    s = update(x => { if (oursUntouched(x.cut)) x.cut = null; for (const [k, v] of Object.entries(x.tx || {})) if (v && v.status === 'queued') delete x.tx[k]; });
  // a draft that waited for words it no longer needs (the footage changed) starts now
  if (s.draftWaiting && !wordsPending(s)) return draftIfWaiting();
  // a video opened again with its draft keeps what it was drafted from: nothing is read or found behind your back
  const src = s.asIs || s.clips || s.drafted ? null : cutSource(s); if (!src || MEDIA.transcribing()) return;
  if (autoTake(s) === src && MEDIA.transcript(src) && !finding.has(src)) autoCut(src);
  // every take is read, one at a time, the take the clips come from first (kit/studio/tx-queue.mjs)
  const done = f => !!MEDIA.transcript(f) || ((s.tx || {})[f] || {}).status === 'failed', takes = s.footage.filter(f => existsSync(join(ROOT, f))), rel = TXQ.next(takes, src, done); if (!rel) return;
  const auto = autoTake(s) === rel, queue = but => { for (const f of TXQ.waiting(takes, but, done)) if (((s.tx || {})[f] || {}).status !== 'queued') txProgress(f, { status: 'queued' }); };
  // behind a draft or a render (unless a draft is waiting for the words); not behind a reference being read: the person checks their words first (lap1 waited 10 min)
  if (!now && !s.draftWaiting && task && task.status === 'running') return queue(null);
  queue(rel);
  if (auto && !(s.cut && s.cut.source === rel)) update(x => { x.cut = { source: rel, candidates: [], scoredBy: null, pending: 'transcript' }; });
  startTranscribe(rel); // when it ends, startTranscribe comes back here and the clips are found
}
// true while the one take's words are still being read or its clips are not found yet: a draft made now would use the
// whole take without saying so, so it waits (draftWaiting) and starts by itself when the clips are there
const wordsPending = s => { const rel = autoTake(s); return !!rel && ((s.tx || {})[rel] || {}).status !== 'failed'; };
// note: why the draft uses the whole take after all, one plain line for Review
function draftIfWaiting(note) { const w = C.load().draftWaiting; if (!w) return; update(x => { delete x.draftWaiting; if (note) x.draftNote = note; }); if (w === 'agent' && DL.held(C.load())) return; try { beginDraft(undefined, undefined, w === 'auto'); } catch (e) { console.error('the waiting draft did not start: ' + e.message); } }
function beginDraft(s = C.load(), d = draftSteps(s), auto = false) {
  startDraft(d, () => { update(st => { st.drafted = { key: d.key, from: d.from, pieces: d.pieces || 0, ...(d.style ? {style:d.style} : {}), at: Date.now() }; delete st.draftStale; }); if (gated()) { BRL.autoPick(s.job); BD.checkDraft(s.job); } return { choices: !!readChoices(C.load()), note: DRAFT_DONE, from: d.from }; }).auto = auto;
  return d;
}
const wordsOf = rel => { const t = MEDIA.transcript(rel); return t ? t.words : null; };
// cut points on the audio: every start and end moves to the quiet next to its words (kit/studio/cut.mjs snapRanges)
const energyOf = rel => MEDIA.energy(rel).catch(() => null);
const snapOne = (c, words, env, dur) => (env ? CUT.snapCandidate(c, words || [], env, dur) : c);
const CTA_LINE = 'Pick the cuts';
// what we recommend changed (the point, a line's group on Best lines): the suggested clips are found again, keeping
// what you kept or dropped. Only the rules' own clips; clips your agent or a model picked stay. src: only for this take
async function refindCuts(s, src) {
  const c = s.cut; if (!(c && c.source && (!src || c.source === src) && c.scoredBy === 'rules' && !c.pending && (c.candidates || []).length && MEDIA.transcript(c.source))) return false;
  try { await findCuts(c.source, 'rules', { keepPicks: true }); } catch (e) { console.error(e.message); }
  return true;
}
const finding = new Set(); // takes whose clips are being found right now
async function findCuts(rel, ...a) { finding.add(rel); try { return await findCutsNow(rel, ...a); } finally { finding.delete(rel); } }
async function findCutsNow(rel, scorer = 'auto', { keepPicks = false } = {}) {
  const s = C.load(), o = outputOf(s), words = wordsOf(rel); if (!words) throw Object.assign(new Error('transcribe the footage first'), { code: 400 });
  const env = await energyOf(rel), cands = CUT.candidates(words, o, { duration: durOf(rel), point: s.point, cats: piecesState(s, rel).cats }).map(c => snapOne(c, words, env, durOf(rel)));
  // finding again after the point changed (keepPicks): what you kept or dropped stays, and so do the clips you added
  if (keepPicks && s.cut && s.cut.source === rel) { const was = Object.fromEntries((s.cut.candidates || []).map(c => [c.id, c]));
    // (the ids are positions, so a pick is carried only onto a clip that still covers the same stretch of the take)
    const len = c => (c.ranges || []).reduce((n, [x, y]) => n + (y - x), 0), shared = (p, q) => (p.ranges || []).reduce((n, [a, b]) => n + (q.ranges || []).reduce((m, [x, y]) => m + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0), 0);
    for (const c of cands) { const w = was[c.id]; if (w && w.by !== 'you' && shared(c, w) >= 0.5 * Math.min(len(c), len(w))) c.keep = w.keep; }
    for (const c of (s.cut.candidates || []).filter(c => c.by === 'you')) cands.push({ ...c, order: cands.length }); }
  const summary = CUT.summary(o, durOf(rel)), st = S.load(), a = CH.presence();
  const who = scorer !== 'auto' ? scorer : st.chat.backend === 'agent' && a.connected ? 'agent' : LLM.provider(KEYS.envWithKeys(), st.chat) ? 'model' : 'rules';
  update(x => { x.cut = { source: rel, summary, candidates: cands, scoredBy: 'rules', pending: who === 'rules' ? null : who, at: Date.now(), ...(keepPicks && x.cut && x.cut.picked ? { picked: true } : {}) }; });
  if (who === 'agent') {
    const line = `${CTA_LINE} for "${summary}": ${cands.length} candidates from the rules are on the Cut step. Read them and the transcript with get_cuts, then send your picks with set_cuts (time ranges in seconds, a 0 to 100 score and a short reason each). ${o.goal === 'ad' ? 'It is an ad: hook in the first 1 to 2 s, tight pacing, a clear call to action at the end, no long intro.' : 'It is organic: story pacing, a strong first line, short clips that loop back to the start.'}${s.point ? ' ' + pointLine(s.point) : ''}`;
    update(x => { C.applyPatch(x, { say: line, from: 'ui', toAgent: true, attach: { kind: 'cut', source: rel } }); });
  } else if (who === 'model') {
    LLM.complete('You score cuts of a talking-head video. Reply with JSON only.', CUT.scorePrompt(cands, o, s.point), KEYS.envWithKeys(), st.chat, { maxTokens: 1500 })
      .then(r => { const re = CUT.applyScores(cands, r.text); update(x => { if (!x.cut || x.cut.source !== rel) return; if (re) { x.cut.candidates = re.map(c => ({ ...c, keep: (x.cut.candidates.find(y => y.id === c.id) || c).keep })); x.cut.scoredBy = r.model || r.provider; } x.cut.pending = null; if (!re) x.cut.note = 'The model reply had no scores, so the rules scores stay.'; }); })
      .catch(e => update(x => { if (x.cut && x.cut.source === rel) { x.cut.pending = null; x.cut.note = `The model failed (${LLM.why(e)}), so the rules scores stay.`; } }));
  }
  draftIfWaiting();
  return who;
}
async function previewOf(s, rel) {
  let comp = { args: [] }; try { comp = C.compose(s, { refPack: refPackName(s) }); } catch {}
  const pace = pacingFor({ output: outputOf(s) }, comp);
  const words = wordsOf(rel) || [], dur = durOf(rel), env = words.length ? await energyOf(rel) : null, clips = {};
  const put = (id, ranges) => { const R = CUT.renderRanges({ ranges }); if (R.length) clips[id] = PACING.playSpans(R, words, env, pace.maxPause, dur); };
  const c = s.cut && s.cut.source === rel ? s.cut : null;
  for (const x of (c && c.candidates) || []) put(x.id, x.ranges);
  const L = words.length ? await linesOf(rel) : null;
  if (L) {
    const ps = piecesState(s, rel), P = ps.ids && ps.ids.length ? piecesOf(s, rel) : null;
    if (P && P.combo.ids.length) put('own', PIECES.comboRanges(P.combo.ids, P.pieces).flatMap(x => x.ranges));
    for (const b of linesState(s, rel).bites) put(b.id, CUT.biteRanges(b.lines, L));
  }
  return { source: rel, pacing: pace.id, maxPause: pace.maxPause, options: PACING.PACING.map(({ id, label, says }) => ({ id, label, says })), audio: !!env, clips };
}
async function editCut(b) {
  const c0 = C.load().cut, env = c0 && b.snap !== false && (b.add || b.ranges) ? await energyOf(c0.source) : null;
  return update(x => {
    const c = x.cut; if (!c) throw Object.assign(new Error('find the clips first (Find the clips on the Cut step, or get_cuts find true)'), { code: 400 });
    const dur = durOf(c.source), list = c.candidates;
    if (b.add) {
      const ranges = CUT.cleanRanges(b.add.ranges, dur), kind = ['full', 'part', 'clip', 'ad'].includes(b.add.kind) ? b.add.kind : 'clip';
      const n = 1 + list.filter(y => /^m\d+$/.test(y.id)).length, words = wordsOf(c.source) || [];
      list.push(snapOne({ id: 'm' + n, kind, label: b.add.label ? String(b.add.label).slice(0, 60) : `Your ${kind === 'clip' ? 'clip' : kind} ${n}`, ranges, seconds: CUT.lengthOf({ ranges }), score: null, reason: 'Added by you', text: CUT.textIn(words, ranges), keep: true, order: list.length, by: 'you' }, words, env, dur));
      return;
    }
    const k = list.findIndex(y => y.id === b.id); if (k < 0) throw Object.assign(new Error(`no candidate ${b.id}`), { code: 404 });
    const it = list[k];
    if (b.ranges) {
      const w = wordsOf(c.source) || []; it.ranges = CUT.cleanRanges(b.ranges, dur); delete it.cuts; it.snapped = false;
      Object.assign(it, snapOne(it, w, env, dur)); it.seconds = CUT.lengthOf(it); it.text = CUT.textIn(w, it.ranges) || it.text; it.trimmed = true;
    }
    if (b.keep !== undefined) { it.keep = !!b.keep; c.picked = true; } // picked: you chose, so these clips are yours now
    if (b.remove) list.splice(k, 1);
    if (b.move) { const ord = list.slice().sort((p, q) => p.order - q.order), i = ord.indexOf(it), j = Math.max(0, Math.min(ord.length - 1, i + (b.move > 0 ? 1 : -1))); ord.splice(i, 1); ord.splice(j, 0, it); ord.forEach((y, n) => { y.order = n; }); }
  });
}
// the agent's picks (MCP set_cuts): replace the candidates, scored by the agent
async function setCuts(b) {
  const s = C.load(), rel = cutSource(s, b.source); if (!rel) throw Object.assign(new Error('add footage first'), { code: 400 });
  const env = b.snap === false ? null : await energyOf(rel);
  if (!Array.isArray(b.candidates) || !b.candidates.length) throw Object.assign(new Error('candidates: [{ kind, ranges: [[start, end]], score, reason }]'), { code: 400 });
  const dur = durOf(rel), words = wordsOf(rel) || [], n = {};
  const list = b.candidates.slice(0, 40).map((x, k) => {
    const kind = ['full', 'part', 'clip', 'ad'].includes(x.kind) ? x.kind : 'clip'; n[kind] = (n[kind] || 0) + 1;
    const ranges = CUT.cleanRanges(x.ranges || (x.start != null ? [[x.start, x.end]] : null), dur);
    const id = kind === 'full' && n.full === 1 ? 'full' : { full: 'f', part: 'p', clip: 'c', ad: 'ad' }[kind] + n[kind];
    return { id, kind, label: String(x.label || (kind === 'part' ? `Part ${n[kind]}` : kind === 'clip' ? `Clip ${n[kind]}` : kind === 'ad' ? `Ad cut ${n[kind]}` : 'Full edit')).slice(0, 60), ranges, seconds: CUT.lengthOf({ ranges }),
      score: x.score == null ? null : Math.max(0, Math.min(100, Math.round(+x.score))), reason: String(x.reason || '').replace(/\u2014/g, ', ').slice(0, 200), text: CUT.textIn(words, ranges), keep: x.keep !== false, order: k };
  }).map(c => snapOne(c, words, env, dur));
  const by = CH.prettyName(String(b.by || CH.presence().client || 'your agent'));
  return update(x => { x.cut = { source: rel, summary: CUT.summary(outputOf(x), dur), candidates: list, scoredBy: by, pending: null, at: Date.now() }; C.applyPatch(x, { reply: `I picked ${list.length} clip${list.length > 1 ? 's' : ''} on the Cut step.`, from: 'assistant', kind: 'action' }); });
}
// ---------- the Lines view: a long take as lines, keep or retake, grouped into named bites (kit/studio/cut.mjs lines) ----------
const LINES = new Map(); // source -> { key, lines }, the snapped lines of a transcript
async function linesOf(rel) {
  const t = MEDIA.transcript(rel); if (!t) return null;
  const key = `${t.words.length}:${t.words.length ? t.words[t.words.length - 1][1] : 0}`, hit = LINES.get(rel); if (hit && hit.key === key) return hit.lines;
  const L = CUT.lines(t.words, await energyOf(rel), durOf(rel)); LINES.set(rel, { key, lines: L }); return L;
}
const linesState = (s, rel) => ((s.lines || {})[rel]) || { keep: {}, bites: [], seq: 0, by: null };
const biteOut = (s, rel, b, L) => { const ranges = CUT.biteRanges(b.lines, L); const by = Object.fromEntries(L.map(l => [l.id, l]));
  return { ...b, lines: b.lines.filter(id => by[id]), ranges, seconds: +ranges.reduce((a, [x, y]) => a + y - x, 0).toFixed(2), text: b.lines.map(id => by[id] && by[id].text).filter(Boolean).join(' ').slice(0, 220),
    job: s.job ? subJob(s.job, b.id) : null, outputs: s.job ? C.outputsOf({ job: subJob(s.job, b.id) }) : [], file: s.job && existsSync(join(ROOT, `inbox/studio/${s.job}/cuts/${b.id}.mp4`)) ? `inbox/studio/${s.job}/cuts/${b.id}.mp4` : null }; };
async function linesView(s, path) {
  const rel = cutSource(s, path); if (!rel) return { source: null, lines: null, bites: [] };
  const L = await linesOf(rel), ls = linesState(s, rel), tx = (s.tx || {})[rel] || (L ? { status: 'ready' } : null);
  if (!L) return { source: rel, seconds: durOf(rel), tx, lines: null, bites: [] };
  const lines = L.map(l => ({ ...l, keep: CUT.keepOf(l, ls.keep) })), take = CUT.cleanTake(L, ls.keep);
  return { source: rel, seconds: durOf(rel), tx, lines, bites: ls.bites.map(b => biteOut(s, rel, b, L)), by: ls.by,
    cleanTake: { lines: take.length, seconds: +CUT.biteRanges(take, L).reduce((a, [x, y]) => a + y - x, 0).toFixed(2) }, kept: lines.filter(l => l.keep).length };
}
const bad = m => Object.assign(new Error(m), { code: 400 });
// keep or retake per line, and the bites: add, update (name, lines in order), remove, move, the clean take, or set them all (the agent)
async function editLines(b) {
  const s0 = C.load(), rel = cutSource(s0, b.path || b.source); if (!rel) throw bad('add footage first');
  const L = await linesOf(rel); if (!L) throw bad('we need the words of the take first (open the Cut step, or get_cuts find true)');
  const ids = new Set(L.map(l => l.id)), idOf = v => (typeof v === 'number' || /^\d+$/.test(String(v)) ? 'l' + (+v) : String(v));
  const lineList = v => { if (!Array.isArray(v) || !v.length) throw bad('lines: [line ids or numbers], in the order you want them'); const out = v.map(idOf); const miss = out.filter(x => !ids.has(x)); if (miss.length) throw bad(`no line ${miss.join(', ')}`); return [...new Set(out)]; };
  const by = b.by ? CH.prettyName(String(b.by)) : null;
  let note = null;
  const s = update(x => {
    x.lines = x.lines || {}; const ls = x.lines[rel] = linesState(x, rel);
    if (b.keep && typeof b.keep === 'object') for (const [k, v] of Object.entries(b.keep)) { const id = idOf(k); if (!ids.has(id)) throw bad(`no line ${k}`); ls.keep[id] = !!v; }
    const name = (v, d) => String(v || d).replace(/\u2014/g, ', ').slice(0, 60);
    if (b.action === 'add') { ls.seq++; ls.bites.push({ id: 'b' + ls.seq, name: name(b.name, `Clip ${ls.seq}`), lines: lineList(b.lines), by: by || 'you', kind: 'clip' }); }
    else if (b.action === 'clean') { const take = CUT.cleanTake(L, ls.keep); if (!take.length) throw bad('keep at least one line');
      const it = { id: 'take', name: 'Clean take', lines: take, by: by || 'you', kind: 'full' }, k = ls.bites.findIndex(y => y.id === 'take'); if (k >= 0) ls.bites[k] = it; else ls.bites.unshift(it); }
    else if (b.action === 'set') { if (!Array.isArray(b.bites)) throw bad('bites: [{ name, lines: [line numbers in order] }]');
      const keepTake = ls.bites.filter(y => y.id === 'take' && b.replace === false);
      const fresh = b.bites.slice(0, 30).map(y => { ls.seq++; return { id: 'b' + ls.seq, name: name(y.name, `Clip ${ls.seq}`), lines: lineList(y.lines), by: by || 'your agent', kind: 'clip', reason: y.reason ? String(y.reason).replace(/\u2014/g, ', ').slice(0, 160) : null }; });
      ls.bites = b.replace === false ? ls.bites.concat(fresh) : keepTake.concat(fresh); ls.by = by;
      if (b.clean) { const take = CUT.cleanTake(L, ls.keep); if (take.length) { ls.bites = ls.bites.filter(y => y.id !== 'take'); ls.bites.unshift({ id: 'take', name: 'Clean take', lines: take, by: by || 'your agent', kind: 'full' }); } }
      note = `I made ${fresh.length} clip${fresh.length === 1 ? '' : 's'} from your lines on the Cut step${b.clean ? ', plus the clean take' : ''}.`; }
    else if (b.action) {
      const k = ls.bites.findIndex(y => y.id === b.id); if (k < 0) throw Object.assign(new Error(`no bite ${b.id}`), { code: 404 }); const it = ls.bites[k];
      if (b.action === 'update') { if (b.name != null) it.name = name(b.name, it.name); if (b.lines) it.lines = lineList(b.lines); }
      else if (b.action === 'remove') ls.bites.splice(k, 1);
      else if (b.action === 'move') { const j = Math.max(0, Math.min(ls.bites.length - 1, k + (b.by > 0 || b.dir > 0 ? 1 : -1))); ls.bites.splice(k, 1); ls.bites.splice(j, 0, it); }
      else throw bad('action: add, update, remove, move, clean or set');
    }
    if (note) C.applyPatch(x, { reply: note, from: 'assistant', kind: 'action' });
  });
  return { s, view: await linesView(s, rel) };
}
// bites as Cut candidates for the batch render: a bite is a clip, the clean take follows the Output choice
async function biteSelection(s, ids, path) {
  const rel = cutSource(s, path); const L = rel && await linesOf(rel); if (!L) throw bad('transcribe the footage first');
  const ls = linesState(s, rel), pick = ls.bites.filter(b => !ids || ids.includes(b.id));
  if (!pick.length) throw bad('make a bite first');
  const list = pick.map((b, k) => ({ id: b.id, kind: b.kind === 'full' ? 'full' : 'clip', ranges: CUT.biteRanges(b.lines, L), keep: true, order: k })).filter(x => x.ranges.length);
  return { source: rel, candidates: list };
}

function selectCuts(s, c, ids) {
  if (!s.job) throw Object.assign(new Error('name the job first'), { code: 400 });
  if (!c || !c.candidates.length) throw Object.assign(new Error('find the clips first (Find the clips on the Cut step, or get_cuts find true)'), { code: 400 });
  const keep = c.candidates.filter(x => (ids ? ids.includes(x.id) : x.keep)).sort((a, b) => a.order - b.order);
  if (!keep.length) throw Object.assign(new Error('keep at least one clip'), { code: 400 });
  return keep;
}
function cutSteps(s, src, keep) {
  const o = outputOf(s);
  const comp = C.compose(s, { refPack: refPackName(s) }); if (comp.errs.length) throw Object.assign(new Error(comp.errs.join('; ')), { code: 400 });
  const base = comp.args.slice(); const e = base.indexOf('--export'); if (e >= 0) base.splice(e, 2);
  // a clip made on its own takes the same style as the reel: the reference's look in Recreate and Copy the look (a clip
  // cannot be re-cut to the reference's timeline, so Recreate gives it the look), or your saved look with no reference
  try { const rd = C.recreateRecipe(s, ROOT) ? SLK.refDir(s, ROOT) : null;
    if (rd) { const nm = SLK.saveForDraft(s, rd).name; const i = base.indexOf('--pack'); if (i >= 0) base.splice(i, 2); base.push('--style-look', nm); }
    else SLK.forDraft(s, ROOT, base); } catch (err) { console.error('clips: the reference look could not be used: ' + err.message); }
  const tight = o.goal === 'ad' && !base.includes('--tighten') && !base.includes('--no-tighten') ? ['--tighten', '0.25'] : [];
  const REEL = process.env.STUDIO_REEL || 'kit/reel.cjs', steps = [], plan = [];
  // every piece is extracted on its snapped ranges, then handed to the reel as already cut: a clips.json beside the
  // files carries each one's words (from the one transcript of the take), and --as-is keeps it whole. Nothing is
  // transcribed or cut a second time, so what you made in Cut is what reaches the reel.
  const words = wordsOf(src) || [], cutsDir = join(ROOT, `inbox/studio/${s.job}/cuts`), cj = join(cutsDir, 'clips.json');
  let prev = []; try { prev = JSON.parse(readFileSync(cj, 'utf8')).clips || []; } catch {}
  const entries = keep.map((x, k) => { const ranges = CUT.renderRanges(x), w = CUT.clipWords(words, ranges), d = +ranges.reduce((a, [p, q]) => a + q - p, 0).toFixed(3);
    return { id: `clip-${String(k + 1).padStart(3, '0')}`, file: `cuts/${x.id}.mp4`, take: src.split('/').pop(), ranges, src_in: ranges[0][0], src_out: ranges[ranges.length - 1][1], dur: d, status: 'keep', text: w.map(y => y[2]).join(' '), words: w }; });
  mkdirSync(cutsDir, { recursive: true });
  writeFileSync(cj, JSON.stringify({ src, takes: [src.split('/').pop()], order: 'files', precut: true, clips: [...prev.filter(y => !entries.some(e => e.file === y.file)), ...entries] }, null, 1));
  for (const x of keep) {
    const sub = subJob(s.job, x.id), file = `inbox/studio/${s.job}/cuts/${x.id}.mp4`;
    const asClip = x.kind === 'ad' || (x.kind === 'clip' && (o.kind === 'both' || o.format !== 'long'));
    const aspect = asClip ? (o.format === 'square' ? '1:1' : '9:16') : CUT.aspectOf(o), exp = asClip ? CUT.exportOf(o, 'clip') : CUT.exportOf(o);
    steps.push(['kit/studio/cut-run.mjs', ['extract', '--src', src, '--ranges', CUT.renderRanges(x).map(r => r.join('-')).join(','), '--out', file]]);
    if (!gated()) steps.push(['kit/studio/cut-run.mjs',['excerpt','--parent',s.job,'--name',sub,'--src',src,'--ranges',CUT.renderRanges(x).map(r => r.join('-')).join(','),'--aspect',aspect]]);
    else if (aspect === '16:9') steps.push(['kit/book-gates/clip.mjs',['plan',sub,file]], ['kit/book-gates/clip.mjs',['check',sub]], ['kit/studio/cut-run.mjs', ['long', '--src', file, '--name', sub]]);
    else steps.push(...clipSteps(REEL,file,sub,[...base,...tight],exp,o.goal === 'ad' ? o.cta || 'Learn more' : null));
    plan.push({ id: x.id, job: sub, aspect, export: exp });
  }
  return { steps, plan };
}

// ---------- the Combo: the pieces you kept on the Cut step, in order (kept cuts, then your bites) ----------
// Draft builds the one reel from these, already cut, so nothing is cut twice; Render's exports make each piece its own
// reel or a plain clip in the same run. Bites need the take's lines: a view uses the cached lines and asks for them once.
const LINES_ASKED = new Set();
function linesCached(rel) {
  const t = MEDIA.transcript(rel); if (!t) return null;
  const key = `${t.words.length}:${t.words.length ? t.words[t.words.length - 1][1] : 0}`, hit = LINES.get(rel);
  if (hit && hit.key === key) return hit.lines;
  if (!LINES_ASKED.has(rel + key)) { LINES_ASKED.add(rel + key); linesOf(rel).then(() => pushState(true)).catch(() => {}); }
  return null;
}
// the pieces of a take (kit/studio/pieces.mjs): its lines with a category, score and topics, and your Combo
const piecesState = (s, rel) => ((s.pieces || {})[rel]) || { ids: [], reasons: {}, by: null, cats: {} };
function piecesOf(s, rel = cutSource(s)) {
  const L = rel ? linesCached(rel) : null; if (!L) return null;
  const st = piecesState(s, rel), named = topicsFor(s, rel, L);
  const b = PIECES.build(L, { goal: outputOf(s).goal, cats: st.cats || {}, point: s.point, topics: named && named.list }), by = Object.fromEntries(b.pieces.map(p => [p.id, p]));
  const ids = (st.ids || []).filter(id => by[id]);
  // best: the lines we would pick for the length you asked for (what Let AI choose takes), each with its reason
  const ch = PIECES.choose(b.pieces, CUT.bestRange(outputOf(s)));
  return { source: rel, cats: PIECES.CATS, topics: b.topics, topicsBy: b.topics.length ? (named ? named.by : 'rules') : null, point: s.point || '', pieces: b.pieces, best: { ids: ch.ids, reasons: ch.reasons, seconds: ch.seconds },
    combo: { ids, reasons: st.reasons || {}, by: st.by, off: !!st.off, seconds: +ids.reduce((a, id) => a + by[id].seconds, 0).toFixed(2) } };
}
// the themes of a take, named by a model or your agent when there is one (kept with the session, per transcript);
// null means the local rules name them (kit/studio/topics.mjs). The model is asked once per transcript, in the
// background, through the same local key path as every other model call (kit/studio/llm.mjs)
const txKey = L => `${L.length}:${L.length ? L[L.length - 1].end : 0}`;
const TOPICS_ASKED = new Set();
function topicsFor(s, rel, L) {
  const key = txKey(L), saved = (s.topics || {})[rel];
  if (saved && saved.key === key && Array.isArray(saved.list) && saved.list.length) return saved;
  if (L.length >= 6 && !TOPICS_ASKED.has(rel + key) && !process.env.STUDIO_NO_TOPIC_MODEL) {
    const st = S.load(), prov = st.chat.backend === 'agent' || st.chat.backend === 'keywords' ? null : LLM.provider(KEYS.envWithKeys(), st.chat);
    if (prov) { TOPICS_ASKED.add(rel + key);
      LLM.complete('You name the themes of a talking-head take. Reply with JSON only.', TOPICS.topicsPrompt(L, s.point), KEYS.envWithKeys(), st.chat, { maxTokens: 600 })
        .then(r => { const list = TOPICS.readTopics(r.text, L); if (list) update(x => { x.topics = x.topics || {}; x.topics[rel] = { key, by: r.model || r.provider || 'a model', list }; }); })
        .catch(e => console.error('topics: ' + LLM.why(e))); }
  }
  return null;
}
function comboOf(s, keepPlannedLines = true) {
  const src = cutSource(s); if (!src) return { source: null, pieces: [], seconds: 0, key: '' };
  const pieces = [], c = s.cut && s.cut.source === src ? s.cut : null, ps = piecesState(s, src);
  // your Combo, when you made one (Let AI choose or Build my own on the Cut step), wins: its pieces in your order,
  // neighbours in the take joined into one range. Otherwise the kept cuts in order, then your bites.
  const P = ps.ids && ps.ids.length && !ps.off ? piecesOf(s, src) : null;
  if (P && P.combo.ids.length) for (const x of PIECES.comboRanges(P.combo.ids, P.pieces)) pieces.push({ kind: 'piece', id: 'pc-' + x.ids.join('-').slice(0, 40), label: x.text.length > 48 ? x.text.slice(0, 46) + '...' : x.text, ranges: x.ranges, cutKind: 'clip', category: x.category, lines: x.ids });
  else if (c) for (const x of (c.candidates || []).filter(y => y.keep).sort((a, b) => a.order - b.order)) {
    const ranges = CUT.renderRanges(x); if (ranges.length) pieces.push({ kind: 'cut', id: x.id, label: x.label || x.id, ranges, cutKind: x.kind || 'clip' });
  }
  const ls = linesState(s, src), L = !pieces.some(x => x.kind === 'piece') && ls.bites.length ? linesCached(src) : null;
  if (L) for (const b of ls.bites) { const ranges = CUT.biteRanges(b.lines, L); if (ranges.length) pieces.push({ kind: 'bite', id: b.id, label: b.name || b.id, ranges, cutKind: b.kind === 'full' ? 'full' : 'clip' }); }
  if (keepPlannedLines && pieces.length && s.job) KEPT.keep(pieces, { words: wordsOf(src) || [], dur: durOf(src), plan: ((NOTES.read(s.job).plan || {}).beats) || [], cats: ps.cats || {} }); // a planned line and the last line said are never cut away (lap5c)
  // testimonial pieces from the B-roll step play in the Combo with their own sound, after the piece you picked
  // (else before your last piece, where the proof usually sits)
  if (pieces.length) for (const t of BRL.cutins(s)) {
    const at = t.after ? pieces.findIndex(x => x.id === t.after) + 1 : Math.max(1, pieces.length - 1), raw = t.c.raw;
    pieces.splice(at > 0 ? at : pieces.length, 0, { kind: 'testimonial', id: 't-' + t.c.id, label: t.c.name, ranges: raw.ranges, cutKind: 'clip', source: raw.src });
  }
  for (const x of pieces) x.seconds = +x.ranges.reduce((a, [p, q]) => a + q - p, 0).toFixed(2);
  const seconds = +pieces.reduce((a, x) => a + x.seconds, 0).toFixed(2);
  const key = pieces.length ? createHash('sha1').update(JSON.stringify([src, pieces.map(x => [x.kind, x.id, x.ranges, x.source || null])])).digest('hex').slice(0, 12) : '';
  return { source: src, pieces, seconds, key };
}
// what the next Draft is made from: your pieces when you kept any (finish.from auto), or the whole take
function draftFrom(s, combo = comboOf(s)) {
  const f = (s.finish && s.finish.from) || 'auto', own = combo.pieces.some(x => x.kind !== 'testimonial');
  return f === 'take' || !own ? 'take' : 'pieces';
}
const currentDraftSource = s => C.draftIsCurrent(s) && (gated() || !s.drafted?.key || s.drafted.key === draftKey(s));
const draftKey = (s, combo = comboOf(s)) => draftFrom(s, combo) === 'pieces' ? 'pieces:' + combo.key : 'take:' + C.footageKey(s);
// the pieces as already cut files, with a clips.json beside them that carries each one's words (one transcript)
function comboFiles(s, combo) {
  const W = {}, wordsFor = rel => (W[rel] = W[rel] || wordsOf(rel) || []), words = wordsFor(combo.source), cutsDir = join(ROOT, `inbox/studio/${s.job}/cuts`), cj = join(cutsDir, 'clips.json');
  let prev = []; try { prev = JSON.parse(readFileSync(cj, 'utf8')).clips || []; } catch {}
  const entries = combo.pieces.map((x, k) => { const w = CUT.clipWords(x.source ? wordsFor(x.source) : words, x.ranges);
    return { id: `clip-${String(k + 1).padStart(3, '0')}`, file: `cuts/${x.id}.mp4`, take: (x.source || combo.source).split('/').pop(), ranges: x.ranges, src_in: x.ranges[0][0], src_out: x.ranges[x.ranges.length - 1][1], dur: x.seconds, status: 'keep', text: w.map(y => y[2]).join(' '), words: w }; });
  mkdirSync(cutsDir, { recursive: true });
  writeFileSync(cj, JSON.stringify({ src: combo.source, takes: [combo.source.split('/').pop()], order: 'files', precut: true, clips: [...prev.filter(y => !entries.some(e => e.file === y.file)), ...entries] }, null, 1));
  const steps = combo.pieces.map(x => ['kit/studio/cut-run.mjs', ['extract', '--src', x.source || combo.source, '--ranges', x.ranges.map(r => r.join('-')).join(','), '--out', `inbox/studio/${s.job}/cuts/${x.id}.mp4`]]);
  return { steps, files: combo.pieces.map(x => `inbox/studio/${s.job}/cuts/${x.id}.mp4`) };
}
// the exports of the one Render: each piece as its own reel (clips) or as a plain clip (plain), from the Combo
function exportSteps(s, combo0, { clips, plain }) {
  const steps = [], plan = [], combo = { ...combo0, pieces: combo0.pieces.filter(x => x.kind !== 'testimonial') };
  if (!combo.pieces.length || (!clips && !plain)) return { steps, plan };
  const cand = combo.pieces.map((x, k) => ({ id: x.id, kind: x.cutKind, ranges: x.ranges, keep: true, order: k, label: x.label }));
  const r = cutSteps(s, combo.source, cand);
  if (clips) { steps.push(...r.steps); plan.push(...r.plan); }
  else steps.push(...r.steps.filter(x => x[1][0] === 'extract'));
  return { steps, plan, plain: plain ? combo.pieces.map(x => `inbox/studio/${s.job}/cuts/${x.id}.mp4`) : [] };
}
// Your edit: what you are making, from what, the look, b-roll, sound and what comes next, in plain words (every step
// shows it; MCP get_edit reads it)
// how many pieces the user sees: a Combo's back to back lines play as one range but count one each
const pieceN = combo => combo.pieces.reduce((a, x) => a + (x.kind === 'piece' && x.lines ? x.lines.length : 1), 0);
// the From part of Your edit, said one way: "our 4 best lines, 11 s" when they are our pick, "your 4 lines, 11 s"
// when you chose or changed them, "4 lines, 11 s, picked by <agent>" when an agent did
function fromText(s, combo) {
  const own = combo.pieces.some(x => x.kind === 'piece'), n = own ? pieceN(combo) : combo.pieces.length, secs = `${Math.round(combo.seconds)} s`;
  if (!own) return `${n} clip${n === 1 ? '' : 's'}, ${secs}`;
  const by = piecesState(s, combo.source).by, lines = `line${n === 1 ? '' : 's'}`;
  return by === 'ai' ? `our ${n} best ${lines}, ${secs}` : !by || by === 'you' || by === 'ai, changed by you' ? `your ${n} ${lines}, ${secs}` : `${n} ${lines}, ${secs}, picked by ${by}`;
}
const TERMINAL_LINE = /\b(npm run|npx|pip install|python -m)\b/;
// engine lines keep their meaning on the page without the command-line flags in them (no terminal commands in the UI):
// "(--no-mask ...)" hints and "MASK_FORCE=1 tries anyway" go, and the --no-mask note loses its cut.json how-to
const uiLine = x => String(x).replace(/;\s*remove the flag and set .*$/, '').replace(/\s*\([^()]*(--[a-z]|MASK_FORCE)[^()]*\)/g, '').replace(/\s*MASK_FORCE=1 tries anyway\.?/g, '').replace(/\s{2,}/g, ' ');
function editOf(s, v) {
  const combo = v.combo, o = outputOf(s), cut = v.cut || {}, from = draftFrom(s, combo), fin = { ...C.defaultState().finish, ...(s.finish || {}) };
  const fmt = (CUT.FORMATS[o.format] || {}).label || o.format, aspect = CUT.aspectOf(o);
  const takes = s.footage.length, src = combo.source ? basename(combo.source) : null;
  const making = [fin.reel ? `1 ${o.format === 'long' ? 'long form video' : 'reel'}` : null, fin.clips && combo.pieces.length ? `${combo.pieces.length} clip${combo.pieces.length === 1 ? '' : 's'}` : null, fin.plain && combo.pieces.length ? 'plain clips' : null].filter(Boolean).join(' and ') || 'nothing yet';
  const picks = Object.values(s.picks || {}).reduce((a, p) => a + (p.allow || []).length + (p.deny || []).length, 0);
  const ref = s.reference && s.reference.extracted && s.reference.mode !== 'off' ? (['recreate', 'look'].includes(s.reference.mode) ? s.reference.mode : 'influence') : null;
  const styleLook = SLK.inUse(s, ROOT); // the style look the next draft uses (kit/studio/stylelooks.mjs)
  const spots = ((v.broll && v.broll.beats) || []).filter(b => b.slot).length;
  const drafted = s.drafted && s.drafted.key === draftKey(s, combo);
  const next = !takes && !s.clips ? { step: 'footage', label: 'Add footage' } : !s.job ? { step: 'footage', label: 'Name the reel' } : !drafted && fin.reel ? { step: 'finish', label: 'Draft it' } : { step: 'finish', label: 'Render' };
  return {
    making: { text: making, format: fmt, aspect, goal: o.goal, length: (cut.summary && cut.summary.length) || null },
    from: { takes, source: src, seconds: from === 'pieces' ? combo.seconds : (cut.seconds || null), mode: from, pieces: combo.pieces.length, text: from === 'pieces' ? fromText(s, combo) : takes ? `the whole take${takes > 1 ? ` (${takes} files)` : ''}` : 'no footage yet' },
    look: { pack: s.pack || null, reference: ref, styleLook, picks, text: [styleLook ? `style look ${SLK.inUseLabel(s, ROOT)}` : s.pack || 'No Look', ref ? `reference (${ref === 'look' ? 'copy the look' : ref === 'influence' ? 'borrow a few parts' : ref})` : null, picks ? `${picks} change${picks === 1 ? '' : 's'} by you` : null].filter(Boolean).join(', ') },
    broll: { spots, ideas: ((v.broll && v.broll.beats) || []).filter(b => b.idea && !b.slot).length, cutins: combo.pieces.filter(x => x.kind === 'testimonial').length, needs: brollNeeds(v), text: [spots ? `${spots} spot${spots === 1 ? '' : 's'}` : brollNeeds(v) ? null : 'none yet', brollNeeds(v) ? `${brollNeeds(v)} need${brollNeeds(v) === 1 ? 's' : ''} a clip` : null, combo.pieces.some(x => x.kind === 'testimonial') ? `${combo.pieces.filter(x => x.kind === 'testimonial').length} testimonial` : null].filter(Boolean).join(', ') },
    sound: { bed: s.music.bed, sfx: s.sound.sfx, text: `${s.music.bed === 'auto' ? 'Music picked for you' : s.music.bed === 'none' ? 'No music' : s.music.bed}, sounds ${s.sound.sfx}` },
    drafted: !!drafted, stale: !!(s.drafted && !drafted && fin.reel), next,
  };
}

// ---------- the Outputs library: every version with the settings that made it ----------
// Each Render writes jobs/<job>/reel-vN.settings.json beside the reel (what Your edit said at that moment, the
// Combo's pieces and the files), so a version can say how it was made long after the session moved on.
function saveSettings(s) {
  const dir = join(ROOT, 'jobs', s.job || '-'); let v = 0; try { v = Math.max(0, ...readdirSync(dir).map(f => +(f.match(/^reel-v(\d+)\.mp4$/) || [0, 0])[1])); } catch {} if (!v) return null;
  const vw = view(s), e = vw.edit, combo = vw.combo, files = C.outputsOf(s).filter(f => (SIZES.info(f) || {}).v === v);
  const key = draftKey(s), footage = C.footageKey(s), takes = C.takeNames(s);
  const out = { version: v, at: new Date().toISOString(), job: s.job, key, footage, takes, making: e.making.text, format: e.making.format, look: e.look.text, pack: s.pack || null, reference: e.look.reference, from: e.from.text, pieces: combo.pieces.map(x => ({ id: x.id, kind: x.kind, label: x.label, seconds: x.seconds, lines: x.lines || null })), count: pieceN(combo), seconds: combo.seconds,
    broll: e.broll.text, sound: e.sound.text, export: s.export || null, sizes: SIZES.sizesOf(s), files };
  try { writeFileSync(join(dir, `reel-v${v}.settings.json`), JSON.stringify(out, null, 1)); } catch {}
  const metaF = join(dir, `reel-v${v}.build`, 'meta.json');
  if (existsSync(metaF)) { try { const meta = JSON.parse(readFileSync(metaF, 'utf8')); writeFileSync(metaF, JSON.stringify({ ...meta, key, footage, takes, from: out.from }, null, 1) + '\n'); } catch {} }
  return out;
}

// reels rendered from the current draft only (the build key in reel-vN.settings.json / reel-vN.build/meta.json)
function currentOutputsOf(s) {
  if (!s || !s.job || !C.draftIsCurrent(s)) return [];
  const cur = new Set(versionsOf(s.job, s).filter(v => v.current).map(v => v.v));
  return C.outputsOf(s).filter(f => cur.has(+(f.match(/reel(?:-fx)?-v(\d+)/) || [0, 0])[1]));
}
// a fast preview of the current draft: the cut segments, no captions or look. Never a render from another draft.
const slash = x => String(x).replace(/\\/g, '/').replace(/^\.\//, '');
function previewRel(s, raw) {
  if (!raw || typeof raw !== 'string' || /^[a-z]+:/i.test(raw)) return null;
  const cand = [];
  if (raw.startsWith('/')) {
    const rel = raw.startsWith(ROOT) ? raw.slice(ROOT.length).replace(/^[\\/]+/, '') : null;
    if (rel) cand.push(rel);
  } else {
    cand.push(raw, join('jobs', s.job, 'build', raw), join('jobs', s.job, raw));
  }
  for (const c of cand) {
    const rel = slash(c);
    const abs = resolve(ROOT, rel);
    if (!abs.startsWith(ROOT) || !existsSync(abs)) continue;
    const r = rel.split(sep).join('/');
    if (SERVE.some(p => r.startsWith(p))) return r;
  }
  return null;
}
function draftPreviewOf(s) {
  if (!s || !s.job || !C.draftIsCurrent(s)) return null;
  const cutF = join(ROOT, 'jobs', s.job, 'build', 'cut.json');
  if (!existsSync(cutF)) return null;
  let cut; try { cut = JSON.parse(readFileSync(cutF, 'utf8')); } catch { return null; }
  const segs = [];
  for (const x of cut.segs || []) {
    const file = previewRel(s, x.file || x.src);
    if (!file) continue;
    const a = +(x.in ?? x.src_in ?? 0), b = +(x.out ?? x.src_out ?? 0);
    if (!(b > a)) continue;
    segs.push({ file, in: +a.toFixed(3), out: +b.toFixed(3) });
  }
  if (!segs.length) return null;
  return { segs, seconds: +segs.reduce((a, x) => a + x.out - x.in, 0).toFixed(2) };
}
function versionsOf(job, s = null) {
  const dir = join(ROOT, 'jobs', job); if (!existsSync(dir)) return [];
  const files = C.outputsOf({ job }), snaps = Object.fromEntries((() => { try { return SNAP.list(dir); } catch { return []; } })().map(x => [x.v, x]));
  const vs = [...new Set(files.map(f => +(f.match(/reel(?:-fx)?-v(\d+)[^/]*$/) || [0, 0])[1]).filter(Boolean))].sort((a, b) => b - a);
  return vs.map(v => { const ident = C.outputIdentity(job, v); let st = ident.settings;

    // the reel of a version is the one file to hand over: its effects copy when the render made one (kit/studio/sizes.mjs reelOf, lap5f)
    const fs_ = files.filter(f => (SIZES.info(f) || {}).v === v), main = SIZES.reelOf(fs_, v) || fs_[0];
    let at = null; try { at = statSync(join(ROOT, main)).mtime.toISOString(); } catch {}
    return { v, reel: main, files: fs_.map(f => ({ path: f, label: SIZES.labelIn(f, fs_), size: (SIZES.info(f) || {}).size || null })).sort((a, b) => (r => r(a) - r(b))(x => x.path === main ? 0 : x.label === 'With effects' ? 1 : 2) || a.path.localeCompare(b.path)), at: (st && st.at) || at, seconds: main ? +(durOf(main) || 0).toFixed(1) || null : null,
      settings: st, reopen: !!(snaps[v] && snaps[v].snapshot),
      take: (ident.takes && ident.takes.length ? ident.takes.join(', ') : null), draft: ident.from || (st && st.from) || null, key: ident.key || null,
      current: !!(s && s.job === job && C.outputMatchesDraft(s, ident, draftKey(s))) }; });
}
function outputsLib(s, all) {
  const out = { job: s.job, versions: s.job ? versionsOf(s.job, s) : [] };
  if (all) out.jobs = C.listVideos(s.job).filter(x => x.job !== s.job && x.outputs).slice(0, 60).map(x => { const vs = versionsOf(x.job), last = vs[0];
    return { job: x.job, at: x.at, versions: vs.length, look: last && last.settings ? last.settings.look : null, seconds: last ? last.seconds : null }; });
  return out;
}
// a reference's words: from its teardown when it has speech, otherwise transcribed here
function refWords(s) {
  const words = wordsAtOut(s.reference && s.reference.out); if (words) return words;
  const file = s.reference && s.reference.file; return file && existsSync(join(ROOT, file)) ? wordsOf(file) : null;
}
// the teardown bank (kit/studio/td-bank.mjs): every ready reference is kept with its words and labelled frame sheets.
// Words come from the teardown's speech; with none, the reference is transcribed here and the bank row is filled after.
function wordsAtOut(out) {
  if (out) for (const f of ['speech.json', 'fallback.json', join('videomd', 'breakdown.json')]) {
    try { const j = JSON.parse(readFileSync(join(ROOT, out, f), 'utf8')), sp = j.words ? j : j.speech; if (sp && Array.isArray(sp.words) && sp.words.length) return sp.words; } catch {}
  }
  return null;
}
async function bankRecord(it) {
  try {
    const base = { root: ROOT, url: it.url, site: it.site, title: it.title, author: it.author || null, slug: it.bank || undefined, out: it.out, file: it.file, extracted: it.extracted, seconds: it.seconds };
    // a teardown read that is noise (the fallback reader on a busy machine can return junk) counts as no words
    const sane = ws => ws && ws.length && ws.filter(x => /^[\p{L}\p{N}'’.,!?%$&-]+$/u.test(String(x[2]))).length / ws.length >= 0.8 && ws.length >= Math.min(8, (+it.seconds || 10) * 0.3) ? ws : null;
    const tdw = sane(wordsAtOut(it.out));
    const row = await TB.recordAsync({ ...base, words: tdw, wordsFrom: 'teardown' });
    update(x => { x.bankAt = Date.now(); const q = (x.reference.queue || []).find(y => y.id === it.id); if (q) q.bank = row.slug; });
    // the teardown's speech read can drop stretches; Studio also reads the audio with the reader takes use and keeps the fuller read
    bankListen(row.slug, { ...base, slug: row.slug }, tdw);
    return row;
  } catch (e) { console.error('teardown bank:', e.message); return null; }
}
// Whisper is not steady on fast talk over music: the same reel can come back whole or with stretches missing. So the
// bank reads it a few times with Studio's reader (kit/studio/tx_chunks.py, fresh each time), keeps every read for the
// agent to cross-check (reads.json) and uses the one with the most clean words, the teardown's read included.
const bankJobs = new Map();
function bankListen(slug, base, tdw, { tries = 3 } = {}) {
  const rf = base.file ? relOf(base.file) : null; if (!rf || !existsSync(join(ROOT, rf))) return { status: 'no video' };
  if (bankJobs.has(slug)) return { status: 'running' };
  const py = AGT.python() || 'python3';
  const reads = tdw && tdw.length ? [{ from: 'teardown', words: tdw }] : [];
  bankJobs.set(slug, true);
  (async () => {
    const heard = await bankReads(resolve(ROOT, rf), STATE_TMP(), py, tries);
    for (const words of heard) if (words?.length) reads.push({ from: 'studio', words });
    const best = reads.reduce((a, r) => (TB.better(a && a.words, r.words) === r.words ? r : a), null);
    try { TB.saveReads(slug, reads); if (best) await TB.recordAsync({ ...base, slug, words: best.words, wordsFrom: best.from }); update(x => { x.bankAt = Date.now(); }); } catch (e) { console.error('bank:', e.message); }
  })().catch(() => console.warn('The reference transcript cross-check could not finish.')).finally(() => bankJobs.delete(slug));
  return { status: 'running' };
}
function pullScript(s) {
  const words = refWords(s); if (!words) return null;
  const q = (s.reference.queue || []).find(x => x.id === s.reference.active), from = (q && q.url) || s.reference.url || s.reference.file || 'the reference';
  const text = CUT.scriptFrom(words); if (!text) throw Object.assign(new Error('the reference has no speech to pull'), { code: 400 });
  const title = `From the reference${q && q.title ? ': ' + q.title : ''}`.slice(0, 100);
  const sc = SC.write(s.job, { title, text, by: 'reference transcript', from });
  update(x => { x.scriptsAt = Date.now(); C.applyPatch(x, { reply: `Pulled the reference's script into Scripts: "${sc.title}", ${sc.words} words.`, from: 'assistant', kind: 'action' }); });
  return sc;
}
const ADAPT_RULES = 'Keep the same structure: the [hook], [body] and [cta] sections, about the same number of lines and words, the same [pause] marks and the same pacing. Change the subject and the details to the new topic. Keep it in the speaker\'s own voice.';
async function adaptScript(s, id, topic) {
  const sc = SC.get(s.job, id), st = S.load(), a = CH.presence();
  if (st.chat.backend === 'agent') {
    const line = `Adapt the script "${sc.title}" (id ${sc.id}) to my topic: ${topic}. ${ADAPT_RULES} Follow skills/script-craft/SKILL.md, then run the humanizer skill (skills/humanizer) on the draft, then save it with write_script as a new script titled "${sc.title.slice(0, 60)} (adapted)" with from "adapted from ${sc.id}". Keep the original as it is.`;
    update(x => { C.applyPatch(x, { say: line, from: 'ui', toAgent: true, attach: { kind: 'adapt', script: sc.id, topic } }); });
    return { via: 'agent', queued: true, agent: a };
  }
  if (!LLM.provider(KEYS.envWithKeys(), st.chat)) throw Object.assign(new Error('Adapting a script needs your agent, an API key or a local model (Settings).'), { code: 400 });
  const r = await LLM.complete('You rewrite talking-head scripts. ' + SC.SCRIPT_FORMAT + ' Craft: ' + SC.SCRIPT_CRAFT_RULES.join(' ') + ' You cannot ask questions here. If a detail is missing, write the line without it. Do not carry over the original\'s numbers or results. Write it so it sounds human: ' + SC.HUMANIZER_RULES.join(' ') + ' Reply with JSON only: {"title": "...", "text": "..."}.',
    `${ADAPT_RULES}\nNew topic: ${topic}\nScript:\n${sc.text}`, KEYS.envWithKeys(), st.chat, { maxTokens: 2500 });
  let j; try { j = JSON.parse(String(r.text).match(/\{[\s\S]*\}/)[0]); } catch { throw Object.assign(new Error('the model did not send a script back'), { code: 502 }); }
  const text = String(j.text || '').replace(/\u2014/g, ', ');
  if (!text.trim()) throw Object.assign(new Error('the model did not send a script back'), { code: 502 });
  const out = SC.write(s.job, { title: String(j.title || `${sc.title} (adapted)`).slice(0, 100), text, wpm: sc.wpm, by: r.model || r.provider, from: `adapted from ${sc.id}` });
  update(x => { x.scriptsAt = Date.now(); });
  return { via: r.provider, script: out };
}

// Teardowns stand alone: with no video named yet they use their own holding folder, as takes use _recordings. The
// name is never a video (it fails JOB_RE).
const TD_HOLD = '_teardowns', tdJob = s => s.job || TD_HOLD;
function teardownSteps(s) {
  const out = join('teardown', `studio-${tdJob(s)}`);
  if (!s.reference.file) throw Object.assign(new Error('add a reference video or a link first'), { code: 400 });
  const args = [s.reference.file, '--out', out, '--name', `studio-${tdJob(s)}`, ...tdInstall()];
  if (process.env.STUDIO_TEARDOWN_ARGS) args.push(...process.env.STUDIO_TEARDOWN_ARGS.split(' '));
  const v = vlmOf(); if (v) args.push(...v.args);
  return { steps: [['kit/teardown.mjs', args, v && v.env]], out };
}

// Studio asks for the reference's descriptions itself when a vision key is set (Gemini or OpenAI, kit/studio/keys.mjs):
// they name the effects and transitions the measurements cannot (a spin, a light leak), made as REF scenes.
// STUDIO_VLM=off turns it off. The teardown falls back to the measured read when the model call fails.
function vlmOf() { if (/^(0|off|no)$/i.test(process.env.STUDIO_VLM || '')) return null; const env = KEYS.vlmEnv(); return env ? { args: ['--vlm', '--max-vlm-shots', '24'], env } : null; }
// ---------- reference links and uploads ----------
const TEARDOWN = process.env.STUDIO_TEARDOWN || 'kit/teardown.mjs';
// a breakdown installs the Python tools it misses itself (kit/teardown.mjs --install). Not with a stand-in teardown or set args (tests)
const tdInstall = () => (process.env.STUDIO_TEARDOWN || process.env.STUDIO_TEARDOWN_ARGS || existsSync(toolsFailed()) ? [] : ['--install']);
// an install is said in the chat as it starts. One that failed is said too, and not tried again until the person presses Install
const toolsFailed = () => join(dirname(C.statePath()), 'teardown-tools-failed');
function toolsNote(l) {
  const m = /^(stage install|install failed): (.+)/.exec(l); if (!m) return;
  if (m[1] === 'install failed') writeFileSync(toolsFailed(), m[2]);
  update(st => { C.applyPatch(st, { reply: m[2], from: 'studio', kind: 'action' }); });
}
const relOf = p => (p.startsWith(ROOT + sep) ? p.slice(ROOT.length + 1) : p).split(sep).join('/');
function refDir(s) { const st = S.load(); return st.downloads ? join(st.downloads, tdJob(s)) : join(ROOT, 'teardown-in', 'studio', tdJob(s)); }
const setItem = (id, fn) => update(st => { const it = (st.reference.queue || []).find(x => x.id === id); if (it) fn(it, st); });
function useItem(st, it) {
  st.reference = { ...st.reference, active: it.id, file: it.file, url: it.url, status: 'ready', out: it.out, extracted: it.extracted, contact: it.contact || null, applied: false, auto: null, stages: it.stages || null };
  C.setReferenceLook(st); // Recreate or Influence: the Look is set from it now, so nobody has to pick it again
}
// Standalone teardowns stay in the list when a reference is already in use. Otherwise show the newest breakdown with Undo.
function showAlone(st, x) {
  const r = st.reference; if (r.mode === 'off') return true;
  const waiting = (r.queue || []).some(q => q.id !== x.id && !q.alone && ['queued', 'downloading', 'tearing'].includes(q.status)) || ['running', 'uploaded'].includes(r.status);
  if (r.extracted || waiting) return false;
  r.mode = 'off'; x.note = 'Kept apart from your open video, so its reference is set to Just my footage. Pick Use this reference to use it.'; return true;
}
// one way into the queue: the next id, the newest 30 kept
function enqueue(st, item) { if (item.status === 'queued') warmReference(); const it = { id: (st.refSeq = (st.refSeq || 0) + 1), ...item, progress: 0, at: new Date().toISOString() }; st.reference.queue = [...(st.reference.queue || []), it].slice(-30); return it; }
// an uploaded file joins the same queue as a link, with nothing to download. From Teardowns (alone) the open video keeps
// its reference; else the newest file is the video's reference, and the one before stays in the queue
function addLocalRef(relp, name, { alone = false, style = null } = {}) {
  const st = update(x => {
    const it = enqueue(x, { url: null, local: true, ...(alone ? { alone: true } : {}), ...(style ? { style: { name: style } } : {}), file: relp, title: name.replace(/\.[^.]+$/, ''), site: null, status: 'queued', error: null });
    if (alone) return;
    x.reference = { ...x.reference, active: it.id, file: relp, url: null, status: 'queued', extracted: null, out: null, contact: null, applied: false, stages: null };
    C.undoReferenceLook(x); x.reference.lookFor = null; x.reference.fontFor = null; // another file is another reference: what you picked under the last one does not ride into it
    C.syncRefFont(x);
  });
  setImmediate(pump); return st;
}
function addLinks(urls, { alone = false, style = null } = {}) {
  const list = [...new Set(urls.map(u => String(u || '').trim()).filter(Boolean))].slice(0, 20);
  if (!list.length) throw Object.assign(new Error('paste one or more links'), { code: 400 });
  const added = [];
  update(st => {
    for (const url of list) {
      const c = F.classify(url), miss = c.ok ? F.missingFor(c) : null;
      added.push(enqueue(st, { ...(alone ? { alone: true } : {}), ...(style ? { style: { name: style } } : {}), url: c.url || url, site: c.site || null, via: c.via || null, status: c.ok && !miss ? 'queued' : 'failed', error: c.ok ? miss : c.error, hint: miss || null, fix: miss ? F.fixOf(miss) : null }));
    }
    C.syncRefFont(st); // Recreate or Copy the look with a link on its way: the older look is set aside now, so what you pick while it is read is yours
  });
  setImmediate(pump);
  return added;
}
// "Create from a reel": the reel is broken down by itself (alone), then its style is kept under the name the person gave it
async function styleFrom(it) {
  if (!it.style) return; const set = o => setItem(it.id, x => { if (x.style) Object.assign(x.style, o); });
  try {
    const { entry, tasks } = await RSTYLE.make(C.load(), it.id, it.style.name || it.title, { say: what => set({ doing: what }) }); set({ saved: entry.name, doing: null });
    update(x => { C.applyPatch(x, { reply: `"${entry.title}" is under My styles now. ${entry.needs.length ? 'Your agent can still go through its effects and fonts. ' : ''}${tasks.length ? `${tasks.length} of its effects are on the build list. ` : ''}To use it, say: make it like ${entry.title}.`, from: 'studio', kind: 'action' }); });
  } catch (e) { set({ error: e.message, doing: null }); update(x => { C.applyPatch(x, { reply: `The style could not be made: ${e.message}`, from: 'studio', kind: 'action' }); }); }
}
const stylesView = s => ({ styles: MEM.list('styles').map(e => ({ name: e.name, title: e.title, when: e.when, summary: e.summary || [], needs: e.needs || [], from: e.from || null, updated: e.updated, pictures: MEM.get('styles', e.name).files.filter(f => /\.jpg$/i.test(f)).map(f => `/api/memory/file/styles/${e.name}/${basename(f)}`).sort((a, b) => /sheet/.test(b) - /sheet/.test(a)) })),
  making: (s.reference.queue || []).filter(q => q.style && !q.style.saved).map(q => ({ id: q.id, name: q.style.name, url: q.url, status: q.style.error ? 'failed' : q.status === 'ready' ? 'reading' : q.status, doing: q.style.doing || (q.stages && q.stages.line) || null, error: q.style.error || q.error || null })), using: s.myStyle || null });
function pump() {
  if (refTasks.size >= 2 || (refTasks.size && !remoteReader())) return;
  const s = C.load(), it = (s.reference.queue || []).find(x => x.status === 'queued');
  if (!it) return;
  const dir = refDir(s), file = it.local ? resolve(ROOT, it.file) : join(dir, `ref-${it.id}.mp4`), out = join('teardown', `studio-${tdJob(s)}-r${it.id}`);
  const max = String(+(process.env.STUDIO_REF_MAX_SECONDS || F.DEFAULT_MAX_SECONDS));
  let lastP = -1, title = null;
  // where the breakdown is (kit/studio/stages.mjs): kept on the item in the saved state, so a reload shows the same line
  const run = STG.newRun(), stages = part => STG.view(run, { part, skip: it.local ? ['download'] : [] });
  if (it.local) STG.feed(run, 'stage cuts', Date.now());
  setItem(it.id, x => { x.status = it.local ? 'tearing' : 'downloading'; x.progress = 0; x.error = null; if (!it.local) x.file = file; x.out = out.split(sep).join('/'); x.stages = stages(it.local ? undefined : 0); });
  try {
    runTask('reference', () => [...(it.local ? [] : [['kit/studio/fetch.mjs', [it.url, '--out', file, '--max-seconds', max, '--json']]]),
      (v => [TEARDOWN, [file, '--out', out, '--name', `studio-${tdJob(s)}-r${it.id}`, ...tdInstall(), '--reference-fps', String(C.effortOf(s).text), ...(process.env.STUDIO_TEARDOWN_ARGS ? process.env.STUDIO_TEARDOWN_ARGS.split(' ') : []), ...(v ? v.args : [])], v && v.env])(vlmOf())], () => {
      const recipe = join(ROOT, out, 'Reel.md');
      if (!existsSync(recipe)) throw new Error('teardown wrote no Reel.md');
      const ex = C.extract(recipe);
      STG.finish(run, Date.now());
      setItem(it.id, (x, st) => { x.status = 'ready'; x.progress = 100; x.stages = stages(); x.extracted = ex; x.contact = existsSync(join(ROOT, out, 'contact.jpg')) ? `${out}/contact.jpg`.split(sep).join('/') : null; if (title) x.title = title;
        // one from the Teardowns tab shows as the newest breakdown, and never takes the place of a reference the video is using
        if (x.alone ? showAlone(st, x) : !st.reference.active || st.reference.active === x.id || !(st.reference.queue || []).some(q => q.id === st.reference.active && ['ready', ...C.REF_READING].includes(q.status))
          // a link pasted after an uploaded file is the newer ask, so it takes over from that file
          || (!x.local && x.id > st.reference.active && (st.reference.queue || []).some(q => q.id === st.reference.active && q.local))) useItem(st, x); });
      const done = (C.load().reference.queue || []).find(x => x.id === it.id); if (done) bankRecord(done).catch(() => {}).then(() => REFMEM.remember(C.load(), done.id)).catch(e => console.error('reference memory: ' + e.message)).then(() => styleFrom(done));
      return { extracted: ex };
    }, {
      step: i => { if (i === 1 && !it.local) { STG.feed(run, 'stage cuts', Date.now()); setItem(it.id, x => { x.status = 'tearing'; x.progress = 100; x.stages = stages(); }); } },
      line: l => {
        toolsNote(l);
        const m = /^progress (\d+)%/.exec(l); if (m && +m[1] !== lastP && (+m[1] - lastP >= 5 || +m[1] === 100)) { lastP = +m[1]; STG.feed(run, l, Date.now()); setItem(it.id, x => { if (x.status === 'downloading') { x.progress = lastP; x.stages = stages(lastP / 100); } }); }
        else if (!m && STG.feed(run, l, Date.now())) setItem(it.id, x => { x.stages = stages(run.stage === 'download' ? Math.max(0, lastP) / 100 : undefined); });
        if (l.startsWith('{"file"')) { try { const j = JSON.parse(l); title = j.title; setItem(it.id, x => { x.title = j.title; x.seconds = j.seconds; x.trimmed = j.trimmed; }); } catch {} }
      },
      lane: 'reference', item: it.id,
      end: (status, lines) => { if (status === 'failed') recheckSetup(); if (status !== 'done') setItem(it.id, (x, st) => { if (x.status !== 'ready') { x.status = status === 'cancelled' ? 'cancelled' : 'failed'; if (st.reference.active === x.id && !st.reference.extracted) st.reference.status = x.status; if (status === 'cancelled') delete x.stages; else { STG.fail(run, Date.now()); x.stages = stages(); } const f = refFailure(lines); x.fix = f.fix; x.error = f.error; } }); },
    });
    setImmediate(pump);
  } catch (e) { setItem(it.id, x => { x.status = 'failed'; x.error = e.message; }); }
}
function copyRenders(outputs) {
  const st = S.load(); if (!st.renders) return [];
  const done = [];
  for (const o of outputs) { const src = join(ROOT, o), dst = join(st.renders, basename(o)); try { copyFileSync(src, dst); done.push(dst); } catch {} }
  return done;
}

// one Studio chat turn from the page or an AG-UI run: queue it for the terminal agent, or answer with a model or keywords
const SCRIPT_ASK = /\b(script|rewrite|teleprompter)\b/i;
const SCRIPT_NOTE = 'Writing scripts needs your agent, an API key or a local model (Settings). Keywords mode only changes effects.';
async function chatTurn(text, offline, attach) {
  const st = S.load(), backend = offline ? 'keywords' : st.chat.backend;
  if (backend === 'agent') {
    // queued for the terminal agent; it reads it with studio_wait_for_message or studio_get_pending and answers with studio_reply
    const s = update(x => { C.applyPatch(x, { say: text, from: 'ui', toAgent: true, attach }); RFX.saidMore(x); }); // "more" under the list of effects: Studio shows the next part itself
    const a = CH.presence();
    return { via: 'agent', queued: true, agent: a, reply: null, ...view(s) };
  }
  update(s => { C.applyPatch(s, { say: text, from: 'ui', attach }); });
  const s = C.load(), cat = C.catalog();
  let reply, patch, via;
  const prov = backend === 'keywords' ? null : LLM.provider(KEYS.envWithKeys(), st.chat);
  if (prov) {
    try {
      const r = await LLM.chat(text, s, cat, KEYS.envWithKeys(), st.chat, SC.list(s.job)); reply = r.reply; patch = r.patch; via = r.provider;
      if (r.script && r.script.text && s.job) { const sc = SC.write(s.job, { id: r.script.id && SC.list(s.job).some(x => x.id === r.script.id) ? r.script.id : undefined, title: r.script.title, text: String(r.script.text).replace(/\u2014/g, ', '), by: r.model || r.provider }); update(x => { x.scriptsAt = Date.now(); }); reply = (reply ? reply + ' ' : '') + `Saved as the script "${sc.title}" (${sc.words} words, about ${sc.seconds} s).`; }
    }
    catch (e) { const v = C.vibes(text, s, cat); patch = v.patch; via = 'keywords'; reply = `The ${prov.name} chat failed (${LLM.why(e)}), so I used the keyword matcher. ` + (v.said.length ? 'Changed: ' + v.said.join('; ') + '.' : 'Nothing matched.'); }
  } else {
    const v = C.vibes(text, s, cat); patch = v.patch; via = 'keywords';
    if (SCRIPT_ASK.test(text) && !v.said.length) { const s3 = C.load(); C.applyPatch(s3, { reply: SCRIPT_NOTE, from: 'keywords' }); C.save(s3); pushState(); return { reply: SCRIPT_NOTE, via, ...view(s3) }; }
    reply = v.said.length ? `Changed: ${v.said.join('; ')}.` : 'I did not catch an effect or vibe there. Try words like calm, punchy, cinematic, clean, names like "no glitch" or "typewriter titles", or "the transitions from the reference". For a real conversation, connect your agent (Settings, Chat).';
    if (backend !== 'keywords' && !prov) reply = `No ${backend === 'auto' ? 'API key' : backend} backend is ready, so I used keywords. ` + reply;
  }
  // the model's patch never speaks as the person (from: 'ui' would pass the color and transcript gates)
  const s2 = C.load(), r = C.applyPatch(s2, { ...(patch || {}), from: via });
  if (r.errs.length) reply += ' Skipped: ' + r.errs.join('; ');
  C.applyPatch(s2, { reply, from: via }); C.save(s2); pushState();
  return { reply, via, log: r.log, errs: r.errs, ...view(s2) };
}

// ---------- http ----------
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const readBody = (req, max = 2e6) => new Promise((ok, bad) => { let b = ''; req.on('data', d => { b += d; if (b.length > max) { bad(new Error('too big')); req.destroy(); } }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch { bad(Object.assign(new Error('send JSON'), { code: 400 })); } }); req.on('error', bad); });
const readRaw = (req, max) => new Promise((ok, bad) => { const parts = []; let n = 0; req.on('data', d => { n += d.length; if (n > max) { bad(Object.assign(new Error('chunk too big'), { code: 413 })); req.destroy(); } else parts.push(d); }); req.on('end', () => ok(Buffer.concat(parts))); req.on('error', bad); });
const safeName = n => basename(String(n || 'file')).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+/, '').slice(0, 80) || 'file';

let chromeSeen = null; const chromeOk = () => { if (chromeSeen == null) { try { chromeSeen = !!findChrome(); } catch { chromeSeen = false; } } return chromeSeen; };
// Settings folder fields: the native folder dialog, the in-page folder list, New folder and Open folder (kit/studio/folders.mjs)
const sceneApi = mountScenes({ json, readBody, update, chromeOk });
const FOLDERS = mountFolders({ ROOT, json, readBody, extraFolders: () => { const st = S.load(); return [st.downloads, st.renders, st.broll && st.broll.library, join(ROOT, 'teardown-in', 'studio'), join(ROOT, 'jobs')]; },
  ensure: [join(ROOT, 'teardown-in', 'studio'), join(ROOT, 'jobs')] });
const MEMORY = mountMemory({ json, readBody, update, boardNow, publishBoard, beatsNow, waitsFor: effectsWait });
const POSTR = mountPost({ ROOT, C, json, readBody });
HL = mountHighlights({ ROOT, C, update, json, readBody, view, startTranscribe, okFootage, durOf, runTask, pushState });
PUB = mountPublish({ ROOT, C, json, readBody, view });
PLAN = mountPlan({ C, json, readBody, view, pushState });
// sizes: make the 4:5 or 1:1 of a finished reel (kit/studio/sizes.mjs)
const SIZER = SIZES.mount({ ROOT, C, json, readBody, runTask, needFor, approve:gated() ? null : sbGateErr });
// the plan's B-roll slots with no clip yet, not skipped (Your edit says how many)
const brollNeeds = v => ((v.broll && v.broll.beats) || []).filter(b => b.need && !b.need.skipped && !b.slot).length;
const refBroll = (s, cut, job = s.job) => referenceSpots(job && join(ROOT, 'jobs', job, 'build'), cut, s.reference?.mode, () => swapOf(s));
const BRL = mountBroll({ ROOT, C, update, json, readBody, serveFile, CH, capturePage, chromeOk, refParts: refBroll,
  askAgent: (text, attach) => (S.load().chat.backend === 'agent' ? chatTurn(text, false, attach) : null),
  transcribe: (rel, done) => { startTranscribe(rel, () => done(null), done); }, wordsOf, energyOf });
// the titles of a reference read from pictures by the user's agent, or by the chat backend's model on a click (kit/studio/ref-titles.mjs)
const RTI = mountRefTitles({ ROOT, C, update, json, readBody, view, teardown: TEARDOWN,
  askAgent: (text, attach) => (S.load().chat.backend === 'agent' ? chatTurn(text, false, attach) : null),
  provider: () => { const st = S.load(); if (['agent', 'keywords'].includes(st.chat.backend)) return null; const p = LLM.provider(KEYS.envWithKeys(), st.chat); return p ? p.name : null; },
  complete: (system, user, o) => LLM.complete(system, user, KEYS.envWithKeys(), S.load().chat, o) });

// Make a playable sample for a saved look in the background (Teardowns library). Failures are logged; the look stays saved.
function queueLookSample(name) {
  // tests set CI=1 and do not need a sample rendered (tests/studio-mix-looks.test.mjs builds one itself)
  if (process.env.CI && process.env.STUDIO_LOOK_SAMPLE !== '1') return;
  setImmediate(() => {
    try { SLK.buildSample(name); pushState(true); }
    catch (e) { console.error('Look sample for ' + name + ': ' + (e && e.message || e)); pushState(true); }
  });
}

function serveFile(req, res, file, safe = fileHeaders(file)) { // safe: the headers that keep the file safe (kit/studio/file-headers.mjs), sandboxed unless video or audio; Studio's own page passes {}
  for (const [k, v] of Object.entries(safe)) res.setHeader(k, v); // on every answer, a 404 or a 416 too
  let st; try { st = statSync(file); } catch { return json(res, 404, { error: 'not found' }); }
  if (!st.isFile()) return json(res, 404, { error: 'not found' });
  const type = typeOf(file);
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': file.includes(sep + 'jobs' + sep) ? 'no-store' : file.startsWith(join(STUDIO, 'public') + sep) ? 'no-cache' : 'max-age=300' };
  if (new URL(req.url, 'http://x').searchParams.has('download')) headers['content-disposition'] = `attachment; filename="${basename(file)}"`;
  if (range) {
    const start = range[1] ? +range[1] : st.size - +range[2], end = range[1] && range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
    if (start > end || start < 0) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': end - start + 1 });
    return createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...headers, 'content-length': st.size });
  createReadStream(file).pipe(res);
}

async function api(req, res, u) {
  const p = u.pathname, M = req.method;
  if (p === '/api/catalog' && M === 'GET') return json(res, 200, C.catalog({ fresh: u.searchParams.get('fresh') === '1' })); // fresh: after new previews were made
  if (p.startsWith('/api/scenes')) { const r = await sceneApi(req, res, p, M); if (r !== false) return r; }
  if (p === '/api/state' && M === 'GET') return json(res, 200, view(C.load()));
  if (p === '/api/state' && M === 'POST') {
    const patch = await readBody(req);
    const s = C.load(), r = C.applyPatch(s, { ...patch, from: patch.from || 'ui' });
    if (r.errs.length) return json(res, 400, { error: r.errs.join('; '), errs: r.errs });
    C.save(s); pushState();
    // a new point changes what we recommend: the lines rescore by themselves, the suggested clips are found again
    // (only the rules' own clips: clips your agent or a model picked stay, they read the new point from get_cuts)
    if (patch.point !== undefined && r.log.some(l => /^(point:|no point set)/.test(l)) && await refindCuts(s)) {
      return json(res, 200, { ...view(C.load()), log: r.log });
    }
    return json(res, 200, { ...view(s), log: r.log });
  }
  if (p === '/api/upload' && M === 'POST') {
    const kind = u.searchParams.get('kind'), name = safeName(u.searchParams.get('name')), ext = extname(name).toLowerCase();
    if (kind === 'brand') {
      // a brand mark for keyword logos (kit/brands.cjs): kept with the Studio state, for every job; word=<the word>
      const word = String(u.searchParams.get('word') || '').trim().slice(0, 40);
      if (!word) return json(res, 400, { error: 'brand: say which word shows it (word=Skool)' });
      if (!['.svg', '.png', '.webp', '.jpg', '.jpeg'].includes(ext)) return json(res, 400, { error: 'brand: .svg, .png, .webp or .jpg files' });
      mkdirSync(C.brandsDir(), { recursive: true });
      await new Promise((ok, bad) => { const w = createWriteStream(join(C.brandsDir(), name)); req.pipe(w); w.on('finish', ok); w.on('error', bad); req.on('error', bad); });
      const s = update(st => { st.brands = (st.brands || []).filter(x => x.word.toLowerCase() !== word.toLowerCase()).concat({ word, logo: name }); });
      return json(res, 200, { ok: true, path: name, ...view(s) });
    }
    if (kind === 'plate') {
      // the empty room (a short clip or a photo, nobody in it, same camera spot): the clean background for the effects that need the room without the person
      // (Dust away, Room drop, Vertigo zoom, Layer split). Saved as jobs/<job>/plate-user.<ext>; the spoken effects read it (kit/spoken_fx/plate.py).
      const sp = C.load(); if (!sp.job) return json(res, 400, { error: 'name the job first' });
      if (!['.png', '.jpg', '.jpeg', '.webp', ...VIDEO].includes(ext)) return json(res, 400, { error: 'plate: a short video (mp4, mov, webm) or a photo (png, jpg) of the empty room' });
      const dirP = join(ROOT, 'jobs', sp.job); mkdirSync(dirP, { recursive: true });
      const dest = join(dirP, 'plate-user' + ext), t0 = dest + '.part';
      await new Promise((ok, bad) => { const w = createWriteStream(t0); req.pipe(w); w.on('finish', ok); w.on('error', bad); req.on('error', bad); });
      renameSync(t0, dest);
      // the old plate goes only once the new one is in (a failed upload keeps it)
      for (const f of readdirSync(dirP)) if (/^plate-user\./.test(f) && f !== basename(dest)) rmSync(join(dirP, f), { force: true });
      return json(res, 200, { ok: true, path: `jobs/${sp.job}/plate-user${ext}`, ...view(C.load()) });
    }
    if (!['footage', 'reference', 'music'].includes(kind)) return json(res, 400, { error: 'kind: footage, reference, music, plate or brand' });
    if (!(kind === 'music' ? AUDIO : VIDEO).includes(ext)) return json(res, 400, { error: `${kind}: ${(kind === 'music' ? AUDIO : VIDEO).join(', ')} files` });
    if (!C.load().job && kind !== 'reference') return json(res, 400, { error: 'name the job first' });
    // The file streams to a holding name first: a video named by date can take its real name while a big clip is
    // still coming in (kit/studio/core.mjs autoName), so the folder is worked out only once the file is all here.
    const tmp = join(ROOT, 'inbox', 'studio', `.upload-${randomBytes(6).toString('hex')}`);
    mkdirSync(join(ROOT, 'inbox', 'studio'), { recursive: true });
    try { await new Promise((ok, bad) => { const w = createWriteStream(tmp); req.pipe(w); w.on('finish', ok); w.on('error', bad); req.on('error', bad); req.on('aborted', () => bad(new Error('the upload stopped'))); }); }
    catch (e) { rmSync(tmp, { force: true }); throw e; }
    const s0 = C.load(); if (!s0.job && kind !== 'reference') { rmSync(tmp, { force: true }); return json(res, 400, { error: 'name the job first' }); }
    const dir = kind === 'footage' ? join('inbox', 'studio', s0.job) : kind === 'reference' ? join('teardown-in', 'studio', tdJob(s0)) : join('inbox', 'studio', s0.job, 'music');
    mkdirSync(join(ROOT, dir), { recursive: true });
    let relp = join(dir, name).split(sep).join('/');
    // a reference with a file name already there keeps its own file (-2, -3), from Start or Teardowns: one in use is never overwritten, and removing one never deletes another's source
    if (kind === 'reference') for (let i = 2; existsSync(join(ROOT, relp)); i++) relp = join(dir, `${name.slice(0, name.length - ext.length)}-${i}${ext}`).split(sep).join('/');
    renameSync(tmp, join(ROOT, relp));
    // from the Teardowns tab (alone=1): broken down by itself, and the open video keeps its reference and its picks
    if (kind === 'reference' && u.searchParams.get('alone') === '1') return json(res, 200, { ok: true, path: relp, ...view(addLocalRef(relp, name, { alone: true, style: String(u.searchParams.get('style') || '').trim().slice(0, 60) || null })) });
    if (kind === 'reference') return json(res, 200, { ok: true, path: relp, ...view(addLocalRef(relp, name)) });
    let radd = null;
    const s = update(st => {
      if (kind === 'footage') radd = C.addFootage(st, relp);
      if (kind === 'music') { st.music.upload = relp; st.music.bed = 'upload'; }
    });
    if (radd && radd.reset) { C.applyPatch(s, { reply: radd.note, from: 'studio', kind: 'action' }); C.save(s); pushState(); }
    return json(res, 200, { ok: true, path: relp, ...(radd && radd.reset ? { reset: true, note: radd.note } : {}), ...view(s) });
  }
  // Record now (kit/studio/record.mjs): start, numbered chunks while filming, finish converts to mp4
  if (p === '/api/record/start' && M === 'POST') { const b = await readBody(req); const id = update(st => REC.start(st, b)); return json(res, 200, { id, ...view(C.load()) }); }
  if (p === '/api/record/chunk' && M === 'POST') {
    const id = +u.searchParams.get('id'), sq = +u.searchParams.get('seq');
    const buf = await readRaw(req, REC.MAX_CHUNK);
    try { return json(res, 200, REC.chunk(id, sq, buf)); } catch (e) { return json(res, e.code || 500, { error: e.message, ...(e.next != null ? { next: e.next } : {}) }); }
  }
  if (p === '/api/record/finish' && M === 'POST') {
    const b = await readBody(req), id = +b.id;
    try { REC.finish(id, b, fn => update(fn)); } catch (e) { return json(res, e.code || 500, { error: e.message }); }
    return json(res, 202, { id, ...view(C.load()) });
  }
  if (p === '/api/record/abort' && M === 'POST') { const b = await readBody(req); const s = update(st => { REC.abort(st, +b.id); }); return json(res, 200, view(s)); }
  if (p === '/api/record/take' && M === 'POST') { const b = await readBody(req); try { const s = update(st => { REC.act(st, +b.id, b.action); }); return json(res, 200, view(s)); } catch (e) { return json(res, e.code || 500, { error: e.message }); } }
  if (p === '/api/record/takes' && M === 'GET') return json(res, 200, { takes: REC.list(C.load()) });
  // the Recording tab: every take across videos, and Use in this video / Use in a new video (kit/studio/recordings.mjs)
  // the menu's animated previews: how many are missing, and Make missing previews (kit/studio/previews.mjs)
  if (p.startsWith('/api/preview/overlay/') && LIVE.route(p, M, res)) return; // the live text preview (kit/studio/preview.mjs)
  if (p.startsWith('/api/sample') && await (await import('./step-sample.mjs')).route({ ROOT, C, json, serveFile }, p, M, u, req, res)) return; // the live sample on every step
  if (p === '/api/previews' && M === 'GET') return json(res, 200, PREVIEWS.status());
  if (p === '/api/previews/make' && M === 'POST') return json(res, 200, PREVIEWS.start(() => C.catalog({ fresh: true }))); // new previews show without a restart
  if (p === '/api/recordings' && M === 'GET') return json(res, 200, { recordings: RECS.list(C.load()) });
  if (p === '/api/recordings/use' && M === 'POST') {
    const b = await readBody(req);
    try {
      RECS.found(b.file);
      const busy = !b.newVideo && busyWith(C.load()); if (busy) return json(res, 409, { error: `${busy}. Let it finish, then add the take.` });
      if (b.newVideo) switchVideo({ name: b.name || '', keepLook: true });
      const s = update(st => { RECS.use(st, b.file); });
      return json(res, 200, view(s));
    } catch (e) { return json(res, e.code || 500, { error: e.message }); }
  }
  // Scripts (kit/studio/scripts.mjs): per job, in jobs/.studio/scripts/<job>/
  if (p.startsWith('/api/scripts')) {
    const job = C.load().job, touch = () => update(st => { st.scriptsAt = Date.now(); });
    try {
      if (p === '/api/scripts' && M === 'GET') return json(res, 200, { scripts: SC.list(job) });
      if (p === '/api/scripts/get' && M === 'GET') return json(res, 200, { script: SC.get(job, u.searchParams.get('id')) });
      if (!job) return json(res, 400, { error: 'name the reel first' });
      if (p === '/api/scripts' && M === 'POST') { const b = await readBody(req); const sc = SC.write(job, { id: b.id, title: b.title, text: b.text, wpm: b.wpm, by: b.id ? undefined : 'you' }); touch(); return json(res, 200, { script: sc, ...view(C.load()) }); }
      if (p === '/api/scripts/action' && M === 'POST') {
        const b = await readBody(req); let sc = null;
        if (b.action === 'delete') SC.remove(job, b.id); else if (b.action === 'duplicate') sc = SC.duplicate(job, b.id); else if (b.action === 'rename') sc = SC.rename(job, b.id, b.title);
        else return json(res, 400, { error: 'action: delete, duplicate or rename' });
        touch(); return json(res, 200, { script: sc, ...view(C.load()) });
      }
      if (p === '/api/scripts/from-reference' && M === 'POST') {
        const b = await readBody(req), s = C.load(), ref = C.refContext(s).active;
        if (!ref) return json(res, 400, { error: 'break down a reference first' });
        const ask = `Write a script from this reference${b.topic ? ' about ' + String(b.topic).slice(0, 300) : ''}: match its structure, hook, pacing and beat timestamps, ${Math.round(ref.seconds || (ref.summary && ref.summary.seconds) || 30) || 30} seconds long. Save it with write_script.\nReference teardown: ${JSON.stringify(ref).slice(0, 6000)}`;
        return json(res, 200, await chatTurn(ask));
      }
    } catch (e) { return json(res, e.code || 500, { error: e.message }); }
  }
  if (p === '/api/footage/url' && M === 'POST') { const b = await readBody(req); const id = addFootageLink(b.url); return json(res, 202, { id, ...view(C.load()) }); }
  if (p === '/api/footage/import' && M === 'POST') {
    const b = await readBody(req), id = +b.id;
    if (b.action === 'cancel') { const ac = imports.get(id); if (ac) ac.abort(); }
    else if (b.action === 'dismiss') update(st => { st.imports = (st.imports || []).filter(x => x.id !== id || x.status === 'downloading'); });
    else return json(res, 400, { error: 'action: cancel or dismiss' });
    return json(res, 200, view(C.load()));
  }
  if (p === '/api/connect' && M === 'GET') {
    const url = `http://${req.headers.host}`;
    return json(res, 200, { agents: AGT.setups({ url }), prompt: AGT.setupPrompt({ url }), install: AGT.INSTALL_LINE, selected: S.load().agent, agent: CH.presence(), name: AGT.NAME, say: AGT.SAY });
  }
  if (p === '/api/setup' && M === 'GET') { const st = setupStatus(u.searchParams.has('fresh')); return json(res, 200, u.searchParams.has('agent') ? st : setupForPage(st)); }
  // ---------- footage player and the Cut step ----------
  if (p === '/api/footage/info' && M === 'GET') {
    const s = C.load(), rel = u.searchParams.get('path'); if (!okFootage(s, rel)) return json(res, 404, { error: 'not in the footage' });
    const info = MEDIA.probe(rel), want = MEDIA.needsProxy(info, rel), px = want ? MEDIA.proxy(rel, () => pushState()) : null;
    const tx = (s.tx || {})[rel] || (MEDIA.transcript(rel) ? { status: 'ready' } : null);
    return json(res, 200, { path: rel, info, proxy: px ? { status: px.status, url: px.status === 'ready' ? '/api/footage/proxy?path=' + encodeURIComponent(rel) : null } : null, tx });
  }
  if (p === '/api/footage/proxy' && M === 'GET') { const s = C.load(), rel = u.searchParams.get('path'); if (!okFootage(s, rel)) return json(res, 404, { error: 'not in the footage' }); const f = MEDIA.proxyPath(rel); return f ? serveFile(req, res, f) : json(res, 404, { error: 'no preview copy yet' }); }
  if (p === '/api/footage/peaks' && M === 'GET') { const s = C.load(), rel = u.searchParams.get('path'); if (!okFootage(s, rel)) return json(res, 404, { error: 'not in the footage' }); const pk = await MEDIA.peaks(rel); return json(res, 200, pk || { n: 0, seconds: null, peaks: null, error: 'no waveform (ffmpeg is missing or the file has no sound)' }); }
  if (p === '/api/cut/transcribe' && M === 'POST') { const b = await readBody(req), s = C.load(), rel = cutSource(s, b.path); if (!rel) return json(res, 400, { error: 'add footage first' }); startTranscribe(rel); return json(res, 202, view(C.load())); }
  if (p === '/api/cut/transcript' && M === 'GET') {
    const s = C.load(), rel = cutSource(s, u.searchParams.get('path')); if (!rel) return json(res, 400, { error: 'add footage first' });
    const t = MEDIA.transcript(rel); if (!t) return json(res, 200, { path: rel, words: null, ready: false, tx: (s.tx || {})[rel] || null });
    return json(res, 200, { path: rel, duration: t.duration, words: t.words, sentences: CUT.sentences(t.words).map(x => ({ i: x.i, start: x.start, end: x.end, text: x.text })), marks: CUT.marks(t.words) });
  }
  if (p === '/api/cut' && M === 'GET') {
    const s = C.load(), v = cutView(s), t = v.source && MEDIA.transcript(v.source);
    v.point = s.point || '';
    // the Pacing choice, as the state view gives it (get_cuts returns it as pacing)
    if (!v.error) { let comp = { args: [] }; try { comp = C.compose(s, { refPack: refPackName(s) }); } catch {} v.pacing = pacingFor(v, comp).id; }
    return json(res, 200, { ...v, lengthSeconds: Object.fromEntries(Object.entries(CUT.FORMATS).map(([k, f]) => [k, f.lengths])), sentences: t ? CUT.sentences(t.words).map(x => ({ i: x.i, start: x.start, end: x.end, text: x.text })) : null });
  }
  // the stitched previews of the Cut step: for every clip, the stretches of the take it plays, in order, with the
  // quiet the Pacing choice takes out (kit/studio/pacing.mjs). The page plays them back to back on the take itself
  if (p === '/api/cut/preview' && M === 'GET') {
    const s = C.load(), rel = cutSource(s, u.searchParams.get('path')); if (!rel) return json(res, 400, { error: 'add footage first' });
    return json(res, 200, await previewOf(s, rel));
  }
  if (p === '/api/cut/output' && M === 'POST') {
    const b = await readBody(req), s = C.load();
    if (b.reset) { const s2 = update(x => { x.output = null; }); return json(res, 200, view(s2)); }
    const { source, ...patch } = b, r = CUT.normalize(outputOf(s), patch); if (r.errs.length) return json(res, 400, { error: r.errs.join('; ') });
    const s2 = update(x => { x.output = r.output; if (source && okFootage(x, source)) x.cut = x.cut && x.cut.source === source ? x.cut : { source, candidates: [], scoredBy: null }; });
    return json(res, 200, view(s2));
  }
  if (p === '/api/cut/find' && M === 'POST') {
    const b = await readBody(req), s = C.load(), rel = cutSource(s, b.path); if (!rel) return json(res, 400, { error: 'add footage first' });
    if (!['auto', 'rules', 'model', 'agent'].includes(b.scorer || 'auto')) return json(res, 400, { error: 'scorer: auto, rules, model or agent' });
    if (!MEDIA.transcript(rel)) { update(x => { x.cut = { source: rel, candidates: [], scoredBy: null, pending: 'transcript' }; }); startTranscribe(rel, () => findCuts(rel, b.scorer || 'auto').catch(e => console.error(e.message))); return json(res, 202, { transcribing: true, ...view(C.load()) }); }
    const who = await findCuts(rel, b.scorer || 'auto'); return json(res, 200, { scorer: who, ...view(C.load()) });
  }
  if (p === '/api/cut/edit' && M === 'POST') { const b = await readBody(req); return json(res, 200, view(await editCut(b))); }
  if (p === '/api/cut/set' && M === 'POST') { const b = await readBody(req); return json(res, 200, view(await setCuts(b))); }
  if ((p === '/api/cut/render' || p === '/api/lines/render') && M === 'POST') {
    const b = await readBody(req); answerGate(b);
    const s = C.load(), ids = Array.isArray(b.ids) ? b.ids : null;
    const bites = p === '/api/lines/render';
    const selection = bites ? await biteSelection(s, ids, b.path) : s.cut;
    const keep = selectCuts(s, selection, ids), plain = b.only === 'file', master = !gated() && !plain;
    renderPreflight(s, master, b.memory, renderChecks);
    if (master) sbGateErr(s);
    const r = cutSteps(s, selection.source, keep), kind = bites ? 'bites' : 'cuts';
    const steps = plain ? r.steps.filter(x => x[1][0] === 'extract') : [...(master ? renderSteps(s, b.memory).steps : []), ...r.steps];
    runTask(kind, () => steps, () => ({ [kind]: r.plan.map(x => ({ ...x, outputs: C.outputsOf({ job: x.job }) })), copiedTo: plain ? [] : copyRenders(r.plan.flatMap(x => C.outputsOf({ job: x.job }).slice(0, 1))) }));
    return json(res, 202, { plan: r.plan, ...view(C.load()) });
  }
  if (await FOLDERS(p, M, u, req, res)) return;
  if (await BRL.route(p, M, u, req, res)) return;
  if (await POSTR.route(p, M, u, req, res)) return;
  if (await HL.route(p, M, u, req, res)) return;
  if (PUB && await PUB.route(p, M, u, req, res)) return;
  if (PLAN && await PLAN.route(p, M, u, req, res)) return;
  if (await SIZER.route(p, M, u, req, res)) return;
  if (await RTI.route(p, M, u, req, res)) return;
  if (p === '/api/lines' && M === 'GET') return json(res, 200, await linesView(C.load(), u.searchParams.get('path')));
  if (p === '/api/lines' && M === 'POST') { const b = await readBody(req); const r = await editLines(b); return json(res, 200, { lines: r.view, ...view(r.s) }); }
  if (p === '/api/footage/move' && M === 'POST') {
    const b = await readBody(req);
    const s = update(st => {
      if (Array.isArray(b.order)) { const same = b.order.length === st.footage.length && b.order.every(f => st.footage.includes(f)); if (!same) throw bad('order: every footage path once'); st.footage = b.order.slice(); return; }
      const k = st.footage.indexOf(b.path); if (k < 0) throw Object.assign(new Error('not in the footage'), { code: 404 });
      const j = Math.max(0, Math.min(st.footage.length - 1, b.to != null ? +b.to : k + (b.dir > 0 ? 1 : -1))); const [f] = st.footage.splice(k, 1); st.footage.splice(j, 0, f);
    });
    return json(res, 200, view(s));
  }
  if (p === '/api/teardowns/bank' && M === 'GET') return json(res, 200, { dir: TB.bankDir(), teardowns: TB.index() });
  { const m = p.match(/^\/api\/teardowns\/bank\/([a-z0-9_-]+)\/file\/([A-Za-z0-9._-]+\.(?:jpg|png))$/); if (m && M === 'GET') { const f = join(TB.bankDir(), m[1], m[2]); return existsSync(f) ? serveFile(req, res, f) : json(res, 404, { error: 'not found' }); } }
  if (p.startsWith('/api/teardowns/bank/') && M === 'GET') {
    try { const t = TB.get(decodeURIComponent(p.slice('/api/teardowns/bank/'.length))); return json(res, 200, { teardown: { ...t, words: undefined, lines: TB.lines(t.words) } }); }
    catch (e) { return json(res, e.code || 500, { error: e.message }); }
  }
  { const m = p.match(/^\/api\/teardowns\/bank\/([a-z0-9_-]+)\/listen$/); if (m && M === 'POST') {
    try { const t = TB.get(m[1]); const base = { root: ROOT, url: t.url, site: t.site, title: t.title, out: t.teardown, file: t.video, seconds: t.seconds };
      const r = bankListen(t.slug, base, t.words); return json(res, 202, { slug: t.slug, status: (r && r.status) || 'running', wordsFrom: t.wordsFrom || null }); }
    catch (e) { return json(res, e.code || 500, { error: e.message }); } } }
  if (p === '/api/teardowns/bank/save' && M === 'POST') {
    const b = await readBody(req);
    try { const row = TB.save(String(b.slug || ''), b); update(x => { x.bankAt = Date.now(); }); return json(res, 200, { teardown: row }); }
    catch (e) { return json(res, e.code || 500, { error: e.message }); }
  }
  if (p === '/api/reference/script' && M === 'POST') {
    const s = C.load(); if (!s.job) return json(res, 400, { error: 'name the job first' });
    const sc = pullScript(s); if (sc) return json(res, 200, { script: sc, ...view(C.load()) });
    const file = s.reference && s.reference.file; if (!file || !existsSync(join(ROOT, file))) return json(res, 400, { error: 'add a reference first' });
    startTranscribe(file, () => { try { pullScript(C.load()); } catch (e) { console.error(e.message); } });
    return json(res, 202, { transcribing: true, ...view(C.load()) });
  }
  if (p === '/api/scripts/adapt' && M === 'POST') {
    const b = await readBody(req), s = C.load(), topic = String(b.topic || '').trim().slice(0, 300);
    if (!s.job) return json(res, 400, { error: 'name the job first' }); if (!topic) return json(res, 400, { error: 'say your topic' });
    const r = await adaptScript(s, String(b.id || ''), topic); return json(res, 200, { ...r, ...view(C.load()) });
  }
  // Fix buttons (kit/studio/fixes.mjs). Install: the same step as setup (kit/setup.mjs --only <step>, nothing else), then a
  // fresh look at the tools and the setup list, so the page updates without a restart. /api/tools/install is the old name.
  if ((p === '/api/fix/install' || p === '/api/tools/install') && M === 'POST') {
    const b = await readBody(req), id = String(b.id || b.tool || ''), step = FX.stepOf(id);
    if (!step) return json(res, 400, { error: `Studio cannot install ${FX.describe(id) ? FX.describe(id).label : 'that'} by itself. Your agent can.` });
    runTask('install', () => [[process.env.STUDIO_SETUP || 'kit/setup.mjs', ['--only', step]]], () => {
      if (['python', 'rea'].includes(step)) rmSync(toolsFailed(), { force: true });
      const t = F.tools({ fresh: true }), st = setupStatus(true), item = st.items.find(x => x.id === id);
      return { fix: id, tool: id, ready: !!(item && item.status === 'ready'), ytdlp: t.ytdlp ? t.ytdlp.version : null, instaloader: t.instaloader };
    });
    task.fix = id;
    return json(res, 202, view(C.load()));
  }
  // Send to my agent: the fix's instruction goes to the connected terminal agent through the Studio chat channel
  if (p === '/api/fix/send' && M === 'POST') {
    const b = await readBody(req), text = FX.prompt(String(b.id || ''));
    if (!text) return json(res, 400, { error: 'Nothing to send for that.' });
    if (S.load().chat.backend !== 'agent') return json(res, 400, { error: 'Connect your agent first (Connect agent, top right).' });
    // the page shows the short ask (attach.kind fix); the agent reads the whole instruction
    return json(res, 200, await chatTurn(text, false, { kind: 'fix', fix: String(b.id), label: FX.describe(String(b.id)).label }));
  }
  if (p === '/api/footage/remove' && M === 'POST') { const b = await readBody(req); const s = update(st => { const n = (st.footage || []).length, stamp = C.draftStamp(st); st.footage = st.footage.filter(f => f !== b.path); if (st.footage.length !== n) C.onFootageListChanged(st, { stamp }); }); return json(res, 200, view(s)); }
  if (p === '/api/reference' && M === 'POST') {
    const b = await readBody(req), s = C.load();
    if (b.url || b.urls) { const added = addLinks([].concat(b.urls || [], b.url || [])); return json(res, 202, { added, ...view(C.load()) }); }
    // an uploaded file is in the queue already: this reads it again, never twice at once
    const up = (s.reference.queue || []).find(x => x.id === s.reference.active && x.local);
    if (up) { if (!C.REF_READING.includes(up.status)) { setItem(up.id, x => { x.status = 'queued'; x.error = null; x.progress = 0; delete x.stages; }); setImmediate(pump); } return json(res, 202, view(C.load())); }
    const t = teardownSteps(s);
    const run = STG.newRun(), stages = () => STG.view(run, { skip: ['download'] });
    STG.feed(run, 'stage cuts', Date.now());
    update(st => { st.reference.status = 'running'; st.reference.url = null; st.reference.out = t.out; st.reference.stages = stages(); C.syncRefFont(st); /* as a link does when it is added: what you pick while the file is read is yours */ });
    runTask('teardown', () => t.steps, () => {
      const recipe = join(ROOT, t.out, 'Reel.md');
      if (!existsSync(recipe)) throw new Error('teardown wrote no Reel.md');
      const ex = C.extract(recipe);
      STG.finish(run, Date.now());
      update(st => { st.reference.status = 'ready'; st.reference.stages = stages(); st.reference.extracted = ex; st.reference.out = t.out; st.reference.contact = existsSync(join(ROOT, t.out, 'contact.jpg')) ? `${t.out}/contact.jpg`.split(sep).join('/') : null; st.reference.auto = null; C.setReferenceLook(st); });
      return { extracted: ex };
    }, { line: l => { toolsNote(l); if (STG.feed(run, l, Date.now())) update(st => { st.reference.stages = stages(); }); },
      end: status => { if (status === 'failed') recheckSetup(); if (status !== 'done') update(st => { C.settleReference(st); if (status === 'cancelled') delete st.reference.stages; else { STG.fail(run, Date.now()); st.reference.stages = stages(); } }); } }); // failed or cancelled: not "running" forever
    return json(res, 202, view(C.load()));
  }
  if (p === '/api/reference/url' && M === 'POST') {
    const b = await readBody(req);
    if (b.mode) update(st => { C.applyPatch(st, { reference: { mode: b.mode } }); });
    const added = addLinks([].concat(b.urls || [], b.url || []).flatMap(x => String(x).split(/\n+/)), { alone: !!b.alone });
    return json(res, 202, { added, ...view(C.load()) });
  }
  if (p === '/api/reference/item' && M === 'POST') {
    const b = await readBody(req), id = +b.id, s = C.load(), it = (s.reference.queue || []).find(x => x.id === id);
    if (!it) return json(res, 404, { error: `no reference ${id}` });
    if (b.action === 'use') { if (it.status !== 'ready') return json(res, 400, { error: 'that reference is not broken down yet' }); update(st => { const x = st.reference.queue.find(q => q.id === id); delete x.note; useItem(st, x); RFX.carry(st); }); }
    else if (b.action === 'retry') { if (['downloading', 'tearing'].includes(it.status)) return json(res, 409, { error: 'it is running' }); setItem(id, x => { x.status = 'queued'; x.error = null; x.progress = 0; delete x.stages; if (x.local) return; const c = F.classify(x.url); const miss = c.ok ? F.missingFor(c, F.tools({ fresh: true })) : c.error; if (miss) { x.status = 'failed'; x.error = miss; } }); setImmediate(pump); }
    else if (b.action === 'remove') {
      const refTask = refTasks.get(id);
      if (refTask && refTask.status === 'running') { refTask.cancel = true; refTask.proc && refTask.proc.kill('SIGTERM'); }
      if (it.file && b.deleteFile !== false) rmSync(resolve(ROOT, it.file), { force: true });
      update(st => { st.reference.queue = st.reference.queue.filter(x => x.id !== id); if (st.reference.active === id) { C.undoReferenceLook(st); } if (st.reference.active === id) { st.reference = { ...st.reference, active: null, file: null, url: null, status: 'none', out: null, extracted: null, applied: false, contact: null, stages: null }; } C.syncRefFont(st); });
    } else return json(res, 400, { error: 'action: use, retry or remove' });
    return json(res, 200, view(C.load()));
  }
  if (p === '/api/reference/clear' && M === 'POST') {
    // Clear reference: the reference and every pick it added go, as one undo ({ undo: true } puts it all back)
    const b = await readBody(req).catch(() => ({}));
    if (b.undo) { const s0 = C.load(); if (!s0.undoRef) return json(res, 400, { error: 'nothing to undo' });
      const st = update(x => { const u = x.undoRef; x.reference = u.reference; x.picks = u.picks; x.pack = u.pack; x.music = u.music; if (u.sound) x.sound = u.sound; if (u.pace) x.pace = u.pace; if (u.fontLock !== undefined) x.fontLock = u.fontLock; if ('boost' in u) x.boost = u.boost; if ('entranceLock' in u) x.entranceLock = u.entranceLock; delete x.undoRef; }); return json(res, 200, { ...view(st), note: 'The reference is back, with its picks.' }); }
    const s0 = C.load(); if (!s0.reference.extracted && !s0.reference.file && !s0.reference.url) return json(res, 400, { error: 'no reference to clear' });
    let n = 0;
    const st = update(x => { x.undoRef = JSON.parse(JSON.stringify({ reference: x.reference, picks: x.picks, pack: x.pack || null, music: x.music, sound: x.sound, pace: x.pace, fontLock: !!x.fontLock, boost: x.boost ?? null, entranceLock: !!x.entranceLock }));
      n = C.undoReferenceLook(x);
      x.reference = { ...x.reference, active: null, file: null, url: null, status: 'none', out: null, extracted: null, applied: false, contact: null, added: [], prev: null, auto: null, stages: null }; C.syncRefFont(x); });
    return json(res, 200, { ...view(st), note: `Cleared the reference${n ? ` and the ${n} pick${n === 1 ? '' : 's'} it added` : ''}. Undo puts it back.` });
  }
  // the one button under "Your saved look is in use, not the reference's": the board is set from the reference alone
  // (kit/studio/reference.mjs useReferenceLook). Undo on the page puts the earlier look back.
  if (p === '/api/reference/use-look' && M === 'POST') {
    let r; const st = update(x => { r = C.applyPatch(x, { useReferenceLook: true }); });
    return json(res, 200, { ...view(st), log: r.log, note: r.noop ? "The reference's look is already in use." : "Switched to the reference's look. Undo brings your saved look back." });
  }
  // fix the text of a title the breakdown may have misread, before a draft: { n, text } rewrites that title in the
  // reference's Reel.md (kit/studio/reference.mjs fixTitleText) and reads the recipe again
  if (p === '/api/reference/title' && M === 'POST') {
    const b = await readBody(req), s0 = C.load(), out = s0.reference && s0.reference.out, recipe = out ? join(ROOT, out, 'Reel.md') : null;
    if (!recipe || !existsSync(recipe) || !s0.reference.extracted) return json(res, 400, { error: 'Add a reference and let us break it down first.' });
    try {
      const fx = C.fixTitleText(recipe, +b.n, b.text), ex = C.extract(recipe);
      const st = update(x => { x.reference.extracted = ex; const it = (x.reference.queue || []).find(q => q.id === x.reference.active && q.out === out); if (it) it.extracted = ex; });
      return json(res, 200, { ...view(st), title: fx, note: `Title ${fx.n} saved.` });
    } catch (e) { return json(res, e.code || 500, { error: e.message }); }
  }
  if (p === '/api/reference/apply' && M === 'POST') {
    const s = C.load(), ex = s.reference.extracted; if (!ex) return json(res, 400, { error: 'tear down a reference first' });
    const b = await readBody(req).catch(() => ({})), cat = C.catalog();
    const picks = Array.isArray(b.refs) ? Object.fromEntries(b.refs.filter(r => cat.items[r]).map(r => [r, 'allow'])) : C.referencePicks(ex, b.kinds || null, cat);
    const patch = { picks, ...(ex.music.bed && cat.beds.some(b => b.id === ex.music.bed) ? { music: { bed: ex.music.bed } } : {}), ...(ex.preset && cat.packs.some(x => x.name === ex.preset) ? { pack: ex.preset } : {}) };
    if (Array.isArray(b.refs) || b.kinds) { delete patch.music; delete patch.pack; }
    // what Influence adds, so Clear reference can take exactly that back out
    const had = new Set(Object.entries(s.picks).flatMap(([k, v]) => (v.allow || []).map(id => `${k}:${id}`)));
    const prev = { pack: s.pack || null, bed: s.music && s.music.bed };
    const r = C.applyPatch(s, patch); s.reference.applied = true;
    s.reference.added = [...new Set([...(s.reference.added || []), ...Object.keys(picks).filter(x => !had.has(x))])];
    s.reference.prev = s.reference.prev || { ...(patch.pack ? { pack: prev.pack } : {}), ...(patch.music ? { bed: prev.bed } : {}) };
    C.save(s); pushState();
    return json(res, 200, { ...view(s), log: r.log, errs: r.errs });
  }
  if (p === '/api/draft' && M === 'POST') {
    // { plan: true } from the builder's Make my video: a session with no plan of its own keeps the plan read from it, as
    // it is (nothing is applied again, so classic picks keep who made them), and the draft writes it beside the cut
    const b = await readBody(req).catch(() => ({})); answerGate(b, true);
    if (b && b.plan === true) update(x => { if (!x.videoPlan) x.videoPlan = { ...VP.normalize(planOf(x, C.catalog())), guessed: true }; });
    if (gated() || C.load().pace?.energy) update(BD.brainDefaults); // the energy's pace, music and sound, on fields you have not set (kit/studio/brain-defaults.mjs)
    const s = C.load();
    const d = draftSteps(s); // footage first, then a missing repo link, so an empty job says that before a missing tool
    if (b && b.by === 'agent') planGateErr(s);
    const miss = needFor('draft'); if (miss) return json(res, 400, miss);
    // the words are still being read: the draft waits for our clips instead of quietly using the whole take
    if (wordsPending(s)) { if (task && task.status === 'running') return json(res, 409, { error: `busy: ${task.kind} is running` }); update(x => { x.draftWaiting = b && b.auto === true ? 'auto' : b && b.by === 'agent' ? 'agent' : true; delete x.draftNote; }); readOnLand({ now: true }); const v = view(C.load()); return json(res, 202, v.state.draftWaiting ? { ...v, waiting: 'words' } : v); } // (a read that failed at once has started the draft already)
    { const rel = autoTake(s), lost = !!rel && ((s.tx || {})[rel] || {}).status === 'failed'; if (lost || s.draftNote) update(x => { if (lost) x.draftNote = NO_WORDS; else delete x.draftNote; }); } // the read failed earlier: say why this draft is the whole take
    beginDraft(s, d, b && b.auto === true);
    return json(res, 202, { ...view(C.load()), from: d.from, effectWarnings: RFX.warnings(C.load()) });
  }
  // ---------- pieces and the Combo (kit/studio/pieces.mjs) ----------
  if (p === '/api/pieces' && M === 'GET') { const s = C.load(), rel = cutSource(s, u.searchParams.get('path')); if (!rel) return json(res, 400, { error: 'add footage first' });
    const L = await linesOf(rel); if (!L) return json(res, 200, { source: rel, pending: 'transcript', pieces: [], cats: PIECES.CATS, topics: [], combo: { ids: [], reasons: {}, by: null, seconds: 0 } });
    return json(res, 200, piecesOf(C.load(), rel)); }
  if (p === '/api/pieces' && M === 'POST') {
    // { choose: true } Let AI choose; { ids, reasons, by } your Combo; { add, remove, move: { id, to } } one piece;
    // { clear: true }; { cats: { <piece id>: category } } move pieces to another category (null puts the rules' back)
    const b = await readBody(req), s0 = C.load(), rel = cutSource(s0, b.path); if (!rel) return json(res, 400, { error: 'add footage first' });
    if (!(await linesOf(rel))) return json(res, 400, { error: 'we need the words of the take first (open the Cut step, or get_cuts find true)' });
    const P = piecesOf(s0, rel), by = Object.fromEntries(P.pieces.map(x => [x.id, x])), who = b.by ? CH.prettyName(String(b.by)) : 'you';
    for (const id of [...(Array.isArray(b.ids) ? b.ids : []), b.add, b.remove, b.move && b.move.id].filter(x => x != null)) if (!by[id]) return json(res, 400, { error: `no piece ${id} (get_pieces lists them)` });
    if (b.cats) for (const [id, c] of Object.entries(b.cats)) { if (!by[id]) return json(res, 400, { error: `no piece ${id}` }); if (c !== null && !PIECES.CAT_IDS.includes(c)) return json(res, 400, { error: `category: ${PIECES.CAT_IDS.join(', ')}` }); }
    let note = null;
    update(st => { st.pieces = st.pieces || {}; const x = st.pieces[rel] = { ...piecesState(st, rel) }; x.ids = [...(x.ids || [])]; x.reasons = { ...(x.reasons || {}) }; x.cats = { ...(x.cats || {}) };
      if (b.cats) for (const [id, c] of Object.entries(b.cats)) { if (c === null) delete x.cats[id]; else x.cats[id] = c; }
      if (b.choose) { const ch = PIECES.choose(piecesOf(st, rel).pieces, CUT.bestRange(outputOf(st))); x.ids = ch.ids; x.reasons = ch.reasons; x.by = 'ai'; note = `Picked ${ch.ids.length} lines, ${Math.round(ch.seconds)} s, for your clip. Drag to reorder, click x to drop.`; }
      if (Array.isArray(b.ids)) { x.ids = [...new Set(b.ids.map(String))]; x.reasons = b.reasons && typeof b.reasons === 'object' ? Object.fromEntries(Object.entries(b.reasons).filter(([k]) => x.ids.includes(k)).map(([k, v]) => [k, String(v).replace(/\u2014/g, ', ').slice(0, 160)])) : {}; x.by = who === 'you' ? 'you' : who;
        if (who !== 'you') C.applyPatch(st, { reply: `I picked the lines for your clip: ${x.ids.length} line${x.ids.length === 1 ? '' : 's'}.`, from: 'assistant', kind: 'action' }); }
      if (b.add != null && !x.ids.includes(b.add)) { x.ids.push(String(b.add)); x.by = x.by === 'ai' ? 'ai, changed by you' : x.by || 'you'; }
      if (b.remove != null) { x.ids = x.ids.filter(i => i !== b.remove); delete x.reasons[b.remove]; }
      if (b.move) { const k = x.ids.indexOf(b.move.id); if (k >= 0) { x.ids.splice(k, 1); x.ids.splice(Math.max(0, Math.min(x.ids.length, +b.move.to || 0)), 0, b.move.id); } }
      if (b.clear) { x.ids = []; x.reasons = {}; x.by = null; }
      // your own clip moves on unless you untick it on the Cut step (off: true); picking lines again turns it back on
      if (b.off !== undefined) x.off = !!b.off; else if (b.choose || Array.isArray(b.ids) || b.add != null) delete x.off;
      if (!x.off) delete x.off;
      if (!gated() && !x.off && x.ids.length && (b.choose || Array.isArray(b.ids) || b.add != null || b.off === false)) st.finish.from = 'pieces';
      // themes your agent named for this take ([{ label, lines: [line numbers or ids] }]); [] goes back to the local rules
      if (Array.isArray(b.topics)) { const L = LINES.get(rel).lines, list = b.topics.length ? TOPICS.readTopics(b.topics, L) : null; st.topics = st.topics || {};
        if (list) st.topics[rel] = { key: txKey(L), by: who === 'you' ? 'you' : who, list }; else { delete st.topics[rel]; if (b.topics.length) throw Object.assign(new Error('topics: 2 to 5 themes, each { label: 2 to 5 words, lines: [line numbers] }'), { code: 400 }); } }
      if ((b.add != null || b.remove != null || b.move) && x.by === 'ai') x.by = 'ai, changed by you';
    });
    if (b.cats) await refindCuts(C.load(), rel); // the full edit is the Best lines, so it follows a line you moved
    const s1 = C.load(); return json(res, 200, { ...view(s1), pieces: piecesOf(s1, rel), note });
  }
  if (p === '/api/outputs' && M === 'GET') return json(res, 200, outputsLib(C.load(), u.searchParams.get('all') === '1'));
  if (p === '/api/edit' && M === 'GET') { const v = view(C.load()); return json(res, 200, { edit: v.edit, combo: v.combo, point: v.state.point || '', finish: v.state.finish, sizes: v.sizes.list.filter(z => z.on).map(z => ({ size: z.size, for: z.use, file: SIZES.nameOf(z.id) })), referenceMode: v.state.reference.mode, styleLook: v.state.styleLook || null, styleLooks: v.styleLooks, match: v.match }); }
  if (p === '/api/render' && M === 'POST') {
    // the one Render: the reel (from the draft), and in the same run the exports you ticked in Finish: each piece as its
    // own reel (clips) or as a plain clip (plain). Body { exports: { reel, clips, plain } } overrides finish for this run.
    const b = await readBody(req).catch(() => ({})), s0 = (answerGate(b), await BRL.redrawn(), C.load());
    if (gated()) sbGateErr(s0);
    const fin = { ...C.defaultState().finish, ...(s0.finish || {}), ...(b.exports && typeof b.exports === 'object' ? Object.fromEntries(['reel', 'clips', 'plain'].filter(k => b.exports[k] !== undefined).map(k => [k, !!b.exports[k]])) : {}) };
    if (!fin.reel && !fin.clips && !fin.plain) return json(res, 400, { error: 'pick something to make: the reel, clips or plain clips' });
    const combo = comboOf(s0,false); // independent clips keep the selected ranges and get their own book plan
    if (!fin.reel && !combo.pieces.length) return json(res, 400, { error: 'keep a clip on the Cut step first, or turn the reel back on' });
    const master = fin.reel || (!gated() && fin.clips);
    const mem = renderPreflight(s0, master, b.memory, renderChecks);
    if (!gated() && master) sbGateErr(s0);
    if (!fin.reel) {
      txGateErr(s0, { render: true }); // clips are cut from the words too: same transcript sign-off as the reel
      const x = exportSteps(s0, combo, fin);
      runTask('render', () => [...(!gated() && fin.clips ? renderSteps(s0, b.memory).steps : []), ...x.steps], () => ({ cuts: x.plan.map(y => ({ ...y, outputs: C.outputsOf({ job: y.job }) })), plain: x.plain || [], copiedTo: copyRenders(x.plan.flatMap(y => C.outputsOf({ job: y.job }).slice(0, 1))) }));
      return json(res, 202, { ...view(C.load()), exports: fin, plan: x.plan });
    }
    const s = s0; neededErr(s);
    const r = renderSteps(s, b.memory), xs = exportSteps(s, combo, fin);
    // a render with a worse cutout than the full one is told to the person first (in the chat, by Studio) and kept in the task log
    const notes = RN.jobNotes(ROOT, s.job, { mem: MC.preflight(), choice: b.memory, hasMaskTitles: mem.needed, installed: RN.fullMaskInstalled() });
    if (notes.length) update(st => { C.applyPatch(st, { reply: notes.join(' '), from: 'assistant', kind: 'action' }); });
    const reply = renderReply({ exports: fin, plan: xs.plan, notes, fx: r.fx, effects: r.effects }); // before the render starts: a throw here starts nothing
    const est = estimateNow(s), began = Date.now();
    runTask('render', () => [...r.steps, ...xs.steps], out => { if (est && !xs.steps.length) EST.learn(est.planned, (Date.now() - began) / 1000); const st = C.load(), outputs = C.outputsOf(st), effectsCutout = RN.cutoutNote(out); if (effectsCutout) update(x => { C.applyPatch(x, { reply: effectsCutout, from: 'studio', kind: 'action' }); }); saveSettings(st); NOTES.log(st.job, { kind: 'render', text: `Rendered ${basename(outputs[0] || '')}. ${JUDGE.inWords(JUDGE.labelOf(st, outputs[0] || 'x')).replace(/^./, c => c.toUpperCase())}.` }); judgedNote(st, outputs[0]); const cuts = xs.plan.map(y => ({ ...y, outputs: C.outputsOf({ job: y.job }) })); return { outputs, cuts, plain: xs.plain || [], copiedTo: copyRenders([...outputs, ...cuts.flatMap(y => y.outputs.slice(0, 1))]), fx: r.fx, effects: r.effects, effectsCutout }; }, { notes });
    return json(res, 202, { ...view(C.load()), ...reply }); // after the start, so the view shows the render running
  }
  // The optional low-resolution video follows the same approval as other video exports.
  if (p === '/api/quick' && M === 'POST') {
    const qb = await readBody(req).catch(() => ({})); answerGate(qb); // by: agent when the agent asked for it (studio_run, studio_judge)
    const s = (await BRL.redrawn(), C.load()); if (!s.job || !existsSync(join(ROOT, 'jobs', s.job, 'build', 'cut.json'))) return json(res, 409, { error: 'make a draft first' });
    txGateErr(s, { render: true }); const miss = needFor('render'); if (miss) return json(res, 400, miss); if (!gated()) sbGateErr(s); laneNow(s);
    runTask('quick render', () => [['kit/studio/quick-render.mjs', ['--name', s.job]], ...(judges() ? [['kit/studio/judge.mjs', ['--name', s.job, '--on', 'quick']]] : [])], () => { const st = C.load(), f = slash(QR.fileOf(st.job).slice(ROOT.length + 1)); judgedNote(st, f); if (qb?.by !== 'agent') try { writeFileSync(join(QR.dirOf(st.job), 'asked.json'), JSON.stringify({ by: 'person', mtimeMs: statSync(QR.fileOf(st.job)).mtimeMs })); } catch (e) { NOTES.log(st.job, { kind: 'render', text: `Studio could not keep that the person asked for this quick render, so it gets no close-ups: ${e.message}` }); } /* the person asked for it: its close-ups are read too (render-review.mjs asked) */ return { quick: f, judged: JUDGE.labelOf(st, f) }; }, { end: status => update(st => { const x = PF.ended(st, status); if (x) C.applyPatch(st, { reply: x, from: 'studio', kind: 'action' }); }) });
    return json(res, 202, view(C.load()));
  }
  // point and say: what is at a spot of the draft (GET), and what the person wants there (POST), which goes to the agent with both
  if (p === '/api/point') {
    const q = M === 'POST' ? await readBody(req) : Object.fromEntries(u.searchParams), s = C.load(), b = draftBoard(s), at = { t: +q.t, x: +q.x, y: +q.y }; if (!b.ready) return json(res, 409, { error: 'there is no storyboard yet: draft first' });
    if (![at.t, at.x, at.y].every(Number.isFinite) || at.x < 0 || at.x > 1 || at.y < 0 || at.y > 1 || at.t < 0 || at.t > b.seconds + 5) return json(res, 400, { error: 't (seconds), x and y (0 to 1)' });
    const w = PT.whatIsAt(s, b, at); if (M === 'GET') return json(res, 200, w); const text = String(q.text || '').trim(), long = C.chatTooLong(text); if (!text) return json(res, 400, { error: 'say what should change there' }); if (long) return json(res, 400, { error: long });
    const pic = (b.cards.find(c => c.n === w.card) || { previews: [] }).previews.filter(x => !x.transition).sort((x, y) => Math.abs(x.at - at.t) - Math.abs(y.at - at.t))[0];
    return json(res, 200, await chatTurn(PT.lineOf(w, text), false, { kind: 'point', ...w, note: text, ...(pic ? { picture: join(ROOT, pic.file) } : {}), scope: PT.SCOPE }));
  }
  // the versions of the edit: list, undo, redo, go to one, compare two. An agent cannot go back over a card the person locked
  if (p === '/api/versions' && M === 'GET') { const s = C.load(); return json(res, 200, s.job ? VER.list(s.job) : { at: 0, versions: [], undo: null, redo: null }); }
  if (p === '/api/versions' && M === 'POST') {
    const b = await readBody(req), s = C.load(), agent = req.headers['x-studio-page'] !== '1'; if (!s.job) return json(res, 400, { error: 'name the job first' });
    if (b.action === 'snap') return json(res, 200, { kept: keepVersion(b.by || null) });
    if (b.action === 'compare') { const L = VER.list(s.job), to = b.b || L.at, from = b.a || (L.versions.find(v => v.n === +to) || {}).from; if (!from) return json(res, 409, { error: 'there is only one version yet' }); const c = VER.compare(s.job, from, to), url = f => f && `/api/versions/file/${f.split(sep).slice(-2).join('/')}`; return json(res, 200, agent ? c : { ...c, cards: c.cards.map(x => ({ ...x, before: url(x.before), after: url(x.after) })) }); }
    if (!['undo', 'redo', 'go'].includes(b.action)) return json(res, 400, { error: 'action: undo, redo, go, compare or snap' });
    keepVersion(agent ? b.by || null : 'you'); let v; const st = update(x => { v = b.action === 'go' ? VER.go(x, b.n, { agent }) : VER.step(x, b.action, { agent }); C.applyPatch(x, { reply: `Back to version ${v.n}${v.changed.length ? ` (${v.changed[0]})` : ''}. ${b.action === 'undo' ? 'Redo brings the change back.' : 'Nothing was deleted.'}`, from: 'studio', kind: 'action' }); });
    return json(res, 200, { version: v, ...VER.list(st.job), ...(agent ? {} : view(st)) });
  }
  { const m = p.match(/^\/api\/versions\/file\/(\d+)\/(card-\d+\.jpg)$/); if (m && M === 'GET') { const f = VER.pictureOf(C.load().job, m[1], m[2]); return f ? serveFile(req, res, f) : json(res, 404, { error: 'not found' }); } }
  // Edit this reel: the build behind a finished reel back into build/ (kit/snapshots.cjs); the build it replaces is saved
  if (p === '/api/reopen' && M === 'POST') {
    const b = await readBody(req), s = C.load();
    if (!s.job) return json(res, 400, { error: 'name the job first' });
    if (task && task.status === 'running') return json(res, 409, { error: 'wait for the running task to finish' });
    let r; try { r = SNAP.reopen(join(ROOT, 'jobs', s.job), String(b.reel || '').split('/').pop()); } catch (e) { return json(res, 400, { error: e.message }); }
    // the reopened build is what Render uses now, whatever the pieces say: it counts as drafted
    update(st => { st.drafted = { key: draftKey(st), from: 'reopen', reel: r.reel, at: Date.now() }; delete st.draftStale; if (S.load().actionNotes !== false) C.applyPatch(st, { reply: `${r.reel} is back in the editor. Change the picks, then Render makes the next version.${r.backup ? ' The draft it replaced is saved as ' + r.backup + '.' : ''}`, from: 'Studio', kind: 'action' }); });
    return json(res, 200, { reopened: r, ...view(C.load()) });
  }
  if (p === '/api/task/log' && M === 'GET') { // every line of the last task (the page shows the last few), and why it failed in one line
    const x = sbSummary(C.load()), storyboard = x ? { gate: SBR.gateOn(), ...(x.text.length ? { fixFirst: SBR.textMessage(x) } : {}), allReady: x.allReady, readyCount: x.readyCount, total: x.total, open: x.open } : null;
    if (!task) return json(res, 200, { lines: [], notes: [], storyboard });
    const L = task.lines || [], steps = L.filter(l => /^\$ node /.test(l)), bad = L.filter(l => !/^\s+at /.test(l) && /(error|failed|no such file|killed|out of memory|memoryerror|cannot|could not|could find no|traceback|exception)/i.test(l) && !/^\s*(status|signal|output|pid|stdout|stderr):/.test(l));
    const why = task.status === 'failed' ? (bad.find(l => !/^Error: Command failed/.test(l) && !/^node:/.test(l)) || bad[0] || L[L.length - 1] || null) : null;
    return json(res, 200, { id: task.id, kind: task.kind, status: task.status, step: steps[steps.length - 1] || null, why, errors: bad.slice(0, 12), notes: [...(task.notes || []), ...L.filter(l => /^WARNING: /.test(l)).map(l => l.slice(9))], storyboard, lines: L.slice(-120) }); }
  if (p === '/api/task/cancel' && M === 'POST') { if (task && task.status === 'running') { task.cancel = true; task.proc && task.proc.kill('SIGTERM'); } return json(res, 200, view(C.load())); }
  if (p === '/api/choices' && M === 'GET') { const s = C.load(); if (!C.draftIsCurrent(s)) return json(res, 200, { choices: null, receipt: null, stale: true }); const ch = readChoices(s); return json(res, 200, { choices: ch, receipt: receiptOf(s, ch) }); }
  if (p === '/api/choices' && M === 'POST') {
    const b = await readBody(req), s = C.load(), cur = readChoices(s);
    if (!C.draftIsCurrent(s) || !cur) return json(res, 409, { error: 'Draft this footage first.' });
    for (const k of ['beats', 'titles', 'graphics']) if (Array.isArray(b[k])) cur[k] = b[k];
    writeFileSync(choicesPath(s), JSON.stringify(cur, null, 2) + '\n');
    const r = await new Promise(ok => { const pr = spawn(process.execPath, [join(KIT, 'choices.cjs'), s.job, '--apply', '--json'], { cwd: ROOT }); let o = '', e = ''; pr.stdout.on('data', d => o += d); pr.stderr.on('data', d => e += d); pr.on('close', code => ok({ code, o, e })); });
    if (r.code !== 0) return json(res, 400, { error: (r.e || r.o).trim().split('\n').slice(-4).join(' ') });
    update(st => { st.lockedAtDraft = C.compose(st, { refPack: refPackName(st) }).lockString || ''; });
    const ch2 = readChoices(s);
    return json(res, 200, { ok: true, choices: ch2, receipt: receiptOf(s, ch2), log: r.o.trim().split('\n').filter(l => !l.startsWith('{')).slice(-20) });
  }
  // a brand mark for the Words and brands list (kit/brands.cjs): one you added, or the kit's own
  if (p === '/api/brand' && M === 'GET') {
    const n = String(u.searchParams.get('name') || ''), abs = C.KIT_BRANDS.includes(n) ? join(ROOT, n) : join(C.brandsDir(), basename(n));
    if (!/\.(svg|png|webp|jpe?g)$/i.test(abs) || !existsSync(abs)) return json(res, 404, { error: 'no such brand mark' });
    return serveFile(req, res, abs); // an SVG someone added or an agent fetched runs no script with Studio's origin
  }
  // show original: the session's reference video, wherever the downloads setting put it
  if (p === '/api/reference/video' && M === 'GET') {
    const f = C.load().reference.file; if (!f) return json(res, 404, { error: 'no reference video' });
    const abs = resolve(ROOT, f); if (!VIDEO.includes(extname(abs).toLowerCase())) return json(res, 404, { error: 'no reference video' });
    return serveFile(req, res, abs);
  }
  if (p === '/api/cleanup' && M === 'GET') { const s = C.load(); if (!s.job) return json(res, 400, { error: 'name the job first' }); return json(res, 200, cleanupView(s, u.searchParams.get('silence'))); }
  if (p === '/api/cleanup' && M === 'POST') {
    const b = await readBody(req), s0 = C.load();
    if (!s0.job || !existsSync(clipsJsonPath(s0))) return json(res, 400, { error: 'make a draft first' });
    if (b.on === false) { update(st => { st.cleanup = { ...(st.cleanup || {}), on: false }; }); return json(res, 200, { ...cleanupView(C.load()), ...view(C.load()) }); }
    const sil = b.silence != null ? +b.silence : undefined;
    if (sil !== undefined && !(sil >= 0.3 && sil <= 3)) return json(res, 400, { error: 'silence: 0.3 to 3 seconds' });
    const dec = {}; for (const [k, v] of Object.entries(b.decisions || {})) if (/^[\w:.-]{1,80}$/.test(k)) dec[k] = !!v;
    if (b.redraft !== false) neededErr(s0);
    const cj = JSON.parse(readFileSync(clipsJsonPath(s0), 'utf8')), items = RV.cleanup(cj, { silence: sil || (s0.cleanup && s0.cleanup.silence) || 0.7 });
    const pl = RV.plan(items, dec, cj);
    writeFileSync(join(ROOT, cleanupFile(s0)), JSON.stringify(pl, null, 1) + '\n');
    const removed = items.filter(it => dec[it.id] !== undefined ? dec[it.id] : it.remove);
    const note = `Clean-up: ${removed.filter(x => x.type === 'silence').length} pauses, ${removed.filter(x => x.type === 'filler').length} filler words and ${items.filter(x => x.type === 'take').length - pl.keep.length} retakes left out, ${pl.saved} s shorter. ${b.redraft === false ? 'Used on the next draft.' : 'Redrafting.'}`;
    update(st => { st.cleanup = { on: true, silence: sil || (st.cleanup && st.cleanup.silence) || 0.7, decisions: dec, footage: C.footageKey(st), at: new Date().toISOString(), saved: pl.saved };
      if (S.load().actionNotes !== false) C.applyPatch(st, { reply: note, from: 'Studio', kind: 'action' }); });
    if (b.redraft !== false) { const s = C.load(), d = draftSteps(s); startDraft(d, () => { update(st => { st.drafted = { key: d.key, from: d.from, pieces: d.pieces || 0, ...(d.style ? {style:d.style} : {}), at: Date.now() }; delete st.draftStale; }); return { choices: !!readChoices(C.load()), cleanup: pl, note: DRAFT_DONE }; }); }
    return json(res, 202, { ...cleanupView(C.load()), plan: pl, ...view(C.load()) });
  }
  // comment on the preview: a click or a box on a frame, sent to whoever answers the chat, with the frame saved in the job
  if (p === '/api/comment' && M === 'POST') {
    const b = await readBody(req, 8e6), s = C.load(), text = String(b.text || '').trim().slice(0, 1500);
    if (!s.job) return json(res, 400, { error: 'name the job first' });
    if (!text) return json(res, 400, { error: 'say what should change' });
    const t = Math.max(0, +b.t || 0), rg = b.region && typeof b.region === 'object' ? Object.fromEntries(['x', 'y', 'w', 'h'].map(k => [k, Math.max(0, Math.min(1, +b.region[k] || 0))])) : null;
    const video = typeof b.video === 'string' && /^jobs\/[\w.-]+\/[\w.-]+\.mp4$/.test(b.video) ? b.video : null;
    let frame = null;
    const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.image || ''));
    if (m) {
      const dir = join('jobs', s.job, 'comments'); mkdirSync(join(ROOT, dir), { recursive: true });
      const n = (s.commentSeq || 0) + 1; frame = `${dir}/comment-${n}.${m[1] === 'png' ? 'png' : 'jpg'}`.split(sep).join('/');
      writeFileSync(join(ROOT, frame), Buffer.from(m[2], 'base64'));
      update(st => { st.commentSeq = n; });
    }
    // a time range (end after t) is a note on a stretch of the reel or the take, not one frame
    const end = b.end != null && +b.end > t + 0.05 ? +(+b.end).toFixed(2) : null, source = typeof b.source === 'string' && okFootage(s, b.source) ? b.source : null;
    const line = RV.commentLine({ text, t, end, region: rg, video: video || source, frame });
    return json(res, 200, await chatTurn(line, false, { kind: 'comment', t: +t.toFixed(2), ...(end != null ? { end } : {}), region: rg, video: video || source, frame, note: text }));
  }
  // saved style looks (kit/studio/stylelooks.mjs): the list, and Save this look from the current reference
  // My styles: the saved ones and those being made from a reel (a link here; a file comes in with /api/upload?kind=reference&alone=1&style=<name>)
  if (p === '/api/styles' && M === 'GET') return json(res, 200, stylesView(C.load()));
  if (p === '/api/styles/from-reel' && M === 'POST') {
    const b = await readBody(req), name = String(b.name || '').trim().slice(0, 60), url = String(b.url || '').trim(); if (!url) return json(res, 400, { error: 'Paste the link of a reel, or drop a file.' }); if (!name) return json(res, 400, { error: 'Give the style a name.' });
    if (MEM.get('styles', MEM.slug(name))) return json(res, 409, { error: `You have a style called ${name} already. Choose another name.` });
    const [it] = addLinks([url], { alone: true, style: name }); return json(res, it && it.status === 'failed' ? 400 : 202, it && it.status === 'failed' ? { error: it.error, id: it.id } : { id: it && it.id, ...stylesView(C.load()) });
  }
  if (p === '/api/style-looks' && M === 'GET') return json(res, 200, { looks: SLK.listView() });
  if (p === '/api/style-looks/save' && M === 'POST') {
    const b = await readBody(req).catch(() => ({})); let r;
    const s0 = C.load();
    try { r = SLK.saveCurrent(s0, ROOT, b.name); } catch (e) { return json(res, e.code || 500, { error: e.message }); }
    if (s0.reference.file) TPL.setThumb(r.name, resolve(ROOT, s0.reference.file)).catch(() => {}); // its still, for the Look tiles
    queueLookSample(r.name); pushState(true); return json(res, 200, { ok: true, name: r.name, looks: SLK.listView() });
  }
  // Use a saved look: { name } on the open video, as one change with Undo (kit/studio/core.mjs useStyleLook);
  // { name, target: 'new' } starts a new video with it (the open one is saved first, as New video does)
  if (p === '/api/style-looks/use' && M === 'POST') {
    const b = await readBody(req).catch(() => ({})), name = String(b.name || ''), x = SLK.listView().find(l => l.name === name);
    if (!x) return json(res, 404, { error: 'That look is no longer in your library.' });
    try {
      if (b.target === 'new') { switchVideo({ keepLook: false }); const st = update(v => { C.applyPatch(v, { styleLook: name }); }); return json(res, 200, { ...view(st), note: `New video started with ${x.label}. Add your clip.` }); }
      let r; const st = update(v => { r = C.applyPatch(v, { useStyleLook: name }); });
      if (r.errs.length) return json(res, 400, { error: r.errs.join('; ') });
      return json(res, 200, { ...view(st), log: r.log, note: r.noop ? `${x.label} is already the look of this video.` : `${x.label} is now the look of this video. Undo brings the last one back.` });
    } catch (e) { return json(res, typeof e.code === 'number' ? e.code : 500, { error: e.message }); }
  }
  if (p === '/api/style-looks/mix' && M === 'POST') {
    const b = await readBody(req).catch(() => ({})), s = C.load(); let r;
    // an uploaded reference that is not in the queue is id -1 (Combine's "This video")
    const ref = s.reference || {}, queue = [...(ref.queue || [])];
    if (ref.out && ref.extracted && !queue.some(x => x.id === ref.active)) queue.push({ id: -1, status: 'ready', out: ref.out, title: SLK.refLabel(s) });
    try { r = SLK.mixAndSave(b, { queue, root: ROOT, cat: C.catalog() }); }
    catch (e) { return json(res, e.code || 500, { error: e.message }); }
    queueLookSample(r.name); pushState(true); return json(res, 200, { ok: true, name: r.name, looks: SLK.listView() });
  }
  if (p === '/api/style-looks/rename' && M === 'POST') {
    const b = await readBody(req).catch(() => ({})); let r;
    try { r = SLK.rename(b.name, b.label); } catch (e) { return json(res, e.code || 500, { error: e.message }); }
    pushState(true); return json(res, 200, { ok: true, look: r, looks: SLK.listView() });
  }
  if (p === '/api/style-looks/duplicate' && M === 'POST') {
    const b = await readBody(req).catch(() => ({})); let r;
    try { r = SLK.duplicate(b.name); } catch (e) { return json(res, e.code || 500, { error: e.message }); }
    if (r && r.sample && r.sample.status !== 'ready') queueLookSample(r.name);
    pushState(true); return json(res, 200, { ok: true, look: r, looks: SLK.listView() });
  }
  if (p === '/api/style-looks/delete' && M === 'POST') {
    const b = await readBody(req).catch(() => ({}));
    try { SLK.removeLook(b.name); } catch (e) { return json(res, e.code || 500, { error: e.message }); }
    pushState(true); return json(res, 200, { ok: true, looks: SLK.listView() });
  }
  if (p === '/api/style-looks/sample' && M === 'POST') {
    const b = await readBody(req).catch(() => ({}));
    try { const r = SLK.buildSample(b.name, { force: !!b.force }); pushState(true); return json(res, 200, { ok: true, sample: r, looks: SLK.listView() }); }
    catch (e) { return json(res, e.code || 500, { error: e.message }); }
  }
  if (p.startsWith('/api/style-looks/sample/') && M === 'GET') {
    const name = decodeURIComponent(p.slice('/api/style-looks/sample/'.length).split('/')[0]);
    const st = SLK.sampleStatus(name);
    if (!st.file) return json(res, 404, { error: 'No sample for this look yet.' });
    return serveFile(req, res, st.file);
  }
  // a teardown saved as a named template (its look, and a template.json with the plan derived from it)
  // is there a call to action in what you say? (Make's warning: a CTA card or a filter timed for it needs one).
  // After a draft it reads the cut (kit/plan-check.mjs sections); before, the transcripts of your clips.
  if (p === '/api/plan/cta' && M === 'GET') {
    const s = C.load(); let heard = null;
    try {
      const build = s.job ? join(ROOT, 'jobs', s.job, 'build') : null, cutF = build && join(build, 'cut.json');
      if (cutF && existsSync(cutF) && s.drafted) { const PC = await import('../plan-check.mjs'), cut = JSON.parse(readFileSync(cutF, 'utf8')), x = PC.sections(cut, build); if (x.words.length) heard = x.b.ctaStart != null; }
      if (heard == null) {
        const SEC = require('../sections.cjs'); let t0 = 0; const words = [];
        for (const f of s.footage || []) { const tx = MEDIA.transcript(f); if (!tx || !Array.isArray(tx.words) || !tx.words.length) { words.length = 0; break; } for (const [a, b, w] of tx.words) words.push({ start: t0 + a, end: t0 + b, word: w }); t0 = words[words.length - 1].end + 0.6; }
        if (words.length) heard = SEC.bounds(words, words[words.length - 1].end).ctaStart != null;
      }
    } catch {}
    return json(res, 200, { heard });
  }
  if (p === '/api/templates/from-teardown' && M === 'POST') {
    const b = await readBody(req).catch(() => ({})), s = C.load(); let r, L;
    try { if (TPL.taken(b.name, C.catalog())) throw Object.assign(new Error('You already have a template or look with that name. Pick another name.'), { code: 409 });
      L = SLK.saveCurrent(s, ROOT, b.name); const ref = s.reference || {}; r = TPL.saveFromLook(L.name, { kind: ref.url ? 'teardown-url' : 'teardown-file', url: ref.url || null, file: ref.file || null, teardown: ref.out || null }, C.catalog(), b.name);
      // its picture: a still from the reference video it was broken down from
      if (ref.file) TPL.setThumb(L.name, resolve(ROOT, ref.file)).catch(() => {}); }
    catch (e) { return json(res, typeof e.code === 'number' ? e.code : 500, { error: e.message }); }
    if (L && L.name) queueLookSample(L.name); pushState(true); return json(res, 200, { ok: true, template: r, templates: TPL.list(C.catalog()), looks: SLK.listView() });
  }
  if (p === '/api/pack/save' && M === 'POST') {
    const b = await readBody(req), s = C.load(), name = String(b.name || '').toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(name)) return json(res, 400, { error: 'pack name: lowercase letters, numbers and dashes' });
    if (K.shipped().some(x => x.name === name)) return json(res, 400, { error: `${name} is a shipped pack; pick another name` });
    // a Look saved with a reference in use keeps the reference's look too (its soft defaults as the base)
    const useRef = b.reference !== false && s.reference.extracted && (b.fromReference || s.reference.mode !== 'off'), ref = useRef ? writeRefPack(s, { force: true }) : null;
    const comp = C.compose(s, { refPack: ref }), base = ref ? K.load(ref) : s.pack ? K.load(s.pack) : null, refName = ref && SLK.refLabel(s);
    const pack = { format: K.FORMAT, formatVersion: K.FORMAT_VERSION, name, version: '1.0.0', label: String(b.label || (refName ? `From the reference ${refName}` : `My look (${name})`)).slice(0, 80), description: String(b.label || (refName ? `Saved from Studio with the reference ${refName}.` : 'Saved from Studio.')).slice(0, 200), author: 'you', license: 'Apache-2.0',
      extends: base ? base.extends : 'aigent', style: { ...(base ? base.style || {} : {}), ...(comp.effects.length ? { effectsFavourites: comp.effects } : {}) }, locks: { ...(base ? base.locks || {} : {}), ...comp.locks }, ...(base && base.weights ? { weights: base.weights } : {}) };
    C.fitStyle(pack);
    const errs = K.validate(pack); if (errs.length) return json(res, 400, { error: errs.join('; ') });
    const dir = join(K.LOCAL, name); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'pack.json'), JSON.stringify(pack, null, 2) + '\n');
    writeFileSync(join(dir, 'README.md'), `# ${name}\n\n${pack.label}\n\nSaved from Studio. Use it: npm run reel -- <clip> --pack ${name}. Preview it: npm run pack:preview -- ${name}.\n`);
    C.catalog({ fresh: true });
    const st = update(x => { x.pack = name; });
    return json(res, 200, { ok: true, pack: name, path: `packs/local/${name}/pack.json`, ...view(st) });
  }
  if (p === '/api/wizard' && M === 'GET') return json(res, 200, { wizards: WIZ.WIZARDS, goals: WIZ.GOALS, clipCounts: WIZ.CLIP_COUNTS });
  if (p === '/api/wizard' && M === 'POST') {
    // one wizard step (or all of them at once): reel { goal, look, choose }, clips { clips, ads }, reference { url }
    const b = await readBody(req), s0 = C.load(), w = WIZ.plan(b, C.catalog().packs.map(x => x.name)); if (w.errs.length) return json(res, 400, { error: w.errs.join('; ') });
    const rel = cutSource(s0, b.path), done = []; let next = null, pending = null, note = null;
    if ((w.wizard !== 'reference') && !rel) return json(res, 400, { error: 'add footage first, on the Start step' });
    const setOut = o => { const r = CUT.normalize(outputOf(C.load()), o); if (r.errs.length) throw new Error(r.errs.join('; ')); update(x => { x.output = r.output; if (!x.cut || x.cut.source !== rel) x.cut = { source: rel, candidates: [], scoredBy: null }; }); };
    if (w.goal) { setOut(WIZ.GOALS[w.goal].out); done.push(`goal: ${WIZ.GOALS[w.goal].label}`); next = 'look';
      // the goal is a plan too: its pace, unless you picked one yourself in the builder, and its line in Your notes
      // (the line an earlier goal added goes, never one you added yourself; a note that would not fit is left out and said)
      const G = WIZ.GOALS[w.goal], s1 = C.load(), cat = C.catalog(), prev = planOf(s1, cat), mine = !!(s1.videoPlan && s1.videoPlan.touched && s1.videoPlan.touched.includes('pace') && !s1.videoPlan.goalPace);
      const { plan, patch } = mine ? { plan: prev, patch: {} } : VP.pacePatch(prev, G.pace, VP.lastPace(s1));
      const was = s1.videoPlan && s1.videoPlan.goalNote, lines = plan.notes.split('\n'), at = was ? lines.findIndex(l => l.trim() === was) : -1;
      if (at >= 0) lines.splice(at, 1);
      const kept = lines.join('\n').trim(), have = kept.split('\n').some(l => l.trim() === G.note), joined = have ? kept : (kept ? kept + '\n' : '') + G.note;
      let added = !have; if (joined.length <= 2000) plan.notes = joined; else { added = false; done.push('note: your notes are full, so the goal line was left out'); }
      let errs = [];
      update(x => { const r = C.applyPatch(x, { ...patch, from: 'assistant' }); errs = r.errs; if (!r.errs.length) { x.videoPlan = { ...VP.normalize(plan), ...(mine ? {} : { goalPace: true }) }; if (added) x.videoPlan.goalNote = G.note; else delete x.videoPlan.goalNote; delete x.videoPlan.guessed; } });
      done.push(errs.length ? `pace: not set (${errs.join(' ')})` : mine ? `pace: kept yours (${(VP.PACES[plan.pace] || {}).label || plan.pace})` : `pace: ${VP.PACES[G.pace].label}`); }
    if (w.look) { update(x => { C.applyPatch(x, { pack: w.look }); }); done.push(`look: ${w.look}`); next = 'choose'; }
    if (w.choose) {
      if (!(await linesOf(rel))) { if (!MEDIA.transcript(rel)) startTranscribe(rel, () => findCuts(rel, 'auto').catch(e => console.error(e.message))); pending = 'transcript'; next = 'cut'; note = 'Reading the words of the take first. Use our best lines on Cut when it is ready.'; }
      else { update(st => { const ch = PIECES.choose(piecesOf(st, rel).pieces, CUT.bestRange(outputOf(st)));
        st.pieces = st.pieces || {}; st.pieces[rel] = { ...piecesState(st, rel), ids: ch.ids, reasons: ch.reasons, by: 'ai' }; note = `Picked ${ch.ids.length} lines, ${Math.round(ch.seconds)} s, for your clip. Draft it on Review.`; });
        done.push('combo: AI chose'); next = 'finish'; }
    }
    if (w.wizard === 'clips') { setOut(WIZ.clipsOutput(w.clips, w.ads)); done.push(`clips: ${w.clips}${w.ads ? ' with ad cuts' : ''}`); next = 'cut';
      if (!MEDIA.transcript(rel)) { update(x => { x.cut = { source: rel, candidates: [], scoredBy: null, pending: 'transcript' }; }); startTranscribe(rel, () => findCuts(rel, 'auto').catch(e => console.error(e.message))); pending = 'transcript'; note = `Transcribing, then finding ${w.clips} clips on whole words.`; }
      else { await findCuts(rel, 'auto'); note = `Found the clips on whole words. Check them on Cut.`; } }
    if (w.wizard === 'reference') { update(st => { C.applyPatch(st, { reference: { mode: 'recreate' } }); }); const added = addLinks([w.url]); done.push('reference: reading it, Recreate'); next = 'reference'; note = 'Reading the reference. We will set your look from it when it is ready.'; if (!added.length) note = 'That link is already in.'; }
    return json(res, 200, { ...view(C.load()), wizard: { done, next, pending, note } });
  }
  if (p === '/api/chat/apply' && M === 'POST') {
    // Apply on an agent's answer: the change it suggested (studio_reply suggest), made only when the user says so. Only the page's click (x-studio-page: 1) is the person's; the same call from the agent keeps the agent's gates, such as the colour sign-off
    const b = await readBody(req), id = +b.id, s0 = C.load(), m = s0.chat.find(x => x.id === id);
    if (!m || !m.suggest) return json(res, 404, { error: 'no suggestion on that message' });
    if (m.applied) return json(res, 400, { error: 'already applied' });
    const g = m.suggest; let errs = [], log = [];
    const st = update(x => { const mm = x.chat.find(y => y.id === id);
      if (g.patch) { const r = C.applyPatch(x, { ...g.patch, from: req.headers['x-studio-page'] === '1' ? 'ui' : 'agent' }); errs = r.errs; log = r.log; if (errs.length) return; }
      if (g.combo && Array.isArray(g.combo.ids)) { const rel = cutSource(x), P = rel ? piecesOf(x, rel) : null;
        if (!P) { errs.push('the take is not transcribed yet'); return; }
        const ok = new Set(P.pieces.map(p => p.id)), ids = g.combo.ids.map(String).filter(i => ok.has(i));
        x.pieces = x.pieces || {}; x.pieces[rel] = { ...piecesState(x, rel), ids, reasons: Object.fromEntries(Object.entries(g.combo.reasons || {}).filter(([k]) => ids.includes(k)).map(([k, v]) => [k, String(v).slice(0, 160)])), by: mm.from || 'agent' }; log.push(`combo: ${ids.length} pieces`); }
      mm.applied = new Date().toISOString();
      C.applyPatch(x, { reply: `Applied the change${log.length ? ': ' + log.slice(0, 4).join(', ') : ''}.`, from: 'Studio', kind: 'action' }); });
    if (errs.length) return json(res, 400, { error: errs.join('; ') });
    return json(res, 200, { ...view(st), applied: log });
  }
  // chat-first Studio (/chat): the drafted video as storyboard cards (kit/studio/storyboard.mjs), read-only
  if (p === '/api/transcript' && M === 'GET') { try { return json(res, 200, await txView(C.load(), u.searchParams.get('path'))); } catch (e) { return json(res, e.code || 500, { error: e.message }); } }
  if (p.startsWith('/api/transcript/') && M === 'POST') {
    const b = await readBody(req).catch(() => ({})), s = C.load(), rel = txSource(s, b.path), act = p.slice('/api/transcript/'.length);
    try {
      if (!rel) throw Object.assign(new Error('add footage first'), { code: 400 });
      const t = MEDIA.whisperTranscript(rel); if (!t) throw Object.assign(new Error('the take is not transcribed yet'), { code: 409 });
      if (s.task && s.task.status === 'running' && act !== 'approve') throw Object.assign(new Error(`wait for the ${s.task.kind} to finish`), { code: 409 });
      const tf = MEDIA.txFile(rel), who = b.by ? CH.prettyName(String(b.by)) : 'the agent', secs = durOf(rel) || t.duration;
      let note;
      if (act === 'correct') { const yes = b.message != null && b.message !== '' ? TXR.ahead(s.chat, t, tf, b.message) : null; if (Array.isArray(b.changes) && b.align !== false) await alignHeard(rel, b.changes); TXR.correct(t, tf, b.changes, { by: who, seconds: secs });
        // a change they approved in the message that asked for it is signed off with it (kit/studio/tx-review.mjs ahead; lap5e)
        if (yes) { TXR.approve(t, tf, { by: `${who}, on your message #${yes.id}`, message: yes.id }); if (s.job) NOTES.log(s.job, { kind: 'signoff', text: `The transcript of ${basename(rel)} is right, with the change they approved`, message: yes.id }, { chat: s.chat }); }
        note = `I corrected the transcript (${b.changes.length} fix${b.changes.length === 1 ? '' : 'es'}). ${yes ? 'It is signed off: you approved the change in your message. Draft, captions and effects can use it now.' : 'It needs your sign-off before captions, effects or a draft use it.'}`; }
      else if (act === 'replace') { TXR.replace(t, tf, b.words, b.why, { by: who, seconds: secs }); note = `I rewrote the transcript. It needs your sign-off before captions, effects or a draft use it.`; }
      else if (act === 'reset') { TXR.reset(tf); note = `The transcript is back to what was first heard in your take. It needs your sign-off again.`; }
      else if (act === 'approve') {
        let by = 'page', message = null;
        if (b.by && b.by !== 'page') { // the agent approves for the person: only on a message the person sent after the last change
          const r0 = TXR.current(t, tf), m = (s.chat || []).find(x => x.id === +b.message);
          if (!m || m.role !== 'user') throw Object.assign(new Error('approve_transcript needs message: the id of the person\'s chat message that says the transcript is ok'), { code: 400 });
          if (r0 && r0.editedAt && Date.parse(m.at) < r0.editedAt) throw Object.assign(new Error(`message ${m.id} is from before the last change to the transcript: show the person the corrected text and wait for their ok`), { code: 409 });
          by = `${who}, on your message #${m.id}`; message = m.id; }
        TXR.approve(t, tf, { by, message }); if (s.job) NOTES.log(s.job, { kind: 'signoff', text: `The transcript of ${basename(rel)} is right${message ? '' : ' (pressed Approve on the page)'}`, message }, { chat: s.chat }); note = `Transcript signed off (${by === 'page' ? 'you pressed Approve' : 'you said ok in the chat'}). Draft, captions and effects can use it now.`; }
      else throw Object.assign(new Error('POST /api/transcript/correct | replace | approve | reset'), { code: 404 });
      LINES.delete(rel);
      // the chat line is for the person: an agent's change or their own Approve. A check with quiet: true (or no by) posts nothing
      const say = b.quiet !== true && (b.by || act === 'approve');
      update(x => { if (say) C.applyPatch(x, { reply: note, from: 'assistant', kind: 'action' }); x.txRev = (x.txRev || 0) + 1; });
      return json(res, 200, await txView(C.load(), rel));
    } catch (e) { return json(res, e.code || 500, { error: e.message }); }
  }
  if (p === '/api/storyboard' && M === 'GET') {
    const s = C.load();
    return json(res, 200, shownNow(s) ? shownPayload(s) : storyPayload(s));
  }
  if (p === '/api/storyboard/pin' && M === 'POST') {
    // the person's page only (the page header): lock or unlock a card or the motion track, set or clear a hand tweak. No MCP tool calls this.
    try {
      if (req.headers['x-studio-page'] !== '1') throw Object.assign(new Error('Only the person can lock, unlock or edit by hand, on the storyboard page. The agent cannot.'), { code: 403 });
      const b = await readBody(req).catch(() => ({})), s = C.load(), sh = shownNow(s), board = sh ? shown.payload : boardNow(s), po = sh ? shownOpts() : {};
      if (!board.ready) throw Object.assign(new Error('there is no storyboard yet: draft first'), { code: 409 });
      const jd = join(ROOT, 'jobs', s.job), card = b.n != null ? board.cards.find(c => c.n === +b.n) : null;
      if (b.n != null && !card) throw Object.assign(new Error(`no card ${b.n}`), { code: 404 });
      let note;
      if (b.action === 'lock' || b.action === 'unlock') {
        const on = b.action === 'lock';
        if (b.kind === 'motion') { if (!board.motion) throw Object.assign(new Error('this video has no motion track'), { code: 409 }); PINS.setLock(jd, 'motion', board.motion.track, on); note = on ? 'Motion track locked: the agent can\'t change it until you unlock it.' : 'Motion track unlocked.'; }
        else { if (!card) throw Object.assign(new Error('which card? (n)'), { code: 400 }); PINS.setLock(jd, 'card', { start: card.start, end: card.end }, on); note = on ? `Card ${card.n} locked: the agent can't change it until you unlock it.` : `Card ${card.n} unlocked.`; }
      } else if (b.action === 'set' || b.action === 'clear') {
        const set = b.action === 'set', k = String(b.kind || '');
        if (k === 'title' || k === 'caption') { const e = { start: +b.start, end: +b.end, text: b.text }; if (set) PINS.setOverride(jd, k, e, po); else PINS.clearOverride(jd, k, e, po); }
        else if (k === 'broll') {
          if (set) { const c = BRLIB.get(String(b.clip || '')), f = c && BRLIB.pathOf(c); if (!c || !f) throw Object.assign(new Error('that clip is not in the B-roll library'), { code: 404 }); PINS.setOverride(jd, 'broll', { at: +b.at, clip: c.id, file: f, name: c.name || c.title || c.id }, po); }
          else PINS.clearOverride(jd, 'broll', { at: +b.at }, po);
        }
        else if (k === 'motion') { if (!board.motion) throw Object.assign(new Error('this video has no motion track'), { code: 409 }); const e = { track: board.motion.track, scene: b.scene, params: b.params }; if (set) PINS.setOverride(jd, 'motion', e, po); else PINS.clearOverride(jd, 'motion', e, po); }
        else throw Object.assign(new Error('kind: title, caption, broll or motion'), { code: 400 });
        note = set ? 'Saved as your change: every new draft puts it back, and the agent won\'t undo it.' : 'Your change is taken back: the next draft goes back to what the agent picked.';
      } else if (b.action === 'dismiss-lost') { PINS.dismissLost(jd); note = 'Dismissed: the hand changes that could not follow the new cut are no longer listed.'; }
      else throw Object.assign(new Error('action: lock, unlock, set, clear or dismiss-lost'), { code: 400 });
      const nb = sh ? board : boardNow(C.load());
      return json(res, 200, { ok: true, note, ...pinView(s.job, nb.ready ? nb : board, po) });
    } catch (e) { return json(res, e.code && e.code < 600 ? e.code : 400, { error: e.message }); }
  }
  if ((p === '/api/storyboard/ready' || p === '/api/storyboard/note') && M === 'POST') {
    // the person's page only: these two are the checkbox and the text box under a card. No MCP tool calls the first one.
    const b = await readBody(req).catch(() => ({})), s = C.load();
    try {
      const board = p.endsWith('/note') ? draftBoard(s) : boardNow(s); if (!board.ready) throw Object.assign(new Error('there is no storyboard yet: draft first'), { code: 409 });
      const card = board.cards.find(c => c.n === +b.n); if (!card) throw Object.assign(new Error(`no card ${b.n}`), { code: 404 });
      if (p.endsWith('/ready')) { if (!gated() && b.ready !== false && (b.revision !== card.revision || !board.presentedAt)) throw Object.assign(new Error('Show the storyboard with its stills before approval.'),{code:409}); if (gated() && b.ready !== false) BookGates.requireBooks(s.job); const bad = gated() && b.ready !== false && SBR.summary(ROOT, s.job, [card]).text; if (bad && bad.length) { if (SBR.hard(bad).length && b.textOk !== true) return json(res, 409, { error: `${bad[0].what[0].toUpperCase()}${bad[0].what.slice(1)}. Your agent is asked to fix it.`, text: bad }); SBR.textOk(ROOT, s.job, [card], { by: 'page' }); }
        SBR.setReady(ROOT, s.job, card, b.ready !== false); if (b.ready !== false) NOTES.log(s.job, { kind: 'signoff', text: `Looks good: storyboard card ${card.n} (checked on the page)` }); const sum = SBR.summary(ROOT, s.job, boardNow(C.load()).cards); return json(res, 200, { ok: true, signoff: sum }); }
      const text = String(b.text || '').trim(), long = C.chatTooLong(text); if (long) throw Object.assign(new Error(long), { code: 400 });
      SBR.addNote(ROOT, s.job, card, text);
      const m = x => `${Math.floor(x / 60)}:${(x % 60).toFixed(1).padStart(4, '0')}`;
      // it goes to the agent in the chat like anything the person types, tagged with the card; the agent answers there
      // a note sent while a card's clip was playing carries the exact moment the person was watching (inside the card)
      const at = Number.isFinite(+b.at) && b.at !== null && b.at !== '' ? Math.min(card.end, Math.max(card.start, +b.at)) : null;
      const turn = await chatTurn(`[Card ${card.n}, ${m(card.start)} to ${m(card.end)}, "${String(card.said || '').slice(0, 80)}"]${at !== null ? ` (watching at ${m(at)} of the draft)` : ''} ${text}`, false);
      return json(res, 200, { ok: true, ...turn });
    } catch (e) { return json(res, e.code || 500, { error: e.message }); }
  }
  // the teleprompter in the chat page's recorder (/record, RecordOnly.jsx): a script from a chat script box or the
  // agent's load_teleprompter tool. Studio keeps the latest one in state.prompter; the recorder loads it when at changes.
  if (/^\/api\/(memory|beat-plan$|effect-pick$|color-pick$|storyboard\/(approve|waive)$)/.test(p)) { const r = await MEMORY(req, res, u); if (r !== false) return r; }
  if (p === '/api/prompter' && M === 'POST') {
    const b = await readBody(req), text = String(b.text || '').replace(/\r\n?/g, '\n').trim();
    if (!text) return json(res, 400, { error: 'text: the script to read' });
    if (text.length > 20000) return json(res, 400, { error: 'text: at most 20000 characters' });
    const st = update(x => { x.prompter = { text, title: String(b.title || '').slice(0, 120) || null, from: b.from === 'agent' ? 'agent' : 'page', at: Date.now() }; });
    return json(res, 200, { ok: true, prompter: st.prompter, ...view(st) });
  }
  if (p === '/api/chat' && M === 'POST') {
    const b = await readBody(req), text = String(b.text || '').trim();
    if (!text) return json(res, 400, { error: 'say something' });
    const long = C.chatTooLong(text); if (long) return json(res, 400, { error: long, tooLong: true, max: C.CHAT_MAX });
    // Ask my agent: the step it was asked from rides along, so the agent knows what "this" is
    const STEP = { start: 'Start', footage: 'Start', cut: 'Cut', picture: 'Picture', look: 'Picture', text: 'Text and graphics', broll: 'B-roll', music: 'Music and sounds', review: 'Review', finish: 'Review', render: 'Render', post: 'Post' };
    const said = b.step && STEP[b.step] ? `(On the ${STEP[b.step]} step) ${text}` : text;
    return json(res, 200, await chatTurn(said, b.offline));
  }
  if (p === '/api/settings' && M === 'GET') return json(res, 200, { settings: S.load(), tools: F.tools({ fresh: u.searchParams.has('fresh') }) });
  if (p === '/api/settings' && M === 'POST') {
    const b = await readBody(req), r = S.update(b);
    if (r.errs.length) return json(res, 400, { error: r.errs.join('; '), errs: r.errs });
    pushState(true); return json(res, 200, { settings: r.settings, ...view(C.load()) });
  }
  if (p === '/api/llm/models' && M === 'GET') {
    if (req.headers['x-studio-page'] !== '1') return json(res, 403, { error: 'Only the Studio page can ask for the model list.' });   // another site cannot send this header; LOCAL_LLM_API_KEY goes only to the configured server
    const st = S.load(), mine = st.chat.baseUrl || process.env.STUDIO_LOCAL_URL || S.LOCAL_PRESETS[0].url, base = u.searchParams.get('base') || mine;
    if (!/^https?:\/\//.test(base)) return json(res, 400, { error: 'base: an http(s) address' });
    const same = String(base).replace(/\/+$/, '') === String(mine).replace(/\/+$/, '');
    try { return json(res, 200, { base, models: await LLM.models(base, same ? process.env.LOCAL_LLM_API_KEY : null) }); }
    catch (e) { return json(res, 502, { error: `${base}: ${LLM.why(e)}. Is Ollama, LM Studio or your llama.cpp server running?` }); }
  }
  if (p === '/api/agent' && M === 'GET') return json(res, 200, { agent: CH.presence(), ...CH.peek() });
  // for the Claude Code hook (kit/studio/hooks/studio-pending.mjs): a cheap peek, nothing is marked seen
  if (p === '/api/agent/pending' && M === 'GET') { const q = CH.peek(); return json(res, 200, { ...q, notice: CH.notice(q) }); }
  // New video and Open a past video (kit/studio/core.mjs: freshSession, openSession). Nothing on disk is deleted.
  if (p === '/api/videos' && M === 'GET') { const s = C.load(); return json(res, 200, { videos: C.listVideos(s.job), current: s.job, busy: busyWith(s, autoTask() ? null : task) }); }
  if (p === '/api/videos/new' && M === 'POST') { const b = await readBody(req); const { s, r } = switchVideo({ name: b.name, keepLook: b.keepLook !== false }); return json(res, 200, { ...view(s), video: r }); }
  if (p === '/api/videos/open' && M === 'POST') { const b = await readBody(req); const { s, r } = switchVideo({ open: String(b.job || '') }); return json(res, 200, { ...view(s), video: r }); }
  if (p === '/api/reset' && M === 'POST') { const s = C.defaultState(), o = C.load(); s.rev = o.rev; s.chatSeq = o.chatSeq || 0; s.refSeq = o.refSeq || 0; C.save(s); pushState(); return json(res, 200, view(s)); }
  return json(res, 404, { error: 'no such endpoint' });
}

// AG-UI run: RunAgentInput in, events out. The message joins the Studio chat; the run ends when it is answered (or times out, still queued).
async function aguiRun(req, res) {
  const input = await readBody(req), threadId = String(input.threadId || 'studio'), runId = String(input.runId || 'run-' + Date.now());
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
  let closed = false; res.on('close', () => { closed = true; });
  const w = ev => { if (!closed) res.write(AG.encode(ev)); };
  const say = m => { const id = 'studio-' + m.id; w({ type: 'TEXT_MESSAGE_START', messageId: id, role: 'assistant' }); w({ type: 'TEXT_MESSAGE_CONTENT', messageId: id, delta: m.text }); w({ type: 'TEXT_MESSAGE_END', messageId: id }); };
  const finish = result => { w({ type: 'STATE_SNAPSHOT', snapshot: AG.snapshot(C.load()) }); w({ type: 'RUN_FINISHED', threadId, runId, result }); res.end(); };
  w({ type: 'RUN_STARTED', threadId, runId });
  const text = AG.lastUserText(input).trim();
  if (!text) { w({ type: 'RUN_ERROR', message: 'the run has no user message', code: 'no_message' }); return res.end(); }
  const long = C.chatTooLong(text);
  if (long) { w({ type: 'RUN_ERROR', message: long, code: 'too_long' }); return res.end(); }
  try {
    const r = await chatTurn(text, false);
    if (r.via !== 'agent') { const m = r.state.chat.filter(x => x.role === 'assistant').at(-1); if (m) say(m); return finish({ status: 'answered', via: r.via }); }
    const mine = r.state.chat.filter(x => x.role === 'user').at(-1).id, sent = new Set();
    const fp = input.forwardedProps || {}, deadline = Date.now() + Math.min(600, Math.max(1, +fp.timeout_s || 300)) * 1000;
    let status = '';
    while (!closed && Date.now() < deadline) {
      const s = C.load(), m = s.chat.find(x => x.id === mine);
      if (m && m.status !== status) { status = m.status; w({ type: 'CUSTOM', name: 'studio.message_status', value: { id: 'studio-' + mine, status } }); }
      for (const x of s.chat) if (x.role === 'assistant' && x.replyTo === mine && !sent.has(x.id)) { sent.add(x.id); say(x); }
      if (status === 'answered') return finish({ status: 'answered', via: 'agent' });
      await new Promise(ok => setTimeout(ok, 250));
    }
    if (!closed) finish({ status: status || 'queued', via: 'agent', note: 'No answer yet. The message stays in the Studio chat for your agent.' });
  } catch (e) { w({ type: 'RUN_ERROR', message: e.message }); res.end(); }
}

const server = http.createServer(async (req, res) => {
  try {
    // only this computer: refuse other hosts (DNS rebinding) and cross-site posts
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) return json(res, 403, { error: 'Studio only answers on localhost' });
    const pt = server.address().port, ORIGIN = `http://${HOST}${pt === 80 ? '' : ':' + pt}`, own = o => o === ORIGIN;   // Studio's page: the address it listens on, this port (none at 80); [::1], "localhost" or another port is another site
    if (host === 'localhost' && (req.method === 'GET' || req.method === 'HEAD') && req.url.startsWith('/')) { res.writeHead(302, { location: ORIGIN + req.url }); return res.end(); }   // the page lives at 127.0.0.1, so its posts carry that Origin
    if (req.method !== 'GET' && req.headers.origin && !own(req.headers.origin)) return json(res, 403, { error: 'cross-site request refused' });
    // keys are saved, removed and tested from the Studio page only: its origin and its own header, which another site cannot send
    if (req.method !== 'GET' && /^\/api\/keys(\/test)?\/?$/.test(new URL(req.url, 'http://x').pathname) && (req.headers['x-studio-page'] !== '1' || !own(req.headers.origin))) return json(res, 403, { error: 'Keys are saved and tested on the Studio page only.' });
    const u = new URL(req.url, `http://${req.headers.host}`);
    if (u.pathname === '/mcp') return await MCPH.handle(req, res, server.address().port); // the kit's MCP tools over HTTP (kit/studio/mcp-http.mjs)
    if (u.pathname.startsWith('/api/events')) {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`event: state\ndata: ${JSON.stringify(view(C.load()))}\n\n`); clients.add(res);
      const ka = setInterval(() => res.write(': ka\n\n'), 20e3); req.on('close', () => { clearInterval(ka); clients.delete(res); }); return;
    }
    if (u.pathname === '/api/agui/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      const c = { res, obs: AG.observer(C.load(), task) }; for (const ev of c.obs.first) res.write(AG.encode(ev)); aguiClients.add(c);
      const ka = setInterval(() => res.write(': ka\n\n'), 20e3); req.on('close', () => { clearInterval(ka); aguiClients.delete(c); }); return;
    }
    if (u.pathname === '/api/agui' && req.method === 'POST') return await aguiRun(req, res);
    if (u.pathname.startsWith('/api/')) {
      // Requests which await work may still write the old edit when they finish. Do not switch underneath them.
      const changing = req.method !== 'GET' && !u.pathname.startsWith('/api/videos/') && u.pathname !== '/api/recordings/use' && u.pathname !== '/api/style-looks/use' && u.pathname !== '/api/task/cancel'; // a video switch (Use in a new video too) checks for the others, so it is not one
      if (changing) activeRequests++;
      try { return await api(req, res, u); } finally { if (changing) activeRequests--; }
    }
    // Studio is the chat page (chat.html). The step-by-step page is still there at /classic (no link to it), and /record
    // is its recorder and teleprompter alone, which the chat page shows in a panel. /chat stays for old links.
    if (u.pathname === '/' || u.pathname === '/chat' || u.pathname === '/chat.html') return serveFile(req, res, join(STUDIO, 'public', 'chat.html'), {});
    if (u.pathname === '/classic' || u.pathname === '/index.html' || u.pathname === '/record' || u.pathname === '/memory' || u.pathname === '/connectors') return serveFile(req, res, join(STUDIO, 'public', 'index.html'), {});
    if (/^\/(favicon\.svg|assets\/[\w.-]+\.(js|css))$/.test(u.pathname)) return serveFile(req, res, join(STUDIO, 'public', u.pathname.slice(1)), {});
    if (u.pathname.startsWith('/files/')) {
      const relp = decodeURIComponent(u.pathname.slice(7));
      const abs = resolve(ROOT, relp);
      const real = p => /* Studio's private folder (keys.json, the session) by where it really is, whatever the spelling: case, backslashes or a link */ { try { return realpathSync.native(p); } catch { return p; } }, fold = p => /* Windows and macOS ignore case by default */ ['win32', 'darwin'].includes(process.platform) ? p.toLowerCase() : p;
      const priv = fold(real(resolve(process.env.STUDIO_DIR || join(ROOT, 'jobs', '.studio')))), at = fold(real(abs));
      if (!abs.startsWith(ROOT + sep) || relp.includes('..') || !SERVE.some(d => relp.startsWith(d)) || /(^|[\\/])\.studio([\\/]|$)/i.test(relp) || at === priv || at.startsWith(priv + sep)) return json(res, 403, { error: 'not served' });
      return serveFile(req, res, abs); // a page or SVG an agent wrote under jobs/ opens with no scripts and not as Studio's origin (/api, /mcp); video and audio play (kit/studio/file-headers.mjs)
    }
    json(res, 404, { error: 'not found' });
  } catch (e) { json(res, e.code && e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.message, ...(e.fix ? { fix: e.fix } : {}), ...(e.setup ? { setup: true } : {}), ...(e.memory ? { memory: e.memory } : {}) }); }
});

watchFile(C.statePath(), { interval: 400 }, pushState);
// the agent's presence: push when it connects, starts or stops waiting, and when it goes quiet
let lastAgent = '';
const agentTick = () => { const a = CH.presence(), k = `${a.name}|${a.connected}|${a.listening}`; if (k !== lastAgent) { lastAgent = k; pushState(true); } };
watchFile(CH.presencePath(), { interval: 700 }, agentTick);
setInterval(agentTick, 5000).unref();
// double-clicking the launcher twice: if Studio already runs on this port, open it instead of failing
server.on('error', async e => {
  if (e.code !== 'EADDRINUSE') throw e;
  const url = `http://${HOST}:${PORT}`;
  try {
    const r = await fetch(url + '/api/state', { signal: AbortSignal.timeout(3000) });
    if (r.ok && (await r.json()).state) { console.log(`Studio is already running: ${url}`); if (!flag('no-open')) openBrowser(url); process.exit(0); }
  } catch {}
  console.error(`Port ${PORT} is in use by another program. Start Studio on another port: npm run studio -- --port 4758`);
  process.exit(1);
});
// an error in a background job (a download, transcript, teardown or a callback after one) is logged and Studio keeps
// running. Before 1.27.2 it stopped the whole server, and the open page only said "Failed to fetch" on every click.
const keepRunning = (kind, e) => { console.error(`Studio kept running after ${kind}: ${(e && e.stack) || e}`); if (!server.listening) process.exit(1); };
process.on('uncaughtException', e => keepRunning('an error', e));
process.on('unhandledRejection', e => keepRunning('a failed promise', e));
// a task, download, transcript or generate still marked running was cut off when Studio last stopped
// (a read of the words that was cut off is forgotten, so it is read again from its saved parts; a draft that waited for it goes)
{ const s0 = C.load(); if (s0.draftWaiting || C.settleStale(s0)) update(st => { unread(st); delete st.draftWaiting; C.settleStale(st); }); }
// a take still marked recording or converting was cut off when Studio last stopped
{ const s0 = C.load(); if ((s0.takes || []).some(t => t.status === 'recording' || t.status === 'converting')) update(st => { for (const t of st.takes) if (t.status === 'recording' || t.status === 'converting') Object.assign(t, { status: 'failed', error: 'Studio stopped while this take was being saved' }); }); }
// A full setup probe can outlast Node’s default five-second keep-alive window.
server.keepAliveTimeout = 65_000;
server.listen(PORT, HOST, () => {
  setImmediate(pump); // a reference link still queued from the last run
  booted = true; setImmediate(readOnLand); // a take whose words were not read yet
  const url = `http://${HOST}:${server.address().port}`;
  const e = env();
  console.log(`Studio: ${url}\nSession: ${C.statePath()}\nChat: ${e.backend === 'agent' ? 'your terminal agent (tell it: Run the Studio chat loop; setup in AGENTS.md)' : e.llm ? e.llm : e.backend}\nReference links: ${e.tools.ytdlp ? 'yt-dlp ' + e.tools.ytdlp : 'direct video links and Instagram only (pip install yt-dlp for YouTube, TikTok, X, Vimeo)'}\nStop with Ctrl+C.`);
  if (!flag('no-open')) openBrowser(url);
  // the setup check runs a few quick commands; do it once after start so the page can show what is missing
  setTimeout(() => { setupStatus(true); pushState(true); }, 200).unref();
});
export { server };
