// When the moving preview of a draft cannot be made, nobody waits behind it. In Loop 4c it failed on every draft: the agent drafted eight times
// to get round it, took out two effects the person had picked, and the person asked three times for a storyboard that was there all along.
// The first failure is the agent's to look into. From the second in a row Studio tells the person itself, once, and the storyboard is shown as it is.
// In: the session, and how a quick preview of the open video ended
// Out: the note for the person (once), why the agent's next draft waits for their answer, and what the judge says instead of asking for another draft
//   ended(s, status)   kit/studio/server.mjs, when a quick preview is over: counts it, and returns the note to put in the chat, or null
//   wait(s)            why a draft the agent starts has to wait, or null
//   stopped(s, why)    kit/studio/memory-tools.mjs, when the judge or the frame sheets have no preview to look at: throws the first time, the way on after that
import { isFresh } from './quick-render.mjs';

export const MOST = 2;
const NOTE = 'I could not make the moving preview of your draft, twice in a row. That is a fault on my side, not in your video. Your storyboard is there to look at as it is. What the moving preview measures, the timing of the words and how big they are, has not been checked yet.';
const ON = 'Do not draft again to get round it, and take out nothing they picked. Walk them through the storyboard as it stands: every card, the text problems that are still open, and that timing and sizes are not measured yet. Then wait for what they say.';
const of = s => { const p = (s || {}).previewFails; return p && p.job === s.job ? p : null; };
const answered = (s, p) => (s.chat || []).some(m => m.role === 'user' && m.from === 'ui' && Date.parse(m.at) > p.toldAt);

export function ended(s, status) {
  if (status === 'cancelled') return null; // somebody stopped it: that is no failure
  if (status === 'done' || isFresh(s.job)) { delete s.previewFails; return null; } // the preview is there (a judge that stopped after it is another matter)
  const p = of(s) || { job: s.job, n: 0 }; s.previewFails = { ...p, n: p.n + 1 };
  if (s.previewFails.n < MOST || p.toldAt) return null; // said once: after that they know
  s.previewFails.toldAt = Date.now(); return NOTE;
}
export const wait = s => { const p = of(s); return p && p.toldAt && !answered(s, p) ? `The moving preview could not be made ${p.n} times in a row, and Studio told them. ${ON} Why it fails is in get_task_log.` : null; };
export function stopped(s, why) {
  const p = of(s);
  if (!p || p.n < MOST) throw new Error(`the quick preview stopped: ${why} (get_task_log). Find the cause in what it printed. Do not change the edit to get round it: when it fails once more, Studio tells the person and you show them the storyboard as it is.`);
  return { preview: 'failed', times: p.n, why, told: true, next: `${ON} When they have answered you can draft again. The preview is tried again with the next judge.` };
}
