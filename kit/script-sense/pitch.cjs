// Script sense, the pitch: how a script opens, how it asks, and what may be claimed on screen, after Drew Eric Whitman's Cashvertising (the agent's side,
// every rule with its why: video-ai-skills/cashvertising/SKILL.md) and, for a hook that stays abstract, Chip Heath and Dan Heath's Made to Stick (stick.cjs,
// video-ai-skills/made-to-stick/SKILL.md). A reel gets a second or two before a thumb moves on, so its first words carry it; the
// close asks for one thing, says exactly what to do and what they get for it; and nothing on screen claims what the person did not say. Each finding is a
// warning on the rules of its line (result 'warning'), never a block, and nothing here writes or changes a word: Studio never changes what the speaker
// meant. The agent fixes what Studio draws, asks the person, or offers a retake.
//   hook word       the words said in the first HOOK_S of the first line hold none of: a number, a question, a name, a strong opener, a core desire
//   desires         the core desires the first line speaks to, of the eight wants people are born with and the nine they learn (the book's list, in our
//                   words): a classification the agent reads and can state, never a warning
//   no ask          an ad whose last two lines ask for nothing
//   two asks        the close asks for two things or more ("comment and follow")
//   vague ask       it asks with no action to take ("check it out", "let me know")
//   comment what    it asks them to comment or DM with no word to send (the end card shows that word big: kit/rules.cjs ctaWord)
//   no benefit      the close (the ask and the line before it) never says what they get
//   unbacked claim  words on screen (a title's own text, a graphic's fields) claim scarcity, a deadline, a guarantee, a result, praise or a number that
//                   nothing the person said holds
//   no concrete or gap  the first line is abstract jargon and opens neither a concrete noun, number or name, nor a curiosity gap (Made to Stick, stick.cjs)
// In:  lines [{ n, start, end, said, class }] as index.cjs classified them, o { names, brand, ad: the video is an ad, words: [{ word, start }] on the
//      lines' clock when known, else a line's words are spread over its time }; for claims() the plan's beats [{ n, said, sense, fires: [{ id, fields }] }]
// Out: pitch(lines, o) { hook: { n, said, strong: [{ word, kind }] } | null, desires: [{ id, label, born, words }], ask: { n, actions, keyword } | null,
//      warnings: [{ n, rule, why, fix }] }; claims(beats) the unbacked claims as warnings, each also on its beat's sense.rules (an older one taken off
//      first); desiresOf(text); numbers(text); RULES [[rule, plain words]] for the guide; DESIRES; HOOK_S
'use strict';
const W = require('./words.cjs'), { ctaWord } = require('../rules.cjs'), ST = require('./stick.cjs');
const HOOK_S = 1.5, RATE = 2.5; // RATE: words a second when a line has no time of its own (150 a minute, as kit/studio/scripts.mjs counts)
const toks = s => String(s || '').split(/\s+/).filter(Boolean), q = s => `"${String(s).trim()}"`, bare = w => String(w).replace(/[^\p{L}\p{N}$£€%'’-]+$/u, '');

// the core desires, in our words: the eight people are born with first, then the nine they learn. words: what in a line speaks to each one, without
// the ones people also say as filler (you know, I live in, the rest), so a weak hook is not taken for a strong one
const D = (id, born, label, words) => ({ id, born, label, re: new RegExp(`^(?:${words})$`) });
const DESIRES = [
  D('live', true, 'to live long and stay healthy', 'health|healthy|alive|life|longer|die|dying|death|disease|sick|body|fit|fitness|gym|workout|weight|fat|muscles?|strong|stronger|energy|sleep|aging|ageing|younger|doctor|diet'),
  D('food', true, 'to enjoy food and drink', 'food|eat|eating|meals?|dinner|lunch|breakfast|cook|cooking|recipes?|tastes?|delicious|pasta|pizza|bread|coffee|drinks?|wine|beer|sauces?|chocolate|snacks?|hungry|restaurant|bake|baking|kitchen|dessert|steak|burger'),
  D('safe', true, 'to be free of fear, pain and danger', 'safe|safety|danger|dangerous|risk|risky|scared|fear|afraid|pain|painful|hurts?|scams?|hacked|stolen|warning|worry|worried|stress|stressed|anxious|anxiety|panic|threat'),
  D('love', true, 'love and attraction', 'date|dating|love|partner|girlfriend|boyfriend|crush|relationship|single|marry|married|marriage|romance|romantic|attractive|sexy|flirt|kiss'),
  D('comfort', true, 'a comfortable life', 'home|house|comfortable|comfort|relax|relaxed|vacation|holiday|retire|retired|retirement|weekends?|cozy|cosy|freedom|travel|beach'),
  D('win', true, 'to win and get ahead of others', 'win|wins|winning|winner|beat|best|better|top|ahead|rich|richer|wealth|wealthy|success|successful|pro|expert|elite|champion|leader|grow|growth|viral|famous|status|ranked?|outperform'),
  D('family', true, 'to care for and protect the people they love', 'kids?|child|children|son|daughter|baby|babies|family|families|mom|mum|mother|dad|father|parents?|wife|husband|dogs?|cats?|pets?|grandma|grandpa|protect'),
  D('approval', true, 'to be liked and approved of', 'friends?|followers|likes|liked|respect|respected|popular|approval|impress|impressed|embarrassed|embarrassing|judged|belong|community|compliments?|confidence|confident'),
  D('informed', false, 'to know what is going on', 'learn|learned|news|updates?|truth|facts?|research|study|studies|data|report|explained|guide|lessons?'),
  D('curious', false, 'curiosity', 'secrets?|nobody|hidden|surprising|weird|strange|mystery|reveal|revealed|unknown|imagine|discovered|discover'),
  D('clean', false, 'to be clean', 'clean|cleaner|cleaning|dirty|germs?|mess|messy|tidy|organized|organised|smells?|dust|wash|washing'),
  D('time', false, 'to save time and effort', 'fast|faster|fastest|quick|quicker|quickly|minutes?|seconds|hours?|time|automate|automated|automatic|shortcuts?|efficient|productive|productivity|workflow|effort|lazy|instantly|instant'),
  D('easy', false, 'ease and convenience', 'easy|easier|easiest|simple|simpler|simply|convenient|effortless|anywhere|anytime|handy'),
  D('quality', false, 'quality they can count on', 'reliable|quality|lasts|lasting|durable|proven|tested|trusted|solid|perfect'),
  D('looks', false, 'to look good', 'look|looks|looking|style|stylish|beautiful|beauty|skin|hair|outfits?|fashion|glow|pretty|handsome|cute|gorgeous'),
  D('money', false, 'to make or save money', 'money|cash|income|earn|earned|earning|earnings|profits?|revenue|pay|paid|salary|invest|investing|business|clients|customers|dollars|bucks|millions?'),
  D('bargain', false, 'a bargain', 'free|cheap|cheaper|cheapest|discount|deals?|sale|prices?|costs?|half|bargain|budget|afford|affordable'),
];
// the desires a text speaks to; a bad outcome speaks to the fear of it, an amount of money to money
function desiresOf(text) {
  const ws = toks(text).map(W.norm).filter(Boolean);
  return DESIRES.map(d => ({ d, hit: [...new Set(ws.filter(w => d.re.test(w) || (d.id === 'safe' && W.BAD.has(w)) || (d.id === 'money' && /^[$£€]\d/.test(w))))] })).filter(x => x.hit.length).map(({ d, hit }) => ({ id: d.id, label: d.label, born: d.born, words: hit }));
}

// ---------- the hook ----------
// a first word that opens strong (the book's headline openers, and a "not" that warns), a question's own words, and no "you" on its own
const OPENER = new Set(['free', 'new', 'finally', 'introducing', 'announcing', 'warning', 'stop', 'imagine', 'secret', 'nobody', 'how', 'why', 'what', 'who', 'quit', 'avoid', 'forget']);
const AUX = /^(?:do|does|did|are|is|was|were|can|could|would|will|should|have|has|ever|which)$/;
function kindOf(ws, i, L, names) {
  const x = W.norm(ws[i]), asks = /\?\s*$/.test(L.said);
  if (!x) return null; if (W.isNumber(ws[i])) return 'number'; if (names.has(x)) return 'name';
  if (asks && (W.QUESTION.has(x) || (i === 0 && AUX.test(x)))) return 'question';
  if (i === 0 && (OPENER.has(x) || W.NEGATION.has(x) || (x === 'if' && W.norm(ws[1]) === 'you'))) return 'opener';
  return desiresOf(ws[i]).length ? 'desire' : null;
}
function hookOf(lines, o) {
  const L = lines[0]; if (!L || !String(L.said || '').trim()) return null;
  // a name by its first word that says something: The AIgent Academy is aigent, never the
  const ws = toks(L.said), d = L.end - L.start, rate = d > 0.3 ? ws.length / d : RATE, names = new Set([...(o.names || []), ...(o.brand || [])].map(n => W.norm(toks(n).find(w => !W.SMALL.has(W.norm(w))))).filter(Boolean));
  const timed = (o.words || []).filter(w => +w.start >= L.start - 0.05 && +w.start < L.start + HOOK_S).length, k = Math.max(1, timed || Math.ceil(HOOK_S * rate));
  const all = ws.map((w, i) => ({ word: bare(w), kind: kindOf(ws, i, L, names), at: +(i / rate).toFixed(1) }));
  return { n: L.n, said: ws.slice(0, k).join(' '), strong: all.slice(0, k).filter(x => x.kind).map(({ word, kind }) => ({ word, kind })), later: all.slice(k).find(x => x.kind) || null };
}

// ---------- the ask ----------
// what a close asks them to do, each kind one ask however it is said: an action word at the start of a clause ("and follow", "Tap the link")
const ACT = [['comment', /^(?:comment|reply)$/], ['dm', /^(?:dm|message)$/], ['follow', /^follow$/], ['subscribe', /^subscribe$/], ['share', /^share$/, /^(?:this|it|with)$/], ['save', /^save$/, /^(?:this|it|for)$/],
  ['go', /^(?:tap|click|visit|join|download|book|buy|order|grab|get|start|try|sign|register|apply|enrol|enroll|shop)$/]];
const OPEN = new Set(['and', 'or', 'then', 'just', 'so', 'please', 'now', 'go', 'also', 'simply', 'to']);
const VAGUE = /\b(?:check (?:it|this|me|us|them) out|let me know|learn more|find out more|see more|stay tuned|reach out|hit me up|more info)\b/i;
const BENEFIT = /\b(?:i'?ll|i will|we'?ll|we will) (?:send|give|show|dm|share|teach)\b|\byou'?ll (?:get|have|learn|see|find|save|know)\b|\b(?:to|and) get\b|\bget (?:the|my|a|your|it|yours)\b|\bfor (?:the|my|a|your) \w+|\bso (?:you|that you)\b|\bto (?:learn|see|grab|claim|download|join|save|find)\b/i;
function asksIn(said) {
  const raw = toks(said), ws = raw.map(W.norm), got = new Set();
  ws.forEach((w, i) => { if (i && !/[,.;:!?]$/.test(raw[i - 1]) && !OPEN.has(ws[i - 1])) return; for (const [k, re, next] of ACT) if (re.test(w) && (!next || next.test(ws[i + 1] || ''))) got.add(k); });
  if (/\b(?:in the comments?|drop a comment|leave a comment)\b/i.test(said)) got.add('comment');
  if (/\blink in (?:my |the )?bio\b|\bthe link below\b/i.test(said)) got.add('go');
  return [...got];
}
const ASKED = { comment: 'comment', dm: 'send a DM', follow: 'follow', subscribe: 'subscribe', share: 'share', save: 'save it', go: 'go somewhere (a link, a sign-up)' };

// ---------- the warnings ----------
const RULES = [
  ['hook word', `The first ${HOOK_S} s of the first line say something that stops a thumb: a number, a question, a name, a strong opener (how, why, stop, free, new, if you) or a word for what the viewer wants. Studio picks the line and where the reel starts, never the words.`],
  ['desires', 'Each plan names the core desires its first line speaks to (to live long, food, safety, love, comfort, to win, family, approval; to know, curiosity, clean, time, ease, quality, looks, money, a bargain), so you can say which one the hook pulls on.'],
  ['one ask', 'The close asks for one thing, an action they can take now, and says what they get for it; comment or DM comes with one word to send, which the end card shows big. An ad ends on an ask.'],
  ['unbacked claim', 'Nothing on screen claims scarcity, a deadline, a guarantee, a result, praise or a number the person did not say. Studio never adds one, and never changes what they meant.'],
  ['no concrete or gap', 'The first line is a thing you can picture, a number or a name, or a question or gap that makes them want the answer, not abstract jargon alone (Made to Stick). Studio never rewrites their words.'],
];
const FIX = {
  hook: 'Open on the strongest thing they said: make a line that starts with a number, a question, a name or what the viewer gets the hook, or start the reel on that word; otherwise offer a retake of the first line. Never rewrite their words.',
  none: 'Ask the person for the one thing viewers should do, and offer a retake that ends on it (Comment and one word is the ask the end card shows best). Never put an ask in their mouth.',
  two: 'Keep the one ask the video is for: leave the others out of the cut and off the end card, or offer a retake of the last line.',
  vague: 'Ask for one thing they can do now (comment a word, tap the link, follow) with a retake of the last line; the end card shows the ask they said.',
  what: 'Offer a retake of the last line with one word to send ("Comment GUIDE"), the word they choose: the end card shows it big.',
  gain: 'Say what they get in the same breath ("and I\'ll send you the checklist"): ask the person what they give for it and offer a retake. Never promise what they did not offer.',
  claim: 'Take it off, or use the person\'s own words for it. Studio never adds scarcity, a deadline, a guarantee, a result, praise or a number they did not give; if it is true, ask them to say it or to confirm it first.',
  stick: ST.FIX,
};
function pitch(lines, o = {}) {
  const L = lines || [], out = [], warn = (n, rule, why, fix) => out.push({ n, rule, why, fix }), hook = hookOf(L, o);
  if (hook && !hook.strong.length) warn(hook.n, 'hook word', `the first ${HOOK_S} s of the hook, ${q(hook.said)}, hold no number, question, name, strong opener or word for what the viewer wants${hook.later ? `; the first one, "${hook.later.word}", comes at about ${hook.later.at} s` : ''}`, FIX.hook);
  if (L[0]) { const S = ST.stick(L[0].said); if (S.warning) warn(L[0].n, S.warning.rule, S.warning.why, S.warning.fix); }
  // the close: the last of the last two lines that asks
  const close = L.slice(-2).reverse().find(x => x.class === 'cta' || asksIn(x.said).length || VAGUE.test(x.said)) || null;
  let ask = null;
  if (close) {
    const acts = asksIn(close.said), i = L.indexOf(close), both = `${i > 0 ? L[i - 1].said : ''} ${close.said}`, words = toks(close.said), k = ctaWord(words);
    ask = { n: close.n, actions: acts, keyword: k >= 0 ? bare(words[k]) : null };
    if (acts.length > 1) warn(close.n, 'two asks', `the close asks for ${acts.length} things (${acts.map(a => ASKED[a]).join(', ')}), and each one more makes every one less likely`, FIX.two);
    if (!acts.length && VAGUE.test(close.said)) warn(close.n, 'vague ask', `the close asks with no action to take: ${q(VAGUE.exec(close.said)[0])}`, FIX.vague);
    if ((acts.includes('comment') || acts.includes('dm')) && k < 0) warn(close.n, 'comment what', 'it asks them to comment or send a DM but gives no word to send, so the end card has no word to show big', FIX.what);
    if ((acts.length || VAGUE.test(close.said)) && !BENEFIT.test(both) && !desiresOf(both).length) warn(close.n, 'no benefit', 'the close never says what they get for doing it', FIX.gain);
  } else if (o.ad && L.length) warn(L[L.length - 1].n, 'no ask', 'the video is an ad, and its last lines ask for nothing', FIX.none);
  return { hook: hook && { n: hook.n, said: hook.said, strong: hook.strong }, desires: hook ? desiresOf(L[0].said) : [], ask, warnings: out };
}

// ---------- claims on screen ----------
// the words a fire puts on screen that are not the words it lands on (say): a title's own text, a graphic's fields
const TEXT = new Set(['text', 'sub', 'title', 'items', 'labels', 'left', 'right', 'tag', 'details', 'keyword', 'quote', 'name', 'label', 'button']);
const textsOf = f => Object.entries((f && f.fields) || {}).filter(([k]) => TEXT.has(k)).flatMap(([, v]) => [].concat(v)).filter(v => typeof v === 'string' && v.trim());
const CLAIMS = [
  ['scarcity', /\b(?:only \d+|limited|last (?:chance|spots?|few|one)|(?:spots?|seats?|places?|copies) left|left in stock|while (?:supplies|stocks?) last|sold out|almost gone|few left|exclusive|first \d+)\b/gi],
  ['a deadline', /\b(?:today only|ends (?:today|tonight|soon|in|at|on)|deadline|expires?|expiring|hurry|act now|right now|don'?t miss|last day|closing soon|before it'?s gone|\d+ ?(?:hours?|hrs?|days?) (?:left|only)|this week only|now or never|countdown)\b/gi],
  ['a guarantee', /\b(?:guarantee[ds]?|money[- ]back|risk[- ]free|refunds?|no risk|or your money)\b/gi],
  ['a result', /(?:\b\d+(?:\.\d+)?x\b|\bdoubled?\b|\btripled?\b|\bproven\b|\bovernight\b|\bin (?:just )?\d+ (?:days?|weeks?|minutes?|hours?)\b)/gi],
  ['praise', /(?:\b\d(?:\.\d)? ?stars?\b|\bfive stars\b|#1\b|\bnumber one\b|\bbest[- ]?sell(?:ing|er)\b|\bas seen on\b|\btrusted by\b|\baward[- ]winning\b|\btop rated\b)/gi],
];
const UNIT = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALE = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, k: 1e3, m: 1e6 };
// every amount in a text, written in figures or in words: "$10,000", "5k", "four hundred" (a shortcut: "one and a half" reads as 1)
function numbers(text) {
  const out = new Set(), t = String(text || '').toLowerCase().replace(/(\d),(?=\d{3})/g, '$1'); let cur = 0, any = false;
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(hundred|thousand|million|billion|k\b|m\b)?/g)) out.add(+m[1] * (SCALE[m[2]] || 1));
  for (const w of t.split(/[^a-z]+/)) { if (w in UNIT) { cur += UNIT[w]; any = true; } else if (any && w.length > 1 && w in SCALE) cur *= SCALE[w]; else { if (any) out.add(cur); cur = 0; any = false; } }
  if (any) out.add(cur);
  return out;
}
const nameOf = id => (/^title/.test(id) ? 'the title' : `the ${String(id).split(':').pop().replace(/-/g, ' ')}`);
function claims(beats) {
  const B = beats || [], said = B.map(b => b.said || '').join(' '), heard = new Set(toks(said).map(W.norm)), amounts = numbers(said), out = [];
  // a phrase is held when what it says in words was said (half its words at least) and every amount in it was said
  const held = p => { const c = toks(p).map(W.norm).filter(w => w && !W.SMALL.has(w) && !/\d/.test(w)); return [...numbers(p)].every(v => amounts.has(v)) && c.filter(w => heard.has(w)).length >= c.length / 2; };
  for (const b of B) {
    const mine = [];
    for (const f of b.fires || []) for (const text of textsOf(f)) {
      const kinds = CLAIMS.filter(([, re]) => [...text.matchAll(re)].some(m => !held(m[0]))).map(([k]) => k);
      if ([...numbers(text)].some(v => !amounts.has(v)) && !kinds.length) kinds.push('a number');
      if (kinds.length) mine.push({ n: b.n, rule: 'unbacked claim', why: `${nameOf(f.id)} on line ${b.n} says ${q(text)}: ${kinds.join(', ')} that nothing the person said holds`, fix: FIX.claim });
    }
    if (b.sense) b.sense.rules = [...(b.sense.rules || []).filter(r => r.rule !== 'unbacked claim'), ...mine.map(w => ({ rule: w.rule, result: 'warning', why: w.why, fix: w.fix }))];
    out.push(...mine);
  }
  return out;
}

module.exports = { pitch, claims, desiresOf, numbers, RULES, DESIRES: DESIRES.map(({ re, ...d }) => d), HOOK_S, stick: ST.stick };
