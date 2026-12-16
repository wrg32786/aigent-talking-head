// The effect skills: one small markdown file for each of the 51 effects (effects/catalog.json) and the 21 spoken effects
// (kit/spoken-fx.json), and the skill index the chat agent reads to know what fires when. Made from the catalogs and their
// "use" blocks, so edit those and run this again.
//   npm run effects:skills             writes skills/aigent-studio/effects/*.md, beats/*.md (kit/beat-hints.json: what fires by itself
//                                      on each kind of line), SKILL-INDEX.md, the table of beats in the short main file, SKILL.md, and the
//                                      font pairs of topics/font-pairing.md (kit/fonts/faces.json)
//   npm run effects:skills -- --check  says what is out of date (npm run check does the same)
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { library, nameOf } from './font-pairs.mjs';
const USE = createRequire(import.meta.url)('./effect-use.cjs'), SS = createRequire(import.meta.url)('./script-sense/index.cjs');
const KIT = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(KIT), OUT = join(ROOT, 'skills', 'aigent-studio'), json = f => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));
const title = n => n.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
export const BEATS = json('kit/beat-hints.json').beats;
const beatMd = (id, b, all) => `# ${b.label}

Made by \`npm run effects:skills\` from kit/beat-hints.json. It fires by itself: nobody has to ask for it.

**It is:** ${b.spot}
**What happens:** ${b.does}
**When:** ${b.when}
**Where:** ${b.where}
**Avoid:** ${b.avoid}

## Call these without being asked

${b.tools.map(x => `- \`${x.tool}\`: ${x.for}`).join('\n')}

## Try these first

${b.first.map(id => { const u = USE.useOf(id); return `- \`${id}\`: ${u.when}\n  - Where: ${u.where}\n  - Avoid: ${u.avoid}`; }).join('\n')}

## Also fits

