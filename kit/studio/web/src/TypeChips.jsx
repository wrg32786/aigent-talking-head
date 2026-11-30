import { api } from './lib.jsx';

// "What kind of video is this?": one row of chips on Start, under the point. Our guess from your words and the point is
// picked until you choose (kit/studio/brain-type.mjs). A GitHub repo video is always the repo kind, set by the choice above.
export function TypeChips({ V, apply }) {
  const T = V.broll && V.broll.type; if (!T) return null;
  const repo = T.by === 'repo', pick = id => api('/api/state', { contentType: id }).then(apply).catch(() => {});
  return <div className="type-chips" id="type-chips" data-type={T.id} data-by={T.by}>
    <h3 className="lbl" id="type-chips-h">What kind of video is this?</h3>
    <div className="seg" role="radiogroup" aria-labelledby="type-chips-h">
      {T.list.map(t => <button key={t.id} type="button" role="radio" id={'type-' + t.id} aria-checked={T.id === t.id ? 'true' : 'false'} disabled={repo || t.id === 'repo'}
        title={t.id === 'repo' && !repo ? 'Pick "A GitHub repo" above for this one' : undefined} onClick={() => { if (T.id !== t.id || T.by !== 'you') pick(t.id); }}>{t.label}</button>)}
    </div>
    <span className="fine" id="type-chips-says">{repo ? 'Set by "A GitHub repo" above.' : T.by === 'you' ? <>You picked this. <button type="button" className="linkish" id="type-guess" onClick={() => pick(null)}>Guess for me</button></> : 'We guessed from what you said. Change it any time.'}</span>
  </div>;
}
// the kind in a few words, with a way to change it (the B-roll step header)
export function TypeLine({ T, go }) {
  if (!T) return null;
  const change = () => { go('start', true); setTimeout(() => { const el = document.querySelector('#type-chips [aria-checked="true"]'); if (el) el.focus(); }, 60); };
  return <p className="fine" id="broll-type" data-type={T.id}>Kind of video: <b>{(T.list.find(t => t.id === T.id) || {}).label}</b>{T.by === 'guess' ? ' (our guess)' : ''}. {T.by !== 'repo' && <button type="button" className="linkish" id="broll-type-change" onClick={change}>Change</button>}</p>;
}
