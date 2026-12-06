// The word tables the script is read by (Higgsfield section 4.4, brief26 B3 and B4): which words carry a line and which only lead into it. Plain lists, so the
// rules that use them stay short and a person can read why a word was or was not the bold one.
// In:  a word as it is written ("isn't", "$9", "Ask")
// Out: norm(word), and the kinds: small (lead-in), filler, negation, number, imperative, question, symbol, bad (a bad consequence), cta
'use strict';
const set = s => new Set(s.split(/\s+/).filter(Boolean));
// pronouns, articles, connectives, prepositions, and the fillers a line can start with (B4: then, before, while ... never the bold word)
const SMALL = set(`a an the and or but so of to in on at for with by from into onto over under as if than then that this these those it its it's i i'm i've i'd i'll
  me my mine we we're we've our ours you you're you've your yours he she him her his they them their there here is are was were be been being am do does did
  have has had will would can could should just also really very about after before while when because still even again too up out off yet now well like
  get got go going gonna want wanna let let's okay ok oh um uh yeah yes no-one which who whom what where why how here's there's that's what's`);
const FILLER = set('then before after while when because still also really very about from just actually basically literally kind sort like');
const NEGATION = set(`not no never nobody nothing none nowhere isn't aren't wasn't weren't don't doesn't didn't won't can't cannot couldn't shouldn't wouldn't
  stop without instead nope neither nor else else's`);
const QUESTION = set('what why how who when where which');
const NUMWORD = set('zero one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred hundreds thousand thousands million millions billion billions half double triple dozen');
// verbs a line opens with to tell the viewer to do something (Higgsfield: TRY, ASK IT, GIVE IT, TEACH IT)
const IMPERATIVE = set(`try ask give start join comment unlock build write type use get make watch follow save learn stop do put take check grab see book buy sign
  click tap send download read add teach show tell keep skip drop swap cook bake salt stir heat chop mix preheat season taste rest lift squat push pull train run
  eat drink sleep stretch breathe hold plan pick choose post film record edit open`);
// words people know a symbol for: one small literal graphic says them (6.2). The glyphs are the icon badge's (kit/graphics.json icon-badge)
const SYMBOL = { live: 'play', video: 'play', watch: 'play', record: 'play', love: 'heart', heart: 'heart', fire: 'fire', hot: 'fire', viral: 'fire', fast: 'bolt', faster: 'bolt',
  power: 'bolt', energy: 'bolt', star: 'star', best: 'star', favorite: 'star', favourite: 'star', alert: 'bell', reminder: 'bell', notification: 'bell', new: 'spark',
  idea: 'spark', magic: 'spark', secret: 'lock', private: 'lock', locked: 'lock', password: 'lock', done: 'check', checked: 'check', approved: 'check', add: 'plus', bonus: 'plus' };
// a bad consequence: what goes wrong when it is done the usual way (6.2 "drain the colour")
const BAD = set(`fail fails failed failing lose loses losing lost waste wastes wasted worse worst average generic bland boring broken stuck plateau plateaus quit
  quits injured injury soggy burnt burned overcooked dry tough ignored ignore ignores nobody guess guesses mess mistake mistakes wrong`);
const CTA = /\b(comment|follow|subscribe|link in (?:my )?bio|sign up|join|dm me|download|book (?:a|your) call|get (?:it|yours|started)|start (?:for|now|today|in|your)|try it (?:free|now)|grab (?:it|yours|the)|save this|share this|tap the|click the|apply now)\b/i;
const norm = w => String(w || '').toLowerCase().replace(/[‘’]/g, "'").replace(/^[^\p{L}\p{N}$£€]+|[^\p{L}\p{N}%]+$/gu, '');
const isNumber = w => /[$£€]?\d/.test(w) || NUMWORD.has(norm(w));
const kind = w => { const x = norm(w); return isNumber(w) ? 'number' : NEGATION.has(x) ? 'negation' : QUESTION.has(x) ? 'question' : SMALL.has(x) ? 'small' : FILLER.has(x) ? 'filler' : 'content'; };
module.exports = { SMALL, FILLER, NEGATION, QUESTION, NUMWORD, IMPERATIVE, SYMBOL, BAD, CTA, norm, isNumber, kind };
