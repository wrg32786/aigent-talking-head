// The person's sign-off on storyboard cards given in the AIgent Inbox: a word card answered Yes and signed with their passphrase key
// (the Inbox page derives an Ed25519 key from it). Studio checks the signature itself, the way the fleet-delivery listener does
// (aigent-os plugins/aigent-inbox/hooks/register.ts: inboxSignedText, INBOX_VERIFY, inboxProof), against the key pinned by
// /inbox-pin in ~/.aigent/inbox-pin.json. An unsigned answer is refused: every session on their account can write one.
// Threat model: the sign-off gates stop the AI skipping the person through its own tools. A hostile local process or a swapped
// Inbox page is out of scope (shortcut: a proof forwarded by the plugin itself, should that ever change).
// In: the Inbox slug, the answer doc, the open job and its storyboard.
// Out: the cards signed off, or an error saying why not.
import { createPublicKey, verify } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import * as SBR from './sb-ready.mjs';

const WEEK = 7 * 24 * 60 * 60 * 1000;
// the exact text the page signs (register.ts inboxSignedText): one array, in this order
export const signedText = (slug, a) => JSON.stringify([1, slug, a.decision ?? null, a.rev ?? null, a.seat ?? null, a.kind ?? null, a.word === true,
  a.q ?? null, a.yes ?? null, a.choice ?? null, a.text ?? '', a.at ?? null]);
// an Ed25519 signature's 64 bytes from its one canonical spelling (86 base64url characters), or null, as register.ts inboxSigBytes
const sigBytes = sig => { if (typeof sig !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(sig)) return null; const b = Buffer.from(sig, 'base64url'); return b.length === 64 && b.toString('base64url') === sig ? b : null; };
export const pinFile = () => process.env.STUDIO_INBOX_PIN || join(homedir(), '.aigent', 'inbox-pin.json');
const pinOf = slug => { try { const p = JSON.parse(readFileSync(pinFile(), 'utf8'))[slug]; return p && typeof p.pub === 'string' && typeof p.fp === 'string' ? p : null; } catch { return null; } };
// the id of an Inbox card that asks the person to sign off cards of this board: sb.<job>.<board signature>.<cards: 5, 1-3-5 or all>
export const decisionId = (job, signature, cards) => `sb.${job}.${signature}.${cards === 'all' ? 'all' : [].concat(cards).join('-')}`;
// the words of that card, which Studio owns: the Inbox page shows q and yes, not the id, so the Yes he signs names the cards it signs off
export const cardText = (job, cards) => { const all = cards === 'all', list = all ? [] : [].concat(cards).map(Number);
  return { q: `Sign off the storyboard of ${job}?`, yes: `Studio signs off ${all ? 'every storyboard card' : `storyboard card${list.length === 1 ? '' : 's'} ${list.join(', ')}`} of ${job}, as the board is now.` }; };
// the whole card an agent posts in the Inbox for these cards of this board. ctx: what the checks found on them, so the person knows before they sign
export const card = (job, board, cards) => ({ id: decisionId(job, board.signature, cards), ...cardText(job, cards), ctx: SBR.checksSay(cards === 'all' ? board.cards : board.cards.filter(c => [].concat(cards).map(Number).includes(c.n))), word: true });
const spentFile = (root, job) => join(root, 'jobs', job, 'inbox-signed.json');
const spentOf = (root, job) => { try { return JSON.parse(readFileSync(spentFile(root, job), 'utf8')); } catch { return []; } };

// the cards a signed Yes names on this board, or an error (code 403) saying why it does not count
export function check({ slug, answer: a, job, board, spent = [], now = Date.now() }) {
  const no = why => { throw Object.assign(new Error(`Not signed off from the Inbox: ${why}.`), { code: 403 }); };
  if (!a || typeof a !== 'object') no('no answer was given');
  if (typeof a.sig !== 'string' || typeof a.fp !== 'string') no('the answer is not signed (any session on their account can write an answer, so only one signed with their key counts)');
  const sig = sigBytes(a.sig); if (!sig) no('the signature is malformed');
  if (a.word !== true) no('the card was not a word card');
  if (a.choice !== 'Yes') no(`the answer is ${JSON.stringify(a.choice ?? null)}, not Yes`);
  if (!(typeof a.yes === 'string' && a.yes.trim())) no('the card had no Yes text');
  if (!(now - +a.at <= WEEK)) no('the answer is older than a week');
  const pin = pinOf(slug); if (!pin) no('no key is pinned for this Inbox (/inbox-pin)');
  if (a.fp !== pin.fp) no('it is not signed with the pinned key');
  let ok = false;
  try { ok = verify(null, Buffer.from(signedText(slug, a), 'utf8'), createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pin.pub, 'base64url')]), format: 'der', type: 'spki' }), sig); } catch {}
  if (!ok) no('the signature does not match their key');
  if (spent.includes(a.sig)) no('this signed answer was used already');
  const m = /^sb\.([a-z0-9][a-z0-9-]*)\.([0-9a-f]{8,})\.(all|\d+(?:-\d+)*)$/.exec(String(a.decision || ''));
  if (!m) no('the card is not a storyboard sign-off card (sb.<job>.<board signature>.<cards>)');
  if (m[1] !== job) no(`the card is for ${m[1]}, and the open video is ${job}`);
  if (m[2] !== board.signature) no('the storyboard changed since the card was made, so ask again on the board as it is now');
  const cards = m[3] === 'all' ? board.cards : m[3].split('-').map(n => board.cards.find(c => c.n === +n) || no(`there is no card ${n}`));
  if (a.yes !== cardText(job, m[3] === 'all' ? 'all' : m[3].split('-')).yes) no('the Yes they signed does not name the cards the card id signs off (post the card with Studio\'s words: storyboard_signoff_card)');
  return { cards, all: m[3] === 'all', fp: pin.fp };
}

// check, then sign the cards off and spend the signature (one signed answer signs off once)
export function approve({ root, slug, answer, job, board, now = Date.now() }) {
  const spent = spentOf(root, job), r = check({ slug, answer, job, board, spent, now }), sum = SBR.summary(root, job, r.cards);
  if (sum.text.length) throw Object.assign(new Error(SBR.textMessage(sum)), { code: 409 }); // before the signature is spent
  const f = spentFile(root, job); writeFileSync(f + '.tmp', JSON.stringify([...spent, answer.sig])); renameSync(f + '.tmp', f);
  for (const c of r.cards) SBR.setReady(root, job, c, true, now, { by: 'inbox', decision: answer.decision, keyFp: r.fp }); // keyFp: never fp, the card's own (sb-ready status)
  return r;
}
