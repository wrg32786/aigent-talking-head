import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { api } from '../lib.jsx';
import { StepFrame } from './StepFrame.jsx';
import { SectionBar } from './SectionBar.jsx';
import { Pacing } from './steps/Pacing.jsx';
import { CaptionType, TYPE_SAYS } from './steps/CaptionType.jsx';
import { CaptionLook } from './steps/CaptionLook.jsx';
import { WordsIn } from './steps/WordsIn.jsx';
import { Titles } from './steps/Titles.jsx';
import { Place } from './steps/Place.jsx';
import { Colors } from './steps/Colors.jsx';
import { Fonts } from './steps/Fonts.jsx';
import { KeyWords, KEY_SAYS } from './steps/KeyWords.jsx';
import { WordsPreview } from './steps/WordsPreview.jsx';
import { WithPreview, mergeWords } from './steps/WithPreview.jsx';
import { Transitions, WHEN_SAYS } from './steps/Transitions.jsx';
import { Presenter } from './steps/Presenter.jsx';
import { Graphics } from './steps/Graphics.jsx';
import { Filters, FilterTiming, FILTER_SAYS } from './steps/Filters.jsx';
import { Music, MUSIC_SAYS } from './steps/Music.jsx';
import { Content, CONTENT_SAYS } from './steps/Content.jsx';
import { Notes } from './steps/Notes.jsx';
import { Make } from './steps/Make.jsx';

// The step by step builder on New video (#build=<step>), the optional Fine-tune path from the Start step. It has no
// start screen of its own: Back from its first step, or a link to a step that is not there, opens Start. A choice is saved with POST /api/video-plan
// { pace } or { words }: the server reads the plan from the session as it is right then and changes only the picks
// that choice moves, so a choice made on a classic step, in the chat or by an agent is never written over. Past the
// last step, Make it starts the draft and Review shows it.
const STEPS = { pace: null, captionType: CaptionType, captionLook: CaptionLook, wordsIn: WordsIn, titles: Titles, place: Place, colors: Colors, fonts: Fonts, keyWords: KeyWords, wordsPreview: WordsPreview, transitions: Transitions, presenter: Presenter, graphics: Graphics, filters: Filters, filterTiming: FilterTiming, content: Content, music: Music, notes: Notes, make: Make };
export const BUILT = Object.keys(STEPS);   // builder steps with their own screen so far
const READY = ['pace', 'words', 'shots', 'you', 'extras', 'look', 'content', 'sound', 'finish']; // sections that can be opened
const PARTS = ['transitions', 'presenter', 'graphics', 'filters', 'content', 'music', 'notes'];  // steps saved as { <part>: value }
const SAVES = { filterTiming: 'filters' }; // a step that saves under another step's part
const LIVE = ['captionLook', 'wordsIn', 'titles', 'place', 'colors', 'fonts', 'keyWords']; // steps with the live preview beside them
export const buildOf = () => { const m = location.hash.match(/build=([A-Za-z]+)/); return m ? m[1] : null; };
const s = stylex.create({ wrap: { display: 'grid', gap: 12 } });
// steps.json onlyIf: "words.type == kinetic"
const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
export const shows = (step, plan) => { if (!step.onlyIf) return true; const m = step.onlyIf.match(/^([\w.]+)\s*(==|!=)\s*(\w+)$/); if (!m) return true; const v = String(get(plan, m[1])); return m[2] === '==' ? v === m[3] : v !== m[3]; };
const behindOf = plan => plan.presenter.some(x => x.id === 'behind-head');

