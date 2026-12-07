// Finds relevant creator recipes and checks the saved storyboard against frame studies.
// In: a brief and optional reference ids, or the name of a Studio job
// Out: MCP tools for reference cards and measured storyboard warnings
import { join } from 'path';
import * as C from './core.mjs';
import { check } from './eye-check.mjs';
import * as LIB from '../library/index.mjs';
import { card, timeline } from '../library/card.mjs';

const list = { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] };
export const tools = () => [
  { name: 'find_reference_recipes', description: 'Before you storyboard: the 2 or 3 recipes of real, well-performing short-form reels that are closest to the video being made. A recipe is study notes (not footage): pace, how much text and where it sits, the fonts and colors, what each kind of word gets, captions, transitions and what each creator does. Describe the video with topics (what it is about), energy (calm, medium, fast), density (sparse, medium, dense text), style (a creator or look name, if they named one) and asks (anything they asked for, as short phrases: "gold caps", "script word", "logo cards", "no text"). Each result has a score, the reasons for it, and a card; read the skill it names for the how, when, where and avoid. Use the cards to shape your own storyboard in your own words and the person\'s colors: never copy a creator\'s words, logo or footage. Pass id (from an earlier result or list: true) to get one recipe\'s full timeline; list: true lists every recipe and creator style.',
    inputSchema: { type: 'object', properties: { refs: { type: 'array', items: { type: 'string' }, description: 'Prioritize these library ids, Instagram reel URLs or shortcodes.' }, topics: { ...list, description: 'what the video is about, e.g. "gear review" or ["AI tools", "list"]' }, text: { type: 'string', description: 'the person\'s one-line request, in their words' }, energy: { type: 'string', enum: ['calm', 'medium', 'fast'] }, density: { type: 'string', enum: ['sparse', 'medium', 'dense'], description: 'how much on-screen text: sparse (a few words), medium, dense (a new word or phrase every second or two)' }, style: { type: 'string', description: 'a creator or look the person named (kalylsfilms, nick_saraev, justyn.ai, barsolmedia, sebintel, kinetic room light)' }, asks: { ...list, description: 'anything they asked for, as short phrases' }, n: { type: 'integer', minimum: 1, maximum: 5, description: 'how many recipes (default 3)' }, id: { type: 'string', description: 'one recipe by id, for its full timeline' }, list: { type: 'boolean', description: 'list every recipe and creator style instead' } }, additionalProperties: false },
    direct: a => {
      if (a.list) return { styles: LIB.styles(), recipes: LIB.list(), problems: LIB.problems() };
      if (a.id) { const r = LIB.get(a.id); if (!r) throw new Error(`no recipe ${a.id}; call find_reference_recipes with list: true for the ids`); return { ...card(r), ...timeline(r) }; }
      if (!['topics', 'text', 'energy', 'density', 'style', 'asks', 'refs'].some(k => a[k])) throw new Error('describe the video: topics or text, and any of energy, density, style, asks');
      const found = LIB.closest(a, { n: a.n || 3, refs: a.refs });
      return { note: 'Study notes from public reels, no footage. Shape your own storyboard from them; the person\'s words, colors and footage stay theirs.', results: found.map(x => card(x.recipe, { score: x.score, why: x.why })) };
    } },
  { name: 'studio_eye_check', description: 'After every storyboard and before you show it: compare the drafted board with the 2 or 3 measured creator reels the plan pulled (type size against the frame, where titles sit against the head, title colors, first text time, cuts inside words, how many effects). Returns timed warnings in plain words; fix them unless the person asked for that difference.',
    inputSchema: { type: 'object', properties: { job: { type: 'string' } }, additionalProperties: false },
    direct: a => {
      const job = a.job ?? C.load().job;
      if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(job || '')) throw new Error('Name a Studio job first.');
      return check(join(C.ROOT,'jobs',job));
    } },
];