${[...new Set(b.moments.flatMap(m => [...all.filter(x => x.use.moments.includes(m)).map(x => (x.kind === 'spoken' ? 'spoken:' : 'effect:') + x.name), ...(USE.restByMoment()[m] || [])]))].filter(x => !b.first.includes(x)).join(', ')}
`;
const TABLE = /<!-- beats -->[\s\S]*?<!-- \/beats -->/, table = () => `<!-- beats -->
| The line is | It fires by itself | Read when you plan it |
| --- | --- | --- |
${Object.entries(BEATS).map(([id, b]) => `| **${b.label}**: ${b.spot} | ${b.does} | [beats/${id}.md](beats/${id}.md) |`).join('\n')}
<!-- /beats -->`, own = (f, part, now) => readFileSync(join(OUT, f), 'utf8').replace(/\r\n/g, '\n').replace(part, now), mainFile = () => own('SKILL.md', TABLE, table);
// the named font pairs, each with why it works
const fontFile = () => { const { pairs, faces } = library(), name = id => nameOf(faces[id]); return own('topics/font-pairing.md', /<!-- pairs -->[\s\S]*?<!-- \/pairs -->/, () => `<!-- pairs -->
${Object.entries(pairs).map(([id, p]) => `### ${p.name}: \`${id}\`

${name(p.hero)} with ${name(p.accent)} over it${p.sub === p.small || name(p.sub) === name(p.hero) ? `, and ${name(p.small)} for the rest` : `, ${name(p.sub)} under it and ${name(p.small)} for the rest`}. ${p.moods.map((m, i) => (i ? m : m[0].toUpperCase() + m.slice(1))).join(', ')}.

- **Why:** ${p.why}
- **When:** ${p.when}
- **Where:** ${p.where}
- **Avoid:** ${p.avoid}`).join('\n\n')}
<!-- /pairs -->`); };

// what the memory's index lists as built in
export function builtIn() {
  return [...json('effects/catalog.json').effects.map(e => ({ kind: 'effect', name: e.name, what: e.does, use: e.use, moments: (e.use || e).moments || [],
    call: `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "${e.name}"${e.required.length || (e.fromProfile || []).length ? `, fields: { ${[...e.required, ...(e.fromProfile || [])].map(k => `${k}: "..."`).join(', ')} }` : ''} }] } }`,
    needs: [...e.required, ...(e.fromProfile || [])].map(k => `${k}: ${e.options[k] || 'your words'}`), facts: `${e.duration[0]} to ${e.duration[1]} s, ${e.energy} energy. Captions: ${e.captionNote}` })),
  ...json('kit/spoken-fx.json').effects.map(e => ({ kind: 'spoken', name: e.id, what: e.does, use: e.use, moments: (e.use || {}).moments || [],
    call: `set_spoken_effects { effects: [{ id: "${e.id}", start, end }] }, with times from get_spoken_words`, needs: [], facts: `${e.seconds[0]} to ${e.seconds[1]} s.${e.fullscreen ? ' It covers the whole frame.' : ''}` }))];
}
// what people say, in their words, and what it means for the agent
const INTENTS = [
  ['"make it look like these", a link, a saved reel', 'studio_add_reference_url, then EFFECT-INVENTORY.md, then studio_plan_video'],
  ['"make it good", "you decide", a take with no wishes', 'studio_memory_index, then studio_plan_video: you choose, they push back'],
  ['"like last time", "my usual style"', 'studio_memory_get { kind: "styles" }, then studio_use_style'],
  ['"I like this, keep it", "use this look again"', 'studio_save_style: show them the summary first, save after their yes'],
  ['"make a style from this reel", a link they want as a style', 'studio_create_style, then its effects and fonts, then save it'],
  ['"make it like <a style>"', 'studio_use_style, then studio_plan_video'],
  ['"undo that", "go back to how it was", "which one was better?"', 'studio_versions: undo, redo, compare, or go back to one'],
  ['a message that starts with [Point', 'the thing they clicked is in it: edit that and nothing else'],
  ['"quick", "rough", "best quality", "take your time"', 'studio_set_selections effort: quick, normal or best'],
  ['"looks good" about the storyboard, all of it or some cards', 'approve_storyboard { message, cards }'],
  ['"keep it", "go with small letters for now" about a flag on a card', 'waive_flag { card, drift, why, message }: that one drift from the plan is kept and blocks nothing'],
  ['"too much", "too fast", "not that", any pushback', 'studio_job_notes (pushback), studio_memory_lesson, studio_plan_video again'],
  ['"too many cuts", "it feels jumpy", "it drags", a zoom that looks off', 'video-ai-skills/in-the-blink-of-an-eye/SKILL.md: a cut where a thought ends, a clear change of framing or none, calm lines hold and heated ones move; then studio_plan_video again'],
  ['"it starts slow", "I can\'t follow what they say", "too much text", "the music is too loud", "too many transitions", the colour jumps', 'video-ai-skills/edit-better/SKILL.md: open on the first word that says something, words on screen are the words said, straight cuts, the music under the voice, one finish through a line; then studio_plan_video again'],
  ['"the title goes too fast", "I can\'t read it in time", "the words float next to my head", "it covers my face", "nothing happens here", "we used that clip already", "the B-roll looks blurry", "the paper tear looks glitchy"', 'video-ai-skills/reel-craft/SKILL.md: a line holds 0.5 s and 0.3 s a word nobody says, landed titles stay still, 30 to 55 percent of a big word behind the head with the face clear, a change at least every 3 s, each B-roll scene once and nothing blown up past 2 times; then studio_plan_video again'],
  ['"why did you cut there?", "the jump cuts look accidental", "the audio should lead", "use a dissolve", "fade to black", "it feels disconnected"', 'video-ai-skills/grammar-of-the-edit/SKILL.md: a reason for every cut, a clear change of size or a jump used as a style, J and L cuts, a dissolve or fade only when the join means it, continuity and match on action; then studio_plan_video again'],
  ['"the title doesn\'t stand out", "I can\'t read the words", "the fonts look off", "too much text on one line", words that look cramped or scattered', 'video-ai-skills/designing-with-type/SKILL.md: a face for each job, one word that clearly leads, big letters tight and small capitals open, short lines broken where the phrase breaks, words on a calm part of the picture; then studio_plan_video again'],
  ['"the font doesn\'t fit the mood", "the words look cheap", "keep it like my other videos"', 'video-ai-skills/typography-principle/SKILL.md: a face that carries the feeling of the line, two or three levels and one lead on a frame, colour on the key word only, the same faces and colours through a series; then studio_plan_video again'],
  ['"it looks busy", "where do I look?", "the colours clash", "the gold looks off", too much on screen at once', 'video-ai-skills/visual-design/SKILL.md: one lead each moment, room round what matters, a path from the face to the words, one key colour and one accent, no colours that almost match or buzz side by side; then studio_plan_video again'],
  ['"it all feels the same", "the payoff doesn\'t land", "too intense the whole way", "where should the energy go?", "it feels flat then never builds"', 'video-ai-skills/the-visual-story/SKILL.md: draw the story\'s intensity first, keep a calm baseline, spend contrast at the turns and most at the climax, then return to affinity; then studio_plan_video again'],
  ['"make it look Swiss", "more retro", "like a poster", "like a magazine cover", a look by its era or style', 'video-ai-skills/graphic-design-bible/looks.md: ten named looks (Swiss grid, Bauhaus primaries, Constructivist, protest placard, statement bar, film poster, editorial cover, mid-century pop, vernacular sign, retro digital), each with its fonts, colours, layout and what Studio sets; then studio_plan_video again'],
  ['"is my hook strong?", "people scroll past the start", "what do I say at the end?", "add some urgency"', 'video-ai-skills/cashvertising/SKILL.md: a hook word in the first 1.5 s, the core desire it speaks to, one ask with what they get, and never scarcity, a deadline or a result they did not give; then studio_plan_video again'],
  ['"it doesn\'t stick", "too abstract", "they\'re bored by the start", "they nod and do nothing", "open a loop", "find the core"', 'video-ai-skills/made-to-stick/SKILL.md: find the one-line core, open a gap or a concrete image, human-scale proof, a story that simulates or inspires; then studio_plan_video again'],
  ['"the titles feel linear", "ease the move", "mask reveal", "the card is flat", "push through Z", "sync to the beat", "sound off", "motion test first"', 'video-ai-skills/motion-design-toolkit/SKILL.md: ease every move, reveal type with a mask or a trim, give cards depth and a slow drift, sync hits to the voice or the beat, and test the pattern of motion first; then studio_plan_video again'],
  ['"can it do that thing from the other video?"', 'studio_memory_get { kind: "effects" }, then studio_use_library_item'],
  ['"what did you do and why?"', 'studio_run_report'],
  ['"which font?", "that font is ugly", "other fonts", "other colors"', 'topics/font-pairing.md: choose a pair and say why it works, then studio_color_pick shows it with others to swap it for'],
  ['"more text", "busy like those edits", a reference full of words', 'set_word_edits: density dense, whole sentences in titleBuild:pile'],
  ['a draft is ready', 'get_storyboard: Studio checked it against the plan and put right what it could; studio_review_draft until it answers done (every still looked at, what must be fixed is fixed, the rest fixed or kept with a reason), and studio_judge; then show them the draft with what is still off, and what you kept and why'],
  ['a reel just finished rendering', 'studio_render_frames first, every sheet and close-up read and said; studio_judge; studio_review_render, read the sheets, studio_judge_render, then tell them what still falls short'],
  ['your Studio tools stop answering while Studio still runs (the MCP pipe dropped)', 'connect to its /mcp over HTTP, the same tools (docs/mcp.md, "Over HTTP"), and go on where you were'],
];
const md = x => `---
name: ${x.name}
kind: ${x.kind === 'spoken' ? 'spoken effect' : 'effect'}
moments: ${x.use.moments.join(', ')}
---
# ${title(x.name)}

