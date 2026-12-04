// The effect skills: one small markdown file for each of the 51 effects (effects/catalog.json) and the 20 spoken effects
// (kit/spoken-fx.json), and the skill index the chat agent reads to know what fires when. Made from the catalogs and their
// "use" blocks, so edit those and run this again.
//   npm run effects:skills             writes skills/aigent-studio/effects/*.md and skills/aigent-studio/SKILL-INDEX.md
//   npm run effects:skills -- --check  says what is out of date (npm run check does the same)
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const USE = createRequire(import.meta.url)('./effect-use.cjs');
const KIT = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(KIT), OUT = join(ROOT, 'skills', 'aigent-studio'), json = f => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));
const title = n => n.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());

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
  ['"looks good" about the storyboard, all of it or some cards', 'approve_storyboard { message, cards }'],
  ['"too much", "too fast", "not that", any pushback', 'studio_job_notes (pushback), studio_memory_lesson, studio_plan_video again'],
  ['"can it do that thing from the other video?"', 'studio_memory_get { kind: "effects" }, then studio_use_library_item'],
  ['"what did you do and why?"', 'studio_run_report'],
  ['"more text", "busy like those edits", a reference full of words', 'set_word_edits: density dense, whole sentences in titleBuild:pile'],
  ['a draft that follows a reference is ready', 'studio_review_draft, read the sheets, fix, draft again, then show the storyboard'],
  ['a reel just finished rendering', 'studio_review_render, read the sheets, studio_judge_render, then tell them'],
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
export function files() {
  const all = builtIn(), by = m => all.filter(x => x.use.moments.includes(m)).map(x => x.name), rest = USE.restByMoment();
  return { ...Object.fromEntries(all.map(x => [`effects/${x.name}.md`, md(x)])), 'SKILL-INDEX.md': `# Skill index

Made by \`npm run effects:skills\`. People never name effects, tools or skills. You know what fits from what they say and from what happens in the script, and you use it without being asked.

## What the person says, and what you do

${INTENTS.map(([a, b]) => `- ${a}: ${b}`).join('\n')}

## What fits each moment

Ids for \`studio_plan_video\` and \`set_word_edits\`; the \`spoken:\` ones go on after the draft, with \`set_spoken_effects\`. \`studio_effect_catalog { moment }\` gives each one's when, where, pairs, avoid and an example: read it before you choose.

${Object.entries(USE.MOMENTS).filter(([m]) => m !== 'whole').map(([m, what]) => `- **${m}** (${what}): ${[...by(m).map(n => (all.find(x => x.name === n).kind === 'spoken' ? 'spoken:' : 'effect:') + n), ...(rest[m] || [])].join(', ')}`).join('\n')}

## One line per effect skill

The whole skill is \`effects/<name>.md\` in this folder.

${all.map(x => `- [${x.name}](effects/${x.name}.md): ${x.use.when} Call: ${x.kind === 'spoken' ? 'set_spoken_effects' : 'set_word_edits effects'}.`).join('\n')}
` };
}
export function checkSkills() {
  const errs = [], all = builtIn(), miss = all.filter(x => USE.useErrs(x.use).length); if (miss.length) return miss.map(x => `${x.kind} ${x.name}: ${USE.useErrs(x.use).join('; ')}`);
  if (new Set(all.map(x => x.name)).size !== all.length) errs.push('two effects share a name');
  const F = files(); for (const [f, t] of Object.entries(F)) if (!existsSync(join(OUT, f)) || readFileSync(join(OUT, f), 'utf8').replace(/\r\n/g, '\n') !== t) errs.push(`skills/aigent-studio/${f} is out of date; run npm run effects:skills`);
  for (const f of existsSync(join(OUT, 'effects')) ? readdirSync(join(OUT, 'effects')) : []) if (!F['effects/' + f]) errs.push(`skills/aigent-studio/effects/${f} is for an effect that is gone; run npm run effects:skills`);
  return errs.length > 6 ? [...errs.slice(0, 6), `and ${errs.length - 6} more`] : errs;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--check')) { const e = checkSkills(); e.forEach(x => console.log('  error: ' + x)); console.log(e.length ? 'out of date' : 'SKILLS OK'); process.exit(e.length ? 1 : 0); }
  rmSync(join(OUT, 'effects'), { recursive: true, force: true }); mkdirSync(join(OUT, 'effects'), { recursive: true });
  const F = files(); for (const [f, t] of Object.entries(F)) writeFileSync(join(OUT, f), t);
  console.log(`wrote ${Object.keys(F).length} files in skills/aigent-studio`);
}
