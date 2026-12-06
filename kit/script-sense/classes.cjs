// What a line of the script is doing, and the treatment that follows from it (Higgsfield section 6.2). The table is the guide the agent reads (npm run
// effects:skills writes skills/aigent-studio/topics/script-sense.md from it) and the rules here are the fallback that classifies a script with no model.
// fires: what Studio puts on that line, best first, as ids of its catalog (kit/effect-use.json, kit/graphics.json, effects/catalog.json) or line graphics
// (line:..., kit/line-graphics). size: set-piece (rationed: each kind once), graphic (a small one), title (words only) or plain. fx: focus zoom and flicker,
// the scarce effects (rules.cjs gives them to the strongest four words). later: what the treatment still needs that comes in a later run.
// In:  the lines of a script ({ said }), the index of one, and what is known around it: the brand of the video, the lines that have B-roll
// Out: TABLE, classify(lines, i, ctx) { id, how, name } (how: the rule that matched, in plain words; name: the brand or product a brand or name line says)
'use strict';
const W = require('./words.cjs');
const TABLE = [
  { id: 'hook', label: 'Hook question', size: 'title', fires: ['titleStyle:hero-word', 'titleBuild:word'], fields: { layer: 'behind' }, fx: ['flicker', 'focus-zoom'],
    does: 'the biggest word goes behind the head, with a flicker on it and a focus zoom', why: 'the first seconds decide if people stay: one big word they cannot miss',
    when: 'the first line, a question or a claim that makes them stay', where: 'above the head, the hero behind it, the person big in the middle', avoid: 'a greeting, a logo, more than one big word' },
  { id: 'contrast-pair', label: 'Not this, that', size: 'title', fires: ['transition:whip-pan', 'titleBuild:word'], later: 'the speaker moves side to side with the words (camera, run 2)',
    does: 'two mirrored side shots joined by a whip: the words swap sides with the speaker', why: 'two halves of one thought: the eye follows them across',
    when: 'a "not this" line and the line that answers it ("It isn\'t the AI. It\'s how you ask it.")', where: 'a column beside the head, the other side for the second half', avoid: 'a versus card for one thought, a shake on every "but"' },
  { id: 'screen-action', label: 'Done on a screen', size: 'graphic', fires: ['graphic:typed-chat', 'titleBuild:word'],
    does: 'a small mock of that screen doing the thing: the line types in as it is said', why: 'they see the thing done, not a word about it',
    when: 'the line says what someone types, asks, clicks or searches', where: 'the lower middle, inside the safe area, never on the face', avoid: 'a whole app drawn from memory, more than ten words typed' },
  { id: 'bad-consequence', label: 'A bad consequence', size: 'title', fires: ['effect:moody', 'titleBuild:word'], fields: { grade: 'bw' },
    does: 'the colour drains over the phrase and comes back on the next cut', why: 'the picture feels what the words say, and the turn after it lands brighter',
    when: 'what goes wrong the usual way: the average answer, the soggy crust, the plateau', where: 'the whole picture, the words in front', avoid: 'a drain longer than the phrase, two in a row' },
  { id: 'turn', label: 'A two-word turn', size: 'title', fires: ['effect:lean-in', 'titleStyle:hero-word'], fx: ['shutter'],
    does: 'a one-second tight punch-in on two big words', why: 'a short turn needs a short hard hit, and the story changes gear there',
    when: 'two or three words that turn the story: "Try this.", "Here\'s how."', where: 'close on the face, the words above the head', avoid: 'a long line, a turn every few seconds' },
  { id: 'list', label: 'A list', size: 'set-piece', piece: 'panels', fires: ['line:count-frames', 'titleBuild:built-list', 'graphic:checklist'], later: 'the panels that light up on their items (run 2); until then each item comes up big as it is said',
    does: 'a built list, each item joining under the last on its spoken word and staying up', why: 'they can follow along and count with you',
    when: 'two to four parallel items, or a count followed by its items', where: 'spaced rows above the head, in one ink', avoid: 'more than four items, a list with no words to light' },
  { id: 'broll-line', label: 'Shows what it says', size: 'set-piece', piece: 'broll', fires: ['broll'],
    does: 'the B-roll that shows it: full frame when it is a vertical layout, on a screen behind the speaker when it is landscape', why: 'the picture says it better than the words',
    when: 'the line names a thing that can be shown, and there is a clip of it', where: 'full frame or a screen inside the shot', avoid: 'a clip that only sounds like the line, a clip run past its own end' },
  { id: 'bridge', label: 'A bridge', size: 'set-piece', piece: 'takeover', fires: ['graphic:chapter-card'], later: 'the speaker in a window over the colour (run 2)',
    does: 'a full-colour takeover with the speaker in a window, once, between chapters', why: 'it marks the chapter break and rests the eye after the same room',
    when: 'a line that links two parts and has nothing to show ("That habit runs everything we do now.")', where: 'the whole frame', avoid: 'more than one per chapter, a bridge in the first seconds' },
  { id: 'credential', label: 'A credential with a number', size: 'title', fires: ['titleEffect:count-up', 'graphic:stat-callout', 'titleStyle:hero-word'], fx: ['focus-zoom'],
    does: 'a focus zoom on the number', why: 'the proof is the number: everything else goes soft round it',
    when: 'what they did, with a number: years, clients, money spent', where: 'the number big beside or behind the head', avoid: 'a number they did not say, two counters in a row' },
  { id: 'symbol', label: 'A word with a symbol', size: 'graphic', fires: ['graphic:icon-badge'],
    does: 'one small literal graphic and nothing else', why: 'everyone knows that symbol, so one small mark says it, and the line stays quiet',
    when: 'a word everyone has a symbol for: live, love, fire, idea, done', where: 'beside the word, on its layer', avoid: 'a big effect on the same line, a symbol for a word that is not said' },
  { id: 'brand', label: 'The brand', size: 'set-piece', piece: 'brand', fires: ['effect:spotlight', 'line:brand-logo', 'titleBuild:word'], fx: ['focus-zoom'], later: 'the brand\'s own type, each word on its word (run 2)',
    does: 'the room goes dark and the speaker stays lit for exactly that sentence, with the brand\'s real mark, or its name big when there is no mark yet', why: 'it feels like the brand\'s own moment without a cut',
    when: 'the line that says the video\'s own brand', where: 'the whole frame, the speaker untouched', avoid: 'a brand look on any other line, a mark drawn from memory' },
  { id: 'name', label: 'A name', size: 'graphic', fires: ['line:brand-logo', 'graphic:app-label', 'titleBuild:word'],
    does: 'its real logo on the name, small, for a second or two; with no real logo yet, the name as the big word', why: 'so they can find it',
    when: 'a product, app or company is named', where: 'beside the head at eye height, never on the mouth', avoid: 'a logo drawn from memory, a letter on a tile, two names at once' },
  { id: 'price', label: 'A price', size: 'title', fires: ['titleStyle:hero-word', 'graphic:price-tag'], fields: { layer: 'behind' },
    does: 'the big numeral behind the head', why: 'the price is the one thing they must remember',
    when: 'the line says a price', where: 'behind the head, the cap biting into its foot', avoid: 'a price they did not say, "free" on a paid product' },
  { id: 'count', label: 'A count', size: 'graphic', fires: ['line:count-frames', 'titleEffect:count-up', 'graphic:number-pop'], later: 'the tiles that count up (run 2)',
    does: 'that many tiles, counting up', why: 'they see how many, not only hear it',
    when: 'the line counts things: "all nine builds", "three things"', where: 'beside the head or under the chin', avoid: 'a count over twelve, a chart for one number' },
  { id: 'tagline', label: 'The tagline', size: 'title', fires: ['titleStyle:hero-word', 'titleBuild:word'], fx: ['focus-zoom', 'flicker'],
    does: 'a focus zoom, and a flicker on its last word', why: 'the line they should take away gets the last big moment before the ask',
    when: 'the claim near the end, before the call to action', where: 'above the head, the last word behind it', avoid: 'a second tagline' },
  { id: 'cta', label: 'The call to action', size: 'set-piece', piece: 'end-card', fires: ['graphic:end-card', 'graphic:cta-card', 'titleStyle:hero-word'],
    does: 'the end card, with the click on the last word', why: 'this is what they should do: it stays until the end',
    when: 'the ask at the end: comment a word, follow, the link, start, join', where: 'the end card, or the word big on the chest', avoid: 'a second ask, B-roll over it, a word nobody said' },
  { id: 'plain', label: 'A plain line', size: 'title', fires: ['titleBuild:word'],
    does: 'plain: the words in a column beside the head, or the bold word behind it', why: 'a short reason or a people line carries itself, and the lines round it stand out',
    when: 'a short reason, a people line, anything the table has no move for', where: 'beside or behind the head', avoid: 'an effect for the sake of one' },
];
const BY = Object.fromEntries(TABLE.map(c => [c.id, c]));

