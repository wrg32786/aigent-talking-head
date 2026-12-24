// Search the shipped editing skills and effects without a curated shortlist.
// In: catalog query, page offset or exact resource id.
// Out: searchable summaries or a page of the source.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './core.mjs';
import { guide } from './ref-effects.mjs';
import { finishes } from '../brand-marks/finish.mjs';
import { styles as iconStyles } from '../lucide/finish.mjs';
import Rules from '../rules.cjs';
import Sounds from '../sfx-plan.cjs';
const catalog = JSON.parse(readFileSync(join(ROOT,'effects/catalog.json'),'utf8')).effects;

const faces = JSON.parse(readFileSync(join(ROOT,'kit/fonts/faces.json'),'utf8')).faces;
const scriptBrushes = Object.entries(faces).filter(([,f]) => f.kind === 'script').map(([name,f]) => ({
  id:'script-accent:'+name, family:f.family, license:f.license, when:'A short cursive accent in a '+f.moods.join(' or ')+' phrase.',
  how:'In a title word edit, set words:[{word:"your word",font:"'+name+'"}]. Compare the accent height and position to the reference run.'
}));

const brandBrushes = Object.entries(finishes).map(([style,when]) => ({id:'brand-mark:'+style,when,
  how:'Call fetch_logo with the product name and style "'+style+'". Inspect the owner source and PNG. To place it on the word, add the returned brand to your selections.'}));
const iconFor = {
  lucide: ['A plain concept the words name, such as money, growth, a lock or a message, that a clean line icon states at a glance. Lucide has no brand logos, so a product or company still takes its owner mark.',
    'Call find_icon with the idea in plain words, add sheet: true and read the picture to compare silhouettes. Then make_icon, or name the icon as lucide:<name> in a B-roll icon or diagram card and in a motion scene. Credit it with source "lucide:<name>". Size, color and stroke width are yours to set.'],
  ...Object.fromEntries(Object.entries(iconStyles).map(([style,when]) => [style,[when,'Call make_icon with the icon name and style "'+style+'". Inspect the PNG on the intended background, then add the returned brand to your selections.']])),
};
const iconBrushes = Object.entries(iconFor).map(([name,[when,how]]) => ({id:'icon:'+name,when,how}));
const hyperframesBrushes = [
  ['scene', 'A full-frame motion scene or B-roll card you design yourself in HTML, CSS and GSAP: kinetic type, a chart, a UI mockup, a diagram, a map, anything a web page can draw.',
    'For a talking-head draft use get_animation_cues and place_animated_broll. Set cleanPicture only if the scene supplies its own captions. For a presenter inside a moving device or a whole ad, use hyperframes_render for each part and hyperframes_cut with audioTracks for one continuous voice.'],
  ['overlay', 'A see-through layer over the talking head: a lower third, a callout, a sticker, captions of your own design.',
    'Leave html and body without a background, render webm or mov, and place it over the picture.'],
  ['layer', 'An animated element inside a motion track scene, drawn by the browser and composited like a Blender or MotionForge layer.',
    'Pass track to hyperframes_render and add the returned layer to the scene in build_scene.'],
].map(([kind,when,place]) => ({id:'hyperframes-engine:'+kind, tool:'hyperframes_render', when,
  how:'Read hyperframes_guide (contract, skeleton, official skills), write it with hyperframes_compose, look at stills with hyperframes_check at: [seconds], then hyperframes_render. '+place+' Credit the placement with source "hyperframes:<composition-name>". Renders run on Modal when Studio\'s cloud is set up.'}));
const pageBrushes = [
  ['still', 'Keep the offer on screen while viewers read the terms or included list.',
    'Frame a selector, a target_box in document CSS pixels, or the span of several text anchors.'],
  ['scroll', 'Lead viewers from the page header down to the offer.',
    'Set duration for the eased travel and hold for extra reading time at the landing.'],
  ['zoom', 'Start with nearby page context and move into one price or benefit.',
    'Use a tight target for a closer zoom. A full-width target leaves room for a vertical pan.'],
].map(([mode,when,instruction]) => ({id:'page:'+mode, tool:'capture_page', when,
  how:'Call capture_page with mode "'+mode+'" on the confirmed public URL. '+instruction+
    ' Try anchors like ["/month","Included"] or a selector. Inspect section.matches and target. Use masks for identities. Check the offer at phone size, including the 270×64 px minimum-size advisory. Place the returned clip with fill_slot.'}));
const motionBrush = {id:'preview:motion',when:'Inspect a seam, entrance or moving effect on a storyboard card.',
  how:'Open motionPreviews on get_storyboard or the labelled loop next to its stills in plan.md.'};
const brushes = [...pageBrushes,...brandBrushes,...iconBrushes,...hyperframesBrushes,motionBrush,...scriptBrushes];

