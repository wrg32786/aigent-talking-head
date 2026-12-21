// The new Studio page's keyboard, as plain rules with no React and no DOM, so test/studio-keys.test.mjs reads them. Cmd or
// Ctrl and K opens the commands; Cmd or Ctrl and Enter sends to the AI; [ and ] go to the previous and next card; B switches
// Board and Detail; C points at the frame on screen; A says Looks good on the current card; Space plays and pauses; J, K and L
// go back, pause and go forward; Escape closes. None of them while the person types in a field. The chat is never a target.
// A single letter, a bracket or Space acts only while the focus is on the stage (WCAG 2.1.4; App.jsx onStage), so a stray or
// dictated letter elsewhere does nothing.
// In:  a keydown event (key, ctrl, meta, alt, shift, target), the platform
// Out: KEYS, isTyping(target), keyAction(e, platform), JUMP, hintOf(id, platform), commandList(platform), paletteEnter(o)
import { isMac, DRAWERS } from './shell.js';

export const JUMP = 5; // seconds J and L move the player
// what each key does, in the order the commands list shows them; mod: Cmd on a Mac, Ctrl elsewhere. click: the control on the page that
// does the same, by its label and the file that draws it. Members click and chat; they do not run commands, so a key or a
// command is an extra for something already on the page, and test/studio-keys.test.mjs fails one with no control
export const KEYS = [
  { id: 'commands', key: 'k', mod: true, says: 'Open the commands', typing: true },
  { id: 'send', key: 'Enter', mod: true, says: 'Send to the AI', typing: true, click: { label: 'Send', in: 'ChatRail.jsx' } },
  { id: 'prev', key: '[', says: 'Previous card', click: { label: 'The whole video, card by card', in: 'Storyboard.jsx' } },
  { id: 'next', key: ']', says: 'Next card', click: { label: 'The whole video, card by card', in: 'Storyboard.jsx' } },
  { id: 'view', key: 'b', says: 'Board or Detail', click: { label: 'How the cards are shown', in: 'Storyboard.jsx' } },
  { id: 'point', key: 'c', says: 'Point at the frame on screen', click: { label: 'Point at something', in: 'Watch.jsx' } },
  { id: 'approve', key: 'a', says: 'Looks good on the current card', click: { label: 'Looks good', in: 'BoardCard.jsx' } },
  { id: 'play', key: ' ', says: 'Play or pause', click: { label: 'MediaPlayButton', in: 'Watch.jsx' } },
  { id: 'back', key: 'j', says: `Back ${JUMP} seconds`, click: { label: 'MediaTimeRange', in: 'Watch.jsx' } },
  { id: 'pause', key: 'k', says: 'Pause', click: { label: 'MediaPlayButton', in: 'Watch.jsx' } },
  { id: 'forward', key: 'l', says: `Forward ${JUMP} seconds`, click: { label: 'MediaTimeRange', in: 'Watch.jsx' } },
  { id: 'close', key: 'Escape', says: 'Close', typing: true, click: { label: 'Close ', in: 'Drawer.jsx' } },
];

// a field the person types in: their keys are theirs, not shortcuts (a checkbox or a button is no field)
export function isTyping(t) {
  if (!t || !t.tagName) return false;
  if (t.isContentEditable) return true;
  const tag = String(t.tagName).toUpperCase(), type = String(t.type || '').toLowerCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return tag === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(type);
}

// The action a key asks for, or null. A key with Alt, or with a modifier it does not take, is the browser's or the system's.
// Space, the arrows and Enter on a button, a checkbox or a slider are that control's own, so those keys pass there too.
export function keyAction(e, platform = '') {
  const mod = isMac(platform) ? e.metaKey : e.ctrlKey, other = isMac(platform) ? e.ctrlKey : e.metaKey;
  if (e.altKey || other || e.isComposing) return null;
  const typing = isTyping(e.target), k = String(e.key || '');
  for (const s of KEYS) {
    if (!!s.mod !== !!mod) continue;
    if (s.key.length === 1 ? k.toLowerCase() !== s.key : k !== s.key) continue; // a letter in either case; a named key as it is named
    if (!s.mod && e.shiftKey) continue;
    if (typing && !s.typing) return null;
    if (s.id === 'play' && e.target && /^(?:(?:BUTTON|A|SUMMARY|INPUT|SELECT|TEXTAREA)$|MEDIA-)/i.test(String(e.target.tagName || ''))) return null;
    return s.id;
  }
  return null;
}

// how a key reads in the commands list and in a tooltip
export function hintOf(id, platform = '') {
  const s = KEYS.find(x => x.id === id); if (!s) return '';
  const k = s.key === ' ' ? 'Space' : s.key === 'Escape' ? 'Esc' : s.key.length === 1 ? s.key.toUpperCase() : s.key;
  return s.mod ? (isMac(platform) ? '\u2318' + k : 'Ctrl ' + k) : k;
}

// The commands as the palette lists them, each with the key that does it too. One list whatever the video's state: a list
// that changes under the person runs the palette's search again (Quick render says why when it cannot start, App.jsx).
// Signing a card is never a command, and neither are the keys the palette itself takes (Send, Close) or K's Pause.
export const commandList = platform => [
  { id: 'quick', label: 'Quick render', click: { label: 'Quick render', in: 'TopBar.jsx' } }, { id: 'new', label: 'New video', click: { label: 'New video', in: 'TopBar.jsx' } },
  ...DRAWERS.map(d => ({ id: 'drawer:' + d.id, label: 'Open ' + d.label, click: { label: d.label, in: 'shell.js' } })), { id: 'chat', label: 'Go to the chat box', click: { label: 'Message Studio', in: 'ChatRail.jsx' } },
  ...KEYS.filter(k => !['commands', 'send', 'close', 'pause', 'approve'].includes(k.id)).map(k => ({ id: k.id, label: k.says, hint: hintOf(k.id, platform), click: k.click })),
];

// Enter in the palette with no row chosen by the arrows: the first match runs, but only for words the person typed. With
// nothing typed and nothing chosen, Enter runs nothing (the APG combobox).
export const paletteEnter = ({ typed, active, first }) => (String(typed || '').trim() && !active && first ? first : null);