${x.what}

**Use it when:** ${x.use.when}
**Where:** ${x.use.where}
**Goes with:** ${x.use.pairs}
**Avoid:** ${x.use.avoid}
**Example:** ${x.use.example}

When a line calls for this, call \`${x.call}\`.${x.needs.length ? `\nIt needs ${x.needs.join('; ')}. Use words the person says.` : ''}
${x.facts}
`;
// what each kind of line gets, and the rules across the whole edit (kit/script-sense): the table you classify a script by, the same one the planner falls back on
const senseFile = () => `# Script sense: what each line is doing, and what it gets

Read this when you plan a video (studio_plan_video), or they ask why a line got what it got.

Made by \`npm run effects:skills\` from kit/script-sense. Knowing when to do what, and which words to accent, comes from the script itself: read each line for what it is doing, pick its hero words, give it the treatment of its kind, then keep the rules across the whole edit. \`studio_plan_video\` does this by itself (each beat has \`sense\`: its kind, hero words, treatment and why); you read the script better, so send your own reading: \`studio_plan_video { beats: [{ n, class, hero }] }\` with a class from the table and the hero words as said. Tell the person the why in plain words, never the class id.

## Hero words

One line, one hero (two for a pair, one per item for a list): the word that still carries the claim if everything else is deleted. Numbers, prices and counts; a negation that turns the line (ISN'T); a verb that tells them to do it (TRY, ASK IT); the product or brand a line names (AIGENT-OS); each item of a list (its thing when every item does something to one: CONTENT / COURSES / REELS); the last word of a punchline (ONCE); else what the line is about (AVERAGE). Pronouns, articles, connectives, prepositions and fillers lead in, small; what trails the hero is its tail. One coloured group a shot: numbers, prices and "do this" words one color, the charged word the other, never the same twice in a row.

## The kinds of line

${SS.TABLE.map(c => `### ${c.label}: \`${c.id}\`