function files(folder) {
  return readdirSync(join(ROOT, folder), {withFileTypes:true}).flatMap(entry => {
    const id = folder + '/' + entry.name;
    if (entry.isDirectory()) return files(id);
    return entry.isFile() && /\.(md|mjs|cjs|js|py|json)$/i.test(id) ? [id] : [];
  });
}
function skillIds() {
  return [...files('skills').filter(id => id.endsWith('.md')), ...files('video-ai-skills').filter(id => id.endsWith('.md')), 'effects/vendor/claude-video-effects/SKILL.md',
    ...['edit','type','craft','cut','script'].flatMap(kind => files('kit/' + kind + '-sense')),
    'kit/studio/ref-clusters.mjs', 'kit/studio/ref-titles.mjs', ...files('kit/motion'), ...files('kit/book-gates').filter(id => /\.(?:json|md)$/.test(id)), ...files('kit/motion-match'), 'kit/presets/cinematic.json', 'kit/fonts/pairings.json','kit/fonts/faces.json'].sort();
}
export function page(rows, {q = '', offset = 0, limit = 40} = {}) {
  const term = q.trim().toLowerCase();
  const matches = term ? rows.filter(row => JSON.stringify(row).toLowerCase().includes(term)) : rows;
  const items = matches.slice(offset, offset + limit);
  return {total: matches.length, items, next: offset + items.length < matches.length ? offset + items.length : null};
}
export function skillIndex(query) {
  return page(skillIds().map(id => {
    const text = readFileSync(join(ROOT,id),'utf8');
    const summary = text.match(/^description:\s*(.+)/m)?.[1] || text.match(/^(?:# |\/\/ )(.+)/m)?.[1] || id;
    return {id,summary:summary.slice(0,220)};
  }), query);
}
export function skillText({id, offset = 0}) {
  if (!skillIds().includes(id)) throw new Error('Choose a skill id from studio_skill_index.');
  const text = readFileSync(join(ROOT,id),'utf8');
  return {id, text:text.slice(offset,offset+12000), next:offset+12000 < text.length ? offset+12000 : null};
}
export function effectsIndex(query) {
  const entries = guide({guidance:true});
  const effects = entries.map(({id,what,use}) => ({id,when:use?.when || what,how:use?.where || 'Place '+id+' on the chosen beat.'}));
  const sounds = Sounds.loadManifest().sounds.map(s => ({id:'sfx:'+s.id,when:s.category,how:'Use studio_plan_video to align the peak to a word, a transition (fields.sfx), or a timed SFX placement.'}));
  const behind = effects.find(e => e.id === 'titleLayer:behind');
  if (behind) behind.how += ' Inspect the storyboard event for per-word hidden ink and estimated body parts.';
  const ids = new Set(effects.map(e => e.id));
  const transitions = Rules.transitionNames().filter(name => !ids.has('transition:'+name)).map(name => transitionDetail(name,entries));
  return page([...effects,...brushes,...transitions,...sounds.filter(s => !ids.has(s.id))],query);
}
function transitionDetail(name, entries) {
  const alias = Object.keys(Rules.TRANSITIONS.names).find(k => Rules.TRANSITIONS.names[k] === name);
  const id = 'transition:'+alias;
  const use = alias && (entries || guide({ids:[id]})).find(e => e.id === id)?.use;
  return {id:'transition:'+name,when:use?.when || 'For a scene change using the '+name+' xfade.',
    how:use?.where || 'Anchor this transition to the first word of the incoming shot. Set seconds for the blend duration.'};
}
export const effectIds = () => new Set(effectsIndex({limit:Infinity}).items.map(e => e.id));
export function effectDetail(id) {
  const brush = brushes.find(b => b.id === id);
  if (brush) return brush;
  if (id.startsWith('sfx:')) { const s = Sounds.lookup(id.slice(4)); if (s) return {...s,id,when:s.category,how:'Anchor a sound fire to a spoken word, set fields.sfx on a transition, or supply a timed SFX placement.'}; }
  const effect = catalog.find(e => 'effect:'+e.name === id);
  if (effect) return {id,...effect,tool:'studio_plan_video'};
  if (id.startsWith('spoken:')) {
    const entry = JSON.parse(readFileSync(join(ROOT,'kit/spoken-fx.json'),'utf8')).effects.find(e => 'spoken:'+e.id === id);
    if (entry) return {...entry,id,tool:'set_spoken_effects'};
  }
  if (id.startsWith('graphic:')) {
    const graphic = JSON.parse(readFileSync(join(ROOT,'kit/graphics.json'),'utf8')).graphics.find(g => 'graphic:'+g.id === id);
    if (graphic) return {...guide({ids:[id]})[0],...graphic,id,tool:'studio_plan_video'};
  }
  const entry = guide({ids:[id]})[0];
  if (!entry && id.startsWith('transition:') && Rules.transitionNames().includes(id.slice(11))) return transitionDetail(id.slice(11));
  if (!entry) throw new Error('Unknown effect ' + id);
  if (id === 'titleLayer:behind') return {...entry,how:effectsIndex({q:id}).items.find(e => e.id === id)?.how};
  return entry;
}
const string = {type:'string'}, offset = {type:'integer',minimum:0}, query = {q:string,offset,limit:{type:'integer',minimum:1,maximum:100}};
function tool(name,description,properties,required,direct) {
  return {name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},direct};
}
export const libraryTools = [
  tool('studio_skill_index','Find editing skills, book chapters, motion tools and kit guides. Follow next for more.',query,[],skillIndex),
  tool('studio_read_skill','Read a skill by exact id. Follow next for the rest of a long file.',{id:string,offset},['id'],skillText),
  tool('studio_effect_index','Search every effect, sound, graphic and transition, including learned effects. Each row explains when and how. Follow next to browse.',query,[],effectsIndex),
  tool('studio_get_effect','Get the full guidance for one exact effect id.',{id:string},['id'],a => effectDetail(a.id)),
];
