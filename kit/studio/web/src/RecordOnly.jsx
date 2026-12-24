// The recorder on its own page (/record), for Studio's chat page: chat.html shows it in a panel (an iframe, so the
// classic page's styles never touch the chat). It is the classic Recording tab's Recorder and teleprompter, the same
// code: speed, text size, mirror text, Rehearse and Pop out the teleprompter all work as there.
// The script comes from the chat: "Read it in the teleprompter" on a script box, or the agent's load_teleprompter
// tool, sets state.prompter { text, title, at } (POST /api/prompter); the recorder loads it whenever at changes.
// You can still paste your own. A finished take is told to the chat ("I recorded take N here.") like the chat's Record.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { aigentTheme } from './theme.js';
import { api, toast } from './lib.jsx';
import { Recorder } from './Recorder.jsx';
import { Toast } from './App.jsx';

// the new Studio page has its own heading, take clock and close button over the frame (studio/RecordPanel.jsx)
const framed = new URLSearchParams(location.search).has('framed');
const toChat = msg => { try { window.parent && window.parent !== window && window.parent.postMessage({ studio: msg }, location.origin); } catch {} };

export function RecordOnly() {
  const [V, setV] = useState(null);
  const seen = useRef({ boot: null, seq: 0 });
  const apply = useCallback(v => {
    if (!v || !v.state) return v;
    const k = seen.current;
    if (v.seq && v.boot === k.boot && v.seq < k.seq) return v;
    if (v.seq) seen.current = { boot: v.boot, seq: v.seq };
    setV(v); return v;
  }, []);
  useEffect(() => {
    let es;
    api('/api/state').then(apply).then(() => {
      es = new EventSource('/api/events');
      es.addEventListener('state', e => apply(JSON.parse(e.data)));
    }).catch(e => toast('Studio could not load: ' + e.message));
    return () => es && es.close();
  }, []);
  const onTake = useCallback(id => { api('/api/chat', { text: `I recorded take ${id} here.` }).then(apply).catch(() => {}); toChat(framed ? { saved: id } : 'take'); }, []);
  // a file dropped on the recorder would open in its place, and end the take
  useEffect(() => { const no = e => e.preventDefault(); addEventListener('dragover', no); addEventListener('drop', no); return () => { removeEventListener('dragover', no); removeEventListener('drop', no); }; }, []);
  const close = () => toChat('close-recorder');
  const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  if (!V) return <Theme theme={aigentTheme} mode={theme}><div className="boot" role="status"><span className="spin" aria-hidden="true" />Loading the recorder</div><Toast /></Theme>;
  return <Theme theme={aigentTheme} mode={theme}>
    <main className={framed ? 'rec-only framed' : 'rec-only'} id="rec-only">
      <Recorder V={V} s={V.state} apply={apply} go={close} onClose={close} visible load={V.state.prompter || null} onTake={onTake} onLive={live => toChat({ live })} embedded />
    </main>
    <Toast V={V} />
  </Theme>;
}
