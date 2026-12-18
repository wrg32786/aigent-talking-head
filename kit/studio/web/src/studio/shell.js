// The new Studio page (studio.html, behind ?ui=next or STUDIO_UI=next): what its top bar holds and what its status
// says, in plain JS with no React and no DOM, so the Node tests (test/studio-shell-*.test.mjs) read the rules the page
// draws. TopBar.jsx and App.jsx only draw what this returns.
// In: the view the server sends (GET /api/state, SSE /api/events): task, env.settings.cloudRender and cloudReady.
// Out: DRAWERS, QUICK_TIP, NO_DRAFT_TIP, KEYS, keyHint, isCommands, status, busy, hasDraft, failure, clock.

// The four tucked-away drawers, opened from the top bar. A later step fills them; until then each says what it is for
// and gives a real way in: Connectors opens its page, the others put a question in the chat box (nothing is sent).
export const DRAWERS = [
  { id: 'connectors', label: 'Connectors', icon: 'plug', says: 'Your keys and accounts: stock footage, HeyGen, Higgsfield and posting.', link: { href: '/connectors', label: 'Open Connectors' } },
  { id: 'music', label: 'Music', icon: 'music', says: 'Music gets its own drawer here in a coming update. Until then, the chat picks and changes the music.', ask: 'What music would suit this video?' },
  { id: 'effects', label: 'Effects', icon: 'spark', says: 'Effects get their own drawer here in a coming update. Until then, the chat adds and places them.', ask: 'Which effects would suit this video?' },
  { id: 'teardowns', label: 'Teardowns', icon: 'layers', says: 'Your saved teardowns get a drawer here in a coming update. Until then, the chat finds and uses them.', ask: 'Show me my saved teardowns.' },
];

// the one primary action of the page, and what its tooltip says
export const QUICK_TIP = 'The whole draft small and rough, in one to three minutes';
export const NO_DRAFT_TIP = 'Make a draft in the chat first. Quick render then makes it small and rough, in one to three minutes';

// The page's keyboard. The chat is always there: no key hides, collapses or moves it. The command palette comes in a
// later step; until then the commands key goes to the chat box, where everything else is asked.
export const KEYS = { commands: 'Mod+K', send: 'Enter or Mod+Enter', newLine: 'Shift+Enter', closeDrawer: 'Escape' };
export const isMac = (platform = '') => /mac|iphone|ipad/i.test(platform);
export const keyHint = (platform = '') => (isMac(platform) ? '⌘K' : 'Ctrl K');
export const isCommands = (e, platform = '') => (isMac(platform) ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'k';

// 1:05, from seconds
export const clock = s => { s = Math.max(0, Math.floor(+s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// what a task is called while it runs, and when it ends
const RUNS = { draft: 'Drafting', render: 'Rendering', 'quick render': 'Quick render', install: 'Installing', teardown: 'Reading a teardown', reference: 'Reading a reference' };
const NAME = { draft: 'Draft', render: 'Render', 'quick render': 'Quick render', install: 'Install', teardown: 'Teardown', reference: 'Reference' };
const cap = x => { x = String(x || 'task'); return x[0].toUpperCase() + x.slice(1); };

export const busy = v => !!(v && v.task && v.task.status === 'running');
// a draft to render: what POST /api/quick asks for (a video with a drafted cut), so the button is off before it would refuse
export const hasDraft = v => !!(v && v.state && v.state.job && (v.draftPreview || v.state.drafted));
// a task that failed: what the chat pane says under the thread, with the last line of what ran and the way on
export const failure = v => { const t = v && v.task; if (!t || t.status !== 'failed') return null; const last = (t.lines || []).filter(l => !/^NOTE: /.test(l)).slice(-1)[0];
  return `The ${String(t.kind || 'task')} failed${last ? ': ' + last.replace(/[.\s]+$/, '') : ''}. Ask the chat what to do next, or try again.`; };

// The status at the right of the top bar: what runs now with its time, a failure, or where a full render goes (this
// computer, or the person's own Modal account). tone: quiet, busy, warn or bad; the page draws text, never a dot.
export function status(v, now = Date.now(), online = true) {
  if (!online) return { text: 'Reconnecting', tone: 'warn', title: 'Studio is not answering. This page reconnects by itself when it runs again.' };
  if (!v || !v.state) return { text: 'Loading', tone: 'quiet', title: 'Loading Studio' };
  const t = v.task, st = (v.env && v.env.settings) || {};
  if (t && t.status === 'running') {
    const cloud = t.kind === 'render' && st.cloudRender && st.cloudReady;
    return { text: (RUNS[t.kind] || cap(t.kind)) + (t.cancelling ? ', stopping' : ''), time: t.startedAt ? clock((now - t.startedAt) / 1000) : '', tone: 'busy', title: cloud ? 'Rendering on your Modal account' : 'Working on this computer' };
  }
  if (t && t.status === 'failed') return { text: `${NAME[t.kind] || cap(t.kind)} failed`, tone: 'bad', title: 'What went wrong, and what to do next, is under the chat' };
  if (st.cloudRender && !st.cloudReady) return { text: 'Modal not set up', tone: 'warn', title: 'Cloud renders are on, but Modal is not set up, so renders run on this computer. Ask the chat to set it up' };
  if (st.cloudRender) return { text: 'Renders on Modal', tone: 'quiet', title: 'Full renders run on your own Modal account' };
  return { text: 'Renders locally', tone: 'quiet', title: 'Full renders run on this computer' };
}
