// "Looks good, sign all" on the new Studio page's storyboard, as plain rules with no React and no DOM, so the Node tests read
// them (test/studio-board-signall.test.mjs). Found while making a real ad: checking 28 cards one at a time was slow. It signs
// only on the person's own click on the page (Storyboard.jsx; never from the chat or by an agent), each card as it stands,
// with its current revision, one card at a time through the route the card's own checkbox uses. A card with something to fix,
// or one they locked, is skipped and named; so is one the server refuses.
// In:  the board from GET /api/storyboard; mine: effect requests sent that it does not have yet (place.js); post(body), which sends POST /api/storyboard/ready and throws what the server said
// Out: signPlan(board, mine) -> { sign: [{ n, revision }], skip: [{ n, why }], ready: [n] }; signAll(board, post, mine) -> { signed, skipped,
//      ready }; planSaid(plan), skipRows(plan) and signSaid(result), the lines the page shows before and after
import { ts, stopsOf, list } from './board.js';
import { asksOf, nameOf } from './place.js';

// an effect they asked for, or asked to have off, that the board does not have so yet, whatever the agent said, with the cards it
// waits on: the one that shows it and the one its note is under (a new draft can number them again), since signing that one closes it
const undone = (b, mine) => (b.cards || []).flatMap(k => asksOf(b, k, mine).filter(a => a.state !== 'placed').map(a => ({ id: a.id, on: [+k.n, +a.under] })));
// why a card is not signed with the others; null when it may be
export function holdOf(b, c, asks = undone(b)) {
  if (c.pin && c.pin.locked) return 'locked by you';
  const stop = stopsOf(b, c.n)[0];
  if (stop) return `${ts(stop.at)} ${stop.what}`;
  if (c.unchecked) return String(c.unchecked.why || 'its text is still being checked');
  if (c.missing && c.missing.length) return 'a B-roll clip it uses is gone';
  if (c.doublesUnchecked) return 'its titles and captions could not be checked for words shown twice';
  if (c.doubles && c.doubles.length) return 'a title and the captions show the same words';
  // a question or a change they wrote under it that the agent has not answered yet (done: place.js answered): signing it would close that
  if ((b.openNotes || []).some(x => +x.n === +c.n && !x.done)) return 'your agent hasn\u2019t answered your note yet';
  const ask = asks.find(a => a.on.includes(+c.n));
  return ask ? `your ${nameOf(ask.id)} request isn\u2019t done yet` : null;
}

export function signPlan(b, mine) {
  const sign = [], skip = [], ready = [];
  if (!b || !b.ready || !Array.isArray(b.cards)) return { sign, skip, ready };
  const asks = undone(b, mine);
  for (const c of b.cards) {
    if (c.ready) { ready.push(c.n); continue; }
    const why = holdOf(b, c, asks);
    if (why) skip.push({ n: c.n, why }); else sign.push({ n: c.n, revision: c.revision });
  }
  return { sign, skip, ready };
}

// the server's words for a refusal, as the reason a card was skipped
const refusal = m => {
  m = String(m || 'Studio said no').replace(/[.\s]+$/, '');
  return /show the storyboard with its stills/i.test(m) ? 'it changed after this page loaded it' : m[0].toLowerCase() + m.slice(1);
};

// One card after the other, never two at once (each writes the job's storyboard.ready.json). Only the cards of the plan the
// person saw are posted, each with the revision it had then; a refusal is named and the rest go on.
export async function signAll(b, post, mine) {
  const plan = signPlan(b, mine), signed = [], skipped = [...plan.skip];
  for (const c of plan.sign) {
    try { await post({ n: c.n, ready: true, revision: c.revision }); signed.push(c.n); }
    catch (e) { skipped.push({ n: c.n, why: refusal(e && e.message) }); }
  }
  skipped.sort((x, y) => x.n - y.n);
  return { signed, skipped, ready: plan.ready };
}

const cards = ns => (ns.length === 1 ? `card ${ns[0]}` : `cards ${list(ns.map(String))}`);
const skips = s => s.map(x => `card ${x.n}, ${x.why}`).join('; ');

// what the confirm step says: what it signs and how many it leaves, before anything is sent; each one it leaves is a row under it, with the way to it
export function planSaid(p) {
  if (!p.sign.length) return p.skip.length ? 'Nothing to sign: every card left has something to look at first.' : 'Every card is already signed.';
  return `Signs ${p.sign.length === 1 ? 'one card as it is' : p.sign.length + ' cards as they are'} now: ${cards(p.sign.map(x => x.n))}.${p.skip.length ? ` Skips ${p.skip.length === 1 ? 'one' : p.skip.length}.` : ''}`;
}
export const skipRows = p => p.skip.map(x => ({ n: x.n, says: `Card ${x.n}: ${x.why}.` }));
// and after: what was signed and what was not, by number and reason
export function signSaid(r) {
  const a = r.signed.length ? `Signed ${cards(r.signed)}.` : 'Signed no card.';
  return r.skipped.length ? `${a} Not signed: ${skips(r.skipped)}.` : a;
}
