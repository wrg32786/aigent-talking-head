// Line graphics: what a line of the script asks to see, tied to the words that say it (brief26 group a). This is the module's one open file; its parts are
// one file each and private but the one the page draws with: brand-logo.cjs (a brand named gets its real mark, or nothing pretends to be one), typed-line.cjs
// (what a line says is typed), typed-chat.cjs (the chat box it types in, drawn by kit/overlay.html), onset-at.cjs (a fire on the onset of its word), sticky-stack.cjs (short beats stacked, each on its word).
// In:  the job, the names said and their brand list; a line as it is said
// Out: logoFor(job, name, brands) { icon, from, why } or { missing }; typedOf(said) the words typed, or null; onsetAt(words, line, at) { i, start, word } or null; stickyOf(said) { say, text, items } or null
'use strict';
const { logoFor } = require('./brand-logo.cjs');
const { typedOf, tooLong } = require('./typed-line.cjs');
const { onsetAt } = require('./onset-at.cjs');
const { stickyOf, HOLD } = require('./sticky-stack.cjs');
module.exports = { logoFor, typedOf, tooLong, onsetAt, stickyOf, STICKY_HOLD: HOLD };