export function Builder({ s: st, CAT, V: appV, apply, patch, go, page, setPage }) {
  const [steps, setSteps] = useState(null), [view, setView] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [hover, setHover] = useState(null), [saveErr, setSaveErr] = useState(''), [ret, setRet] = useState(null);
  const ask = useRef(0), head = useRef(null), moved = useRef(!!window.__buildFocus);
  const known = BUILT.includes(page);
  useEffect(() => { api('/api/wizard/steps').then(setSteps).catch(e => setErr(e.message)); }, []);
  // read the plan again whenever the session changes anywhere; an older reply never replaces a newer one. Not while
  // choices are saving (each save answers with the plan that holds it): a change that comes in then is read after the
  // last one has saved, so a save's answer is never overtaken and dropped
  const load = () => { const k = ++ask.current; api('/api/video-plan').then(v => { if (k === ask.current) { setView(v); setErr(''); } }).catch(e => { if (k === ask.current) setErr(e.message); }); };
  useEffect(() => { if (drain.current) drain.again = true; else load(); }, [st.rev, st.videoSeq]);
  // a link to a step that has no screen starts at the beginning: the Start step
  useEffect(() => { if (!known) go('start'); }, [known, go]);
  // a move made with the browser's Back or a typed link (not open) forgets the way back to Your notes too
  const viaOpen = useRef(false);
  useEffect(() => { setHover(null); setSaveErr(''); if (!viaOpen.current) setRet(null); viaOpen.current = false; }, [page]);
  // focus the new screen's heading after a move inside the builder, not on first load. The heading is there once the steps and the plan both are, in either order
  useEffect(() => { window.__buildFocus = false; if (!moved.current) return; window.scrollTo({ top: 0 }); const h = head.current; if (h) h.focus({ preventScroll: true }); }, [page, !!(steps && view)]);
  // keepRet: a Change link from Your notes (its Next comes back there); any other move forgets it
  const open = (p, keepRet = false) => { moved.current = true; viaOpen.current = true; if (!keepRet) setRet(null); setPage(p); history.replaceState(null, '', '#build=' + p); };
  // A choice shows at once; choices made while one is saving wait in a queue (choices of the same kind merge, so only
  // the latest of each is sent) and are sent in order. Returns when the queue is empty.
  const [shown, setShown] = useState(null), queue = useRef([]), drain = useRef(null);
  const kindOf = b => Object.keys(b)[0];
  // two choices of the same kind in a row become one: words merge, transitions, graphics, filters, content and music fields merge,
  // the rest (pace, presenter, notes) replace
  const join = (k, a, b) => (k === 'words' ? mergeWords(a || {}, b) : ['transitions', 'graphics', 'filters', 'content', 'music'].includes(k) ? { ...(a || {}), ...b } : b);
  const send = body => {
    const q = queue.current, last = q[q.length - 1], k = kindOf(body);
    if (last && kindOf(last) === k) q[q.length - 1] = { [k]: join(k, last[k], body[k]) }; else q.push(body);
    setShown(sh => ({ ...(sh || {}), [k]: join(k, sh && sh[k], body[k]) }));
    if (drain.current) return drain.current;
    setBusy(true);
    return (drain.current = (async () => {
      // a refused choice says why and keeps you on the screen (resolves false), and stops showing at once: the page shows
      // the saved plan and the choices still waiting. Each save's answer is the plan with it, and is shown as it comes
      let ok = true;
      try { while (queue.current.length) { const b = queue.current.shift(), kind = kindOf(b), k = ++ask.current; try { const v = await api('/api/video-plan', b); if (k === ask.current) setView(v); apply(v); setSaveErr(''); } catch (e) { ok = false; setSaveErr(e.message || 'it did not save'); const wait = queue.current.filter(x => kindOf(x) === kind); setShown(sh => { const n = { ...(sh || {}) }; if (wait.length) n[kind] = wait.reduce((a, x) => join(kind, a, x[kind]), undefined); else delete n[kind]; return n; }); } } }
      finally { drain.current = null; setBusy(false); setShown(null); if (drain.again) { drain.again = false; load(); } }
      return ok;
    })());
  };
  if (!known) return null;
  if (err && !view) return <p className="fine" role="alert">The builder could not load: {err}</p>;
  if (!steps || !view) return <p className="fine" role="status">Loading the builder</p>;
  const plan = view.plan, w = mergeWords(plan.words, shown && shown.words), pace = (shown && shown.pace) || plan.pace;
  const step = steps.steps.find(x => x.id === page) || steps.steps[0], sec = steps.sections.find(x => x.id === step.section);
  const now = { ...plan, words: w }; // the plan with choices still saving
  for (const k of PARTS) if (shown && shown[k] !== undefined) now[k] = k === 'presenter' || k === 'notes' ? shown[k] : { ...plan[k], ...shown[k] };
  const visible = steps.steps.filter(x => BUILT.includes(x.id) && shows(x, now)), at = visible.indexOf(step);
  const inSec = steps.steps.filter(x => x.section === step.section && shows(x, now)), k = inSec.indexOf(step) + 1;
  // a step its condition hides (Key words after switching to Just captions) moves on to the next one that shows
  if (at < 0) { const after = steps.steps.slice(steps.steps.indexOf(step)).find(x => visible.includes(x)); if (after) queueMicrotask(() => open(after.id)); return null; }
  const toClassic = () => { history.replaceState(null, '', '#step=picture'); setPage(null); go('picture', true); };
  const nextStep = visible[at + 1], prevStep = visible[at - 1];
  const P = view.paces[pace], rows = view.summary || [];
  const does = step.id === 'pace' ? (P ? P.says : '') : step.id === 'captionType' ? TYPE_SAYS[w.type] || '' : step.id === 'keyWords' ? KEY_SAYS[w.keyWords.level] || ''
    : step.id === 'transitions' ? (now.transitions.ids === null ? 'The look picks the transitions. ' : !now.transitions.ids.length ? 'Straight cuts, no transitions. ' : '') + (now.transitions.ids && !now.transitions.ids.length ? '' : WHEN_SAYS[now.transitions.when] || '')
    : step.id === 'presenter' ? 'Pick none, one or several, and when each one plays.' : step.id === 'graphics' ? (now.graphics.agent ? 'We add the graphics that fit what you say.' : 'Only the kinds you leave on can show up.')
    : step.id === 'filters' ? (now.filters.ids === null ? 'The look picks the filters.' : !now.filters.ids.length ? 'No filter, the picture as it is.' : FILTER_SAYS[now.filters.when] || '')
    : step.id === 'filterTiming' ? ((now.filters.ids || []).length ? FILTER_SAYS[now.filters.when] || '' : '')
    : step.id === 'content' ? (now.content.repoFeature ? CONTENT_SAYS[now.content.takeovers] || '' : 'A regular video, just you.')
    : step.id === 'music' ? (MUSIC_SAYS[now.music.bed] || 'This track under your voice.')
    : ['wordsPreview', 'notes', 'make'].includes(step.id) ? '' : (rows.find(r => r.step === 'captionType') || {}).text || '';
  const pending = (view.pending || []).filter(x => x.field.startsWith(step.id === 'place' ? 'words.place' : step.id === 'colors' ? 'words.colors' : step.id === 'keyWords' ? 'words.keyWords' : step.id === 'presenter' ? 'presenter.' : '\u0000'));
  const part = SAVES[step.id] || step.id;
  // Change on Your notes opens only that step; its Next comes back to Your notes
  const changeTo = id => (visible.some(x => x.id === id) ? () => { setRet('notes'); open(id, true); } : null);
  const flush = () => (drain.current || Promise.resolve(true));
  const Body = STEPS[step.id], props = { CAT, step, words: w, plan: now, V: view, apply, save: PARTS.includes(part) ? v => send({ [part]: v }) : words => send({ words }), busy: false, setHover,
    st, appV, patch, go, open, rows, onChange: changeTo, flush };
  const body = step.id === 'pace' ? <Pacing paces={view.paces} value={pace} onPick={p => send({ pace: p })} />
    : step.id === 'wordsPreview' ? <WordsPreview words={w} behind={behindOf(plan)} summary={(rows.find(r => r.step === 'captionType') || {}).text || ''} />
    : LIVE.includes(step.id) ? <WithPreview words={w} hover={hover} behind={behindOf(plan)}><Body {...props} /></WithPreview> : <Body {...props} />;
  // Change on Filters goes on to When filters show before coming back
  const back = ret && step.id !== ret && !(step.id === 'filters' && (now.filters.ids || []).length), goOn = id => open(back ? ret : id, !back && !!ret);
  const lock = step.lock, next = step.id === 'make' ? null : lock ? () => send({ words: {} }).then(ok => { if (ok) (back || nextStep ? goOn(nextStep && nextStep.id) : toClassic()); }) : back || nextStep ? () => goOn(nextStep && nextStep.id) : toClassic;
  const doneSecs = [['pace', 'pace'], ['words', 'words'], ['transitions', 'shots'], ['presenter', 'you'], ['graphics', 'extras'], ['filters', 'look'], ['content', 'content'], ['music', 'sound'], ['notes', 'finish']].filter(([f]) => plan.touched.includes(f)).map(([, sec]) => sec);
  return <div id="builder" {...stylex.props(s.wrap)}>
    <SectionBar sections={steps.sections} current={step.section} done={doneSecs} ready={READY} onOpen={id => open(visible.find(x => x.section === id).id)} />
    <StepFrame step={step} count={`${sec.label}, ${k} of ${inSec.length}`} does={does} back={() => (prevStep ? open(prevStep.id) : go('start', true))} headRef={head} face={step.id === 'place'}
      next={next} nextDisabled={busy || (step.id === 'captionType' && !w.type)} nextLabel={back ? 'Back to your notes' : lock ? 'Lock and continue' : nextStep ? 'Next' : 'Continue in the classic steps'}>
      {body}
      {saveErr && <p className="fine" role="alert" id="build-save-err">We could not save that choice: {saveErr}</p>}
      {pending.length > 0 && <p className="fine" id="build-step-soon">{LIVE.includes(step.id) ? 'Shows in the preview now. ' : ''}Coming soon in your rendered video: {pending.map(x => x.text).join(', ')}.</p>}
    </StepFrame>
    {view.needed && view.needed.length > 0 && <p className="fine" id="build-needed" role="status">Before you make the video: {view.needed.map(x => x.text).join(', ')}. <a href="#build=content" id="build-needed-go" onClick={e => { e.preventDefault(); open('content'); }}>Go to Content</a></p>}
    {view.pending && view.pending.length > 0 && <p className="fine" id="build-pending">Coming soon, kept in your plan for later: {view.pending.map(x => x.text).join(', ')}.</p>}
  </div>;
}
