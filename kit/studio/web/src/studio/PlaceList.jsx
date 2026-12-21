// "Place on card": the cards of the storyboard as a list, in the Effects drawer in place of the effects. Choosing one puts
// the effect on that card as a request that waits there; "Let your agent choose" puts a plain line in the chat box instead.
// A locked card says so and cannot be chosen. The arrows go up and down the list as Tab does. Rows in place.js cardRows.
// In: the effect ({ id, name, ask }), the rows, place(n), ask(text), back()
import { useEffect, useRef } from 'react';
import { Icon } from './icons.jsx';

// the drawer moves the focus only when it has it, or when nothing has: never out of a field the person types in
export const mayFocus = () => { const a = document.activeElement; return !a || a === document.body || !!a.closest('#drawer'); };

export function PlaceList({ x, rows, place, ask, back }) {
  const h = useRef(null);
  useEffect(() => { if (mayFocus()) h.current?.focus({ preventScroll: true }); }, []);
  const move = e => {
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return;
    const all = [...e.currentTarget.querySelectorAll('button')], i = all.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault(); all[Math.min(all.length - 1, Math.max(0, i + d))].focus();
  };
  return <>
    <button type="button" className="btn sm ghost pl-back" onClick={back}><Icon n="back" /><span>All effects</span></button>
    <h3 id="pl-h" tabIndex={-1} ref={h}>Place {x.name} on a card</h3>
    <p className="hint" id="pl-hint">It waits on the card, where you can add words. Nothing goes until you press Send to your agent, over the chat box.{rows.some(r => r.signed) ? ' A signed card then asks for your sign-off again.' : ''}</p>
    <ul className="dlist pl-list" aria-labelledby="pl-h" onKeyDown={move}>
      <li><button type="button" className="pl-row any" onClick={() => ask(x.ask)}><Icon n="spark" /><span><b>Let your agent choose the card</b></span></button></li>
      {rows.map(r => <li key={r.n}><button type="button" className="pl-row" aria-disabled={r.locked || undefined} onClick={() => { if (!r.locked) place(r.n); }}>
        {r.img ? <img src={r.img} alt="" loading="lazy" /> : <span className="ph" aria-hidden="true" />}
        <span><span className="pl-n"><b>Card {r.n}</b> <span className="time">{r.when}</span></span><small>{r.words}</small>
          {r.locked ? <small className="pl-why">Locked. Untick Lock on this card first.</small> : r.waits ? <small className="pl-why">{r.waits === x.name ? 'It waits there already.' : `This takes the place of ${r.waits}, which waits there.${r.typed ? ' Your words stay.' : ''}`}</small> : null}</span>
      </button></li>)}
    </ul>
  </>;
}
