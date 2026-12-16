// The person's own hands on the storyboard (the page only; no MCP tool calls these): locks and hand changes on its cards
// (kit/card-pins.cjs), and the last finished board kept on screen while a new draft runs and after one fails or is cancelled.
// The person keeps looking at the kept board and can make hand changes on it. Those are tied to its cut and its words
// (kit/card-pins.cjs anchors) and follow them onto the new cut when the draft ends (PINS.applyToBuild). Its stills are copied,
// since the draft rewrites build/storyboard.
// In: the job folder, the board on screen and what the page sent (pinAction); the server's board, pin view and task (keptBoard)
// Out: the note to show the person (pinAction); the kept board, served in place of build/'s while it is up (keptBoard)
import { cpSync, existsSync, rmSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';
import * as BRLIB from './broll.mjs';

const require = createRequire(import.meta.url);
const PINS = require('../card-pins.cjs'), CE = require('../card-edits.cjs');
const fail = (message, code) => Object.assign(new Error(message), { code });

// lock or unlock a card or the motion track, set or clear a hand change, or dismiss the list of the ones that could not follow a new cut.
// po: { cut, tl } of the kept board when that is the one on screen
export function pinAction(jd, board, b, po = {}) {
  const card = b.n != null ? board.cards.find(c => c.n === +b.n) : null;
  if (b.n != null && !card) throw fail(`no card ${b.n}`, 404);
  if (b.action === 'lock' || b.action === 'unlock') {
    const on = b.action === 'lock';
    if (b.kind === 'motion') { if (!board.motion) throw fail('this video has no motion track', 409); PINS.setLock(jd, 'motion', board.motion.track, on); return on ? 'Motion track locked: the agent can\'t change it until you unlock it.' : 'Motion track unlocked.'; }
    if (!card) throw fail('which card? (n)', 400);
    PINS.setLock(jd, 'card', { start: card.start, end: card.end }, on); return on ? `Card ${card.n} locked: the agent can't change it until you unlock it.` : `Card ${card.n} unlocked.`;
  }
  if (b.action === 'set' || b.action === 'clear') {
    const set = b.action === 'set', k = String(b.kind || '');
    if (k === 'title' || k === 'caption') { const e = { start: +b.start, end: +b.end, text: b.text }; if (set) PINS.setOverride(jd, k, e, po); else PINS.clearOverride(jd, k, e, po); }
    else if (k === 'broll') {
      if (set) { const c = BRLIB.get(String(b.clip || '')), f = c && BRLIB.pathOf(c); if (!c || !f) throw fail('that clip is not in the B-roll library', 404); PINS.setOverride(jd, 'broll', { at: +b.at, clip: c.id, file: f, name: c.name || c.title || c.id }, po); }
      else PINS.clearOverride(jd, 'broll', { at: +b.at }, po);
    }
    else if (k === 'motion') { if (!board.motion) throw fail('this video has no motion track', 409); const e = { track: board.motion.track, scene: b.scene, params: b.params }; if (set) PINS.setOverride(jd, 'motion', e, po); else PINS.clearOverride(jd, 'motion', e, po); }
    else throw fail('kind: title, caption, broll or motion', 400);
    return set ? 'Saved as your change: every new draft puts it back, and the agent won\'t undo it.' : 'Your change is taken back: the next draft goes back to what the agent picked.';
  }
  if (b.action === 'dismiss-lost') { PINS.dismissLost(jd); return 'Dismissed: the hand changes that could not follow the new cut are no longer listed.'; }
  throw fail('action: lock, unlock, set, clear or dismiss-lost', 400);
}

// root: the folder with jobs/; drafting(): a draft runs now; storyPayload(s): build/'s board as the page reads it;
// pinView(job, board, po): its locks and hand changes
export function keptBoard({ root, drafting, storyPayload, pinView }) {
  let shown = null;
  const copyOf = job => join(root, 'jobs', job, 'board-shown'), drop = job => rmSync(copyOf(job), { recursive: true, force: true });
  const opts = () => ({ cut: shown.cut, tl: shown.tl });
  return {
    opts, board: () => shown.payload,
    // served while the draft runs and until one ends well (a failed or cancelled draft leaves drafted empty); another video drops it
    on(s) {
      if (shown && shown.job !== s.job) { drop(shown.job); shown = null; }
      return !!(shown && (drafting() || !s.drafted));
    },
    payload(s) {
      const b = shown.payload, pv = pinView(s.job, b, opts());
      return { ...b, kept: { since: shown.at, drafting: drafting() }, pins: pv.pins, cards: b.cards.map((c, i) => ({ ...c, pin: pv.cards[i] })) };
    },
    // a draft starts: the board on screen now is kept
    keep(s) {
      // a retry after a failed or cancelled draft: build/ may hold that draft's cut, so the board kept for this job and the cut its edits are on stay
      if (shown && shown.job === s.job && !s.drafted) return;
      shown = null; if (!s.job) return;
      try {
        const jd = join(root, 'jobs', s.job), from = join(jd, 'build', 'storyboard');
        PINS.follow(jd); // hand changes saved on this cut before it is replaced
        const cut = CE.cutSig(jd), tl = PINS.said(join(jd, 'build')); // now, not after the board is read: the draft runs already, and a quick one has written its own cut by then
        const b = storyPayload(s); if (!b || !b.ready) return;
        drop(s.job); if (existsSync(from)) cpSync(from, join(copyOf(s.job), 'storyboard'), { recursive: true });
        const payload = JSON.parse(JSON.stringify(b).split(`jobs/${s.job}/build/storyboard/`).join(`jobs/${s.job}/board-shown/storyboard/`));
        shown = { job: s.job, payload, cut, tl, at: Date.now() };
      } catch (e) { console.error('the board kept during the draft: ' + e.message); shown = null; }
    },
    // a draft ended: hand changes made on the kept board while it ran follow their words onto the new cut and are drawn now (the
    // lines say what moved). A good draft (drafted set) has its own board up, so the kept one and its copy go
    ended(st) {
      if (!st.job) return [];
      let lg = []; try { lg = PINS.applyToBuild(join(root, 'jobs', st.job, 'build')); } catch (e) { console.error('hand changes after the draft: ' + e.message); }
      if (st.drafted) { shown = null; drop(st.job); }
      return lg;
    },
  };
}