${c.does[0].toUpperCase()}${c.does.slice(1)}.

- **When:** ${c.when}
- **Where:** ${c.where}
- **Avoid:** ${c.avoid}
- **Why:** ${c.why}
- **Fires:** ${c.fires.filter(f => !/^line:/.test(f)).map(f => `\`${f}\``).join(', ')}${c.fires.some(f => /^line:/.test(f)) ? `; Studio's own (never put them in a plan): ${c.fires.filter(f => /^line:/.test(f)).map(f => f.slice(5).replace(/-/g, ' ')).join(', ')}` : ''}${c.fx ? `; scarce: ${c.fx.join(', ')}` : ''}${c.later ? `. Still to come: ${c.later}` : ''}`).join('\n\n')}

## Across the whole edit

Use the following as editorial advice when choosing between treatments. The reference and each line’s visual purpose determine the executable plan.

${SS.RULES.map(([r, t]) => `- **${r}:** ${t}`).join('\n')}

## The hook, the ask and the claims on screen

\`studio_plan_video\` also reads how the script opens and how it asks, after Drew Eric Whitman's Cashvertising ([the skill](../../../video-ai-skills/cashvertising/SKILL.md)) and Chip Heath and Dan Heath's Made to Stick ([the skill](../../../video-ai-skills/made-to-stick/SKILL.md)). What it finds is a warning on its line, in \`sense.rules\` with \`result: "warning"\` and a \`fix\`, and all of them are in \`warnings\`: never a block, and Studio never changes the person's words. The first beat's \`sense.desires\` names the core desires the hook speaks to: say which one when you show the plan.

${SS.PITCH.map(([r, t]) => `- **${r}:** ${t}`).join('\n')}

At storyboard approval and final render, the book gates evaluate the current plan and draft. A failing hook, CTA or concreteness measurement stops both steps. Use the rule, location and revision in the gate result to correct the plan. Only the person's recorded waiver can accept that finding.

## A title keeps what its line does

Studio checks every title on a planned line, in \`studio_plan_video\` and in \`set_word_edits\`, changes what would lose what the line does, and says so (\`changed\`). A title the person asked for themselves stays as they asked: give it \`asked\` with the id of their message.

- **The hero stays the big word.** When the hero is sure (a name, a number, the ask, a \"not\", or your own reading), a title in the hero's part of the line (no comma or full stop between them) has it as its big word, and one that left the hero out takes it in, up to ${SS.GUARD.MOST} words. When a brush word makes the hero hard to read, the brush goes on a word beside it or is left out: never move the gold off the hero. To change the hero, send your reading: \`studio_plan_video { beats: [{ n, hero }] }\`.
- **A list is a list.** Use \`titleBuild:built-list\` for a list. Each item joins a separate row on its spoken word, in the same title ink. They stay together until the title ends. With multiword items, separate the rows with \`|\`. Set a per-word color only when the user requests it.
- **Words round the head need company.** Words that each take a spot of their own round the head (a cluster) need ${SS.GUARD.COMPANY} words besides the big ones that say something. With fewer the title is the big words alone, and the rest stays in the captions.
- **Avoid:** moving the gold off the hero to fix a hard-to-read brush, one big item of a list, lone small words round the head on a calm take.
`;
export function files() {
  const all = builtIn(), by = m => all.filter(x => x.use.moments.includes(m)).map(x => x.name), rest = USE.restByMoment();
  return { ...Object.fromEntries(all.map(x => [`effects/${x.name}.md`, md(x)])), ...Object.fromEntries(Object.entries(BEATS).map(([id, b]) => [`beats/${id}.md`, beatMd(id, b, all)])), 'SKILL.md': mainFile(), 'topics/font-pairing.md': fontFile(), 'topics/script-sense.md': senseFile(), 'SKILL-INDEX.md': `# Skill index

Made by \`npm run effects:skills\`. People never name effects, tools or skills. You know what fits from what they say and from what happens in the script, and you use it without being asked.

## What the person says, and what you do

${INTENTS.map(([a, b]) => `- ${a}: ${b}`).join('\n')}

## What fits each moment

Ids for \`studio_plan_video\` and \`set_word_edits\`; the \`spoken:\` ones go on after the draft, with \`set_spoken_effects\`. \`studio_effect_catalog { moment }\` gives each one's when, where, pairs, avoid and an example: read it before you choose.

${Object.entries(USE.MOMENTS).filter(([m]) => m !== 'whole').map(([m, what]) => `- **${m}** (${what}): ${[...by(m).map(n => (all.find(x => x.name === n).kind === 'spoken' ? 'spoken:' : 'effect:') + n), ...(rest[m] || [])].join(', ')}`).join('\n')}

## Reviewing the storyboard

For a public offer page, search \`page:still\`, \`page:scroll\` or \`page:zoom\`. Target the terms, included list or join button by text, selector or document box. Inspect the landing at phone size. [Offer capture](topics/broll.md#capture-an-offer)

For a moving cue, open the \`preview:motion\` brush and play the card’s labelled loop. For mixed type, search \`script-accent\`. For behind titles, read the event’s per-word matte report.

For a small picture of an idea (money, growth, a lock), search \`icon:\` in the effect index. \`find_icon\` searches the Lucide library by tag and draws a sheet to compare; \`make_icon\` draws one icon at any size, color and stroke width in a plain, raised, extruded, glass or badge finish. Lucide has no brand logos. Credit an icon with source \`lucide:<name>\`. [Icons](topics/icons.md)

For a motion scene, B-roll card or overlay you design yourself in HTML, CSS and GSAP, search \`hyperframes-engine:\` in the effect index. \`hyperframes_guide\` gives the contract and a skeleton, \`hyperframes_compose\` stores it, \`hyperframes_check\` lints it and writes stills to look at, and \`hyperframes_render\` renders it with the HyperFrames engine (on Modal when the cloud is set up). Credit the clip with source \`hyperframes:<name>\`. [HyperFrames](topics/hyperframes.md)

For a named product, search \`brand-mark:\` in the effect index. Compare the owner’s silhouette at the intended screen size. \`fetch_logo\` accepts \`style\` of \`extruded\`, \`glass\`, \`badge\` or \`raised\`. Each returns a PNG, its source and a placement you can choose. A wide wordmark may need more width.

## One line per effect skill

The whole skill is \`effects/<name>.md\` in this folder.

${all.map(x => `- [${x.name}](effects/${x.name}.md): ${x.use.when} Call: ${x.kind === 'spoken' ? 'set_spoken_effects' : 'set_word_edits effects'}.`).join('\n')}
` };
}
export function checkSkills() {
  const errs = [], all = builtIn(), miss = all.filter(x => USE.useErrs(x.use).length); if (miss.length) return miss.map(x => `${x.kind} ${x.name}: ${USE.useErrs(x.use).join('; ')}`);
  if (new Set(all.map(x => x.name)).size !== all.length) errs.push('two effects share a name');
  const F = files(); for (const [f, t] of Object.entries(F)) if (!existsSync(join(OUT, f)) || readFileSync(join(OUT, f), 'utf8').replace(/\r\n/g, '\n') !== t) errs.push(`skills/aigent-studio/${f} is out of date; run npm run effects:skills`);
  for (const [d, what] of [['effects', 'an effect'], ['beats', 'a kind of line']]) for (const f of existsSync(join(OUT, d)) ? readdirSync(join(OUT, d)) : []) if (!F[`${d}/${f}`]) errs.push(`skills/aigent-studio/${d}/${f} is for ${what} that is gone; run npm run effects:skills`);
  return errs.length > 6 ? [...errs.slice(0, 6), `and ${errs.length - 6} more`] : errs;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--check')) { const e = checkSkills(); e.forEach(x => console.log('  error: ' + x)); console.log(e.length ? 'out of date' : 'SKILLS OK'); process.exit(e.length ? 1 : 0); }
  for (const d of ['effects', 'beats']) { rmSync(join(OUT, d), { recursive: true, force: true }); mkdirSync(join(OUT, d), { recursive: true }); }
  const F = files(); for (const [f, t] of Object.entries(F)) writeFileSync(join(OUT, f), t);
  console.log(`wrote ${Object.keys(F).length} files in skills/aigent-studio`);
}