const words = s => String(s || '').split(/\s+/).filter(Boolean), low = s => String(s || '').toLowerCase().replace(/[‘’]/g, "'");
const NEG = /\b(isn't|is not|aren't|wasn't|don't|doesn't|didn't|won't|can't|never|not|no longer|stop)\b/, POS = /^(it's|it is|this is|that's|they're|you're|we're|here's|instead|but|the real|what matters)\b/;
const MOST = /^(?:most people|everyone|everybody|people usually|they all|most of us)\b/; // "Most people rinse it." and the "Don't" after it
const SCREEN = /\b(type|types|typed|typing|prompt|paste|click|clicks|tap|taps|search|searches|google|scroll|swipe|text (?:me|them)|hit (?:enter|send)|ask (?:chatgpt|claude|gemini|ai|the ai))\b/;
const PRICE = /[$£€]\s?\d|\b\d[\d,.]*\s?(?:dollars|bucks|euros|pounds|a month|per month)\b|\b(?:nine|nineteen|twenty|forty|fifty|ninety|hundred)[- ]?(?:nine )?dollars\b/;
const COUNT = /\b(?:\d+|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+(?:\w+\s)?(?:things|steps|ways|reasons|tips|rules|builds|lessons|mistakes|questions|tools|apps|days|weeks|courses|videos|templates|clients|sets|reps|exercises|ingredients|minutes|followers|subscribers|views|sales|customers|members|students|downloads|users|people|orders|leads|likes|signups)\b/;
const CRED = /\b(?:i|we)(?:'ve| have| had)?\s+(?:spent|made|built|grown|grew|helped|taught|sold|run|coached|trained|cooked|worked|lost|shipped|served|written|raised|done|hit|reached|crossed|passed|got)\b/;
const QTY = /\d|\b(?:millions?|thousands?|hundreds?|years|decades|clients|students|customers|dozens?)\b/;
const BRIDGE = /^(?:that|this|which|and that|so that)(?:'s)?\b/;
const TURN = /^(?:try this|here'?s how|watch this|do this|but wait|listen|here'?s the (?:trick|thing|secret)|so here'?s what)\b/;
const QUESTIONY = /\?\s*$|^(?:what|why|how|who|did|do|does|are|is|have|ever|you think|stop)\b/;
// a list: three items or more between commas, a few words each, the last joined by "and" or "or" ("Squat, push, pull, and rest", "Flour, water, salt and
// time"). A comma after a word that only leads in is no item: "So, honestly, I tried it and it worked" and "Then, after two weeks, I quit" are no lists
const OPENER = /^(?:so|then|now|look|listen|well|ok|okay|honestly|basically|actually|seriously|and|but|plus|also|still)$/;
const listy = said => { const p = String(said).split(/,\s*/).map(x => low(x).replace(/[.!?;:]+$/, '').trim()).filter(Boolean), it = OPENER.test(p[0] || '') ? p.slice(1) : p, z = it[it.length - 1] || '';
  return it.length >= 3 && it.every(x => words(x.replace(/^(?:and|or)\s+/, '')).length <= 5) && (/^(?:and|or)\s/.test(z) || (/ (?:and|or) /.test(z) && words(z).length <= 4)); };

// lines: [{ said }]. ctx: { brand: [names of the video's own brand], broll: Set of the indices of lines that have a clip }
function classify(lines, i, ctx = {}) {
  const said = String(lines[i].said || ''), t = low(said).trim(), ws = words(said), n = lines.length, next = low((lines[i + 1] || {}).said || '').trim(), prev = low((lines[i - 1] || {}).said || '').trim();
  const has = list => list.find(b => b && new RegExp(`\\b${String(b).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t));
  const rules = [
    ['cta', () => i >= n - 2 && W.CTA.test(said) && 'it asks them to act, at the end'],
    // a first line that lists is a list: each item lands as it is said, which is the hook (lap1: "content, courses and reels" got one big CONTENT)
    ['list', () => listy(said) && 'it lists parallel things'],
    ['hook', () => i === 0 && (QUESTIONY.test(t) ? 'the first line asks the hook question' : 'the first line has to make them stay')],
    ['brand', () => { const b = has(ctx.brand || []); return b && { how: `it says the video's own brand, ${b}`, name: b }; }],
    ['contrast-pair', () => (MOST.test(t) && NEG.test(next) ? 'what most people do, before the line that says not to' : NEG.test(t) && MOST.test(prev) ? 'the "not this" answer to what most people do' : NEG.test(t) && POS.test(next) ? 'a "not this" line, answered by the next' : POS.test(t) && NEG.test(prev) && !NEG.test(t) ? 'the answer to the "not this" line before it' : / instead of | rather than |\bnot\b[^.]{1,40}\bbut\b/.test(t) && 'it puts one thing against another')],
    ['screen-action', () => SCREEN.test(t) && 'it says what someone does on a screen'],
    ['credential', () => CRED.test(t) && QTY.test(t) && 'what they did, with a number'],
    ['price', () => PRICE.test(t) && 'it says a price'],
    ['count', () => COUNT.test(t) && 'it counts things'],
    ['turn', () => (ws.length <= 3 && (TURN.test(t) || W.IMPERATIVE.has(W.norm(ws[0])))) || (TURN.test(t) && ws.length <= 5) ? 'a short turn in the story' : null],
    ['name', () => { const x = has((ctx.names || []).filter(m => /[a-z]/.test(m))); return x && { how: `it names ${x}`, name: x }; }], // a word only stressed in capitals is no name (kit/names.cjs)
    ['symbol', () => { const w = ws.map(W.norm).find(x => W.SYMBOL[x]); return w && `"${w}" has a symbol everyone knows`; }],
    ['bad-consequence', () => i > 0 && ws.map(W.norm).some(x => W.BAD.has(x)) && 'it says what goes wrong'],
    ['tagline', () => i >= n * 0.6 && i >= n - 3 && ws.length >= 4 && !/\?/.test(said) && !(lines.slice(i + 1).some(l => !W.CTA.test(String(l.said || '')))) && 'the last claim before the ask'],
    ['bridge', () => i >= n * 0.25 && i <= n * 0.75 && BRIDGE.test(t) && !/\d/.test(t) && ws.length <= 10 && 'it links two parts and has nothing to show'],
    ['broll-line', () => ctx.broll && ctx.broll.has(i) && 'there is a clip that shows it'],
  ];
  for (const [id, test] of rules) { const r = test(); if (r) return typeof r === 'string' ? { id, how: r } : { id, ...r }; } // name: the brand or product it names, its hero
  return { id: 'plain', how: ws.length <= 8 ? 'a short line that carries itself' : 'nothing in it asks for more than the words' };
}
module.exports = { TABLE, BY, classify };
