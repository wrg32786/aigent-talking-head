// Lucide icons: search, drawing, PNG and sheet rendering, finishes, the agent tools, the effect library, credit on the storyboard, B-roll cards and motion scenes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {finishes} from '../kit/brand-marks/finish.mjs';
import {makeIcon,styles} from '../kit/lucide/finish.mjs';
import {renderPngs,renderSheet} from '../kit/lucide/render.mjs';
import {tools} from '../kit/lucide/tools.mjs';
import {author} from '../kit/studio/authored-plan.mjs';
import {effectDetail,effectsIndex} from '../kit/studio/editor-library.mjs';
import {consultation,record} from '../kit/studio/consulted.mjs';
import {editsOf} from '../kit/studio/beat-plan.mjs';
import {eventsOf,prepareBoard} from '../kit/studio/storyboard-export.mjs';
import {html as card} from '../kit/studio/broll-make.mjs';
import {findChrome} from '../kit/chrome.mjs';

const require = createRequire(import.meta.url), L = require('../kit/lucide/index.cjs'), E = require('../kit/motion/engine.cjs');
const chrome = (() => { try { return !!findChrome(); } catch { return false; } })();
const folder = t => { const dir = mkdtempSync(join(tmpdir(),'lucide-')); t.after(() => rmSync(dir,{recursive:true,force:true})); return dir; };
const size = file => { const b = readFileSync(file); assert.equal(b.subarray(1,4).toString(),'PNG'); return {w:b.readUInt32BE(16),h:b.readUInt32BE(20),type:b[25]}; };

test('search finds icons by name and by tag, exact names first, and never offers old aliases', () => {
  assert.ok(L.names().length > 1500);
  assert.equal(L.search('rocket').items[0].name,'rocket');
  assert.ok(L.search('money').items.some(i => ['coins','wallet','banknote'].includes(i.name)), 'a tag finds icons whose names do not say it');
  assert.ok(L.search('email').items.slice(0,3).some(i => i.name === 'mail'), 'a tag match beats a name that merely contains the word');
  assert.ok(L.search('lock').items.every(i => i.tags.length <= 8));
  const partial = L.search('growth chart');
  assert.equal(partial.partial,true);
  assert.ok(partial.items.length);
  assert.deepEqual(L.search('').items,[]);
  const first = L.search('chart',{limit:5}), next = L.search('chart',{limit:5,offset:first.next});
  assert.equal(first.items.length,5);
  assert.ok(!first.items.some(i => next.items.some(n => n.name === i.name)));
  assert.ok(L.exists('alert-triangle') && !L.names().includes('alert-triangle'), 'an old name still draws but is not offered');
  assert.ok(!L.exists('not-an-icon') && !L.exists('../x'));
});

test('svg draws at any size, color and stroke width and refuses unsafe options', () => {
  const svg = L.svg('zap',{size:96,color:'#ffffff',strokeWidth:1.5});
  assert.match(svg,/width="96" height="96"/);
  assert.match(svg,/stroke="#ffffff"/);
  assert.match(svg,/stroke-width="1.5"/);
  assert.match(L.svg('zap'),/stroke="currentColor" stroke-width="2"/);
  assert.match(L.svg('zap',{size:48,strokeWidth:2,absoluteStrokeWidth:true}),/stroke-width="1"/);
  assert.match(L.svg('zap',{fill:'rgb(10, 20, 30)'}),/fill="rgb\(10, 20, 30\)"/);
  for (const bad of [{size:2},{size:'big'},{strokeWidth:9},{color:'red" onload="x'},{fill:'<script>'}]) assert.throws(() => L.svg('zap',bad));
  assert.throws(() => L.svg('nope'),/find_icon/);
  assert.equal(L.credit('zap'),'Lucide: zap');
});

test('icons render to transparent PNGs of the asked size and onto a labelled sheet', {skip:!chrome && 'no Chrome'}, async t => {
  const dir = folder(t);
  const [a,b] = await renderPngs([{name:'zap',file:join(dir,'a.png'),size:128,color:'#ffffff'},{name:'rocket',file:join(dir,'b.png'),size:64,padding:.2,strokeWidth:3}]);
  assert.deepEqual([size(a.file).w,size(a.file).h,size(a.file).type],[128,128,6],'RGBA, so the ground is clear');
  assert.equal(size(b.file).w,64);
  await assert.rejects(renderPngs([{name:'zap',file:join(dir,'c.png'),padding:.9}]),/padding/);
  const sheet = await renderSheet(['zap','rocket','brain','mail','lock','coins','clock'],join(dir,'sheet.png'),{size:48,columns:4});
  assert.deepEqual([size(sheet.file).w,size(sheet.file).h,sheet.count],[sheet.width,sheet.height,7]);
  assert.ok(sheet.width > sheet.height);
  await assert.rejects(renderSheet([],join(dir,'none.png')),/at least one/);
});

test('make_icon keeps one credit with every finish and reuses the brand finishers', async t => {
  const dir = folder(t), lib = join(dir,'library'), art = join(dir,'art');
  const draw = async (args,temp) => { const png = join(temp,'icon.png'), svg = join(temp,'icon.svg'); writeFileSync(png,'png:'+args.icon+':'+(args.color || '')); writeFileSync(svg,L.svg(args.icon)); return {found:true,sure:true,name:args.word || args.icon,slug:'lucide-'+args.icon,png,svg,source:L.SOURCE+args.icon,method:'test',license:'ISC'}; };
  const calls = [], render = async (stage,worker,src,dst,{style}) => { calls.push([stage,worker,style,readFileSync(src,'utf8')]); writeFileSync(dst,'finished '+style); };
  const raised = async (src,dst) => writeFileSync(dst,'raised '+readFileSync(src,'utf8'));
  writeFileSync(join(dir,'modal.toml'),'');
  const env = {STUDIO_CLOUD:'modal',MODAL_CONFIG_PATH:join(dir,'modal.toml')};
  assert.deepEqual(Object.keys(styles),['plain',...Object.keys(finishes)]);
  const plain = await makeIcon({icon:'rocket',word:'Launch',color:'#ffffff'},art,lib,{draw});
  assert.deepEqual([plain.credit,plain.source,plain.style,plain.brand.word],['Lucide: rocket','lucide:rocket','plain','Launch']);
  assert.equal(readFileSync(join(lib,plain.brand.logo),'utf8'),'png:rocket:#ffffff');
  assert.equal(plain.brand.markStyle,undefined);
  const tile = await makeIcon({icon:'rocket',word:'Launch',style:'raised'},art,lib,{draw,raised,env});
  assert.equal(tile.brand.markStyle,'raised');
  assert.match(readFileSync(join(lib,tile.brand.logo),'utf8'),/^raised png:rocket/);
  const badge = await makeIcon({icon:'lock',style:'badge'},art,lib,{draw,render,raised,env});
  assert.deepEqual([calls.length,calls[0].slice(0,3),badge.brand.word,badge.source],[1,['brandmark','modal','badge'],'lock','lucide:lock']);
  await assert.rejects(makeIcon({icon:'lock',style:'glass'},art,lib,{draw,render,env:{STUDIO_CLOUD:'off'}}),/Modal/);
  await assert.rejects(makeIcon({icon:'rocket',style:'sparkly'},art,lib,{draw}),/Unknown icon finish/);
  await assert.rejects(makeIcon({icon:'nope'},art,lib),/find_icon/);
});

test('the agent tools search with a sheet, draw an icon and refuse unknown names', {skip:!chrome && 'no Chrome'}, async t => {
  const dir = folder(t), lib = join(dir,'library');
  const [find,make] = tools({dir:kind => join(dir,'assets',kind),library:() => lib});
  assert.deepEqual([find.name,make.name],['find_icon','make_icon']);
  const found = await find.direct({q:'growth chart',limit:6,sheet:true});
  assert.ok(found.items.length && found.credit.includes('lucide:<name>'));
  assert.ok(existsSync(found.sheet.file) && found.sheet.count === found.items.length);
  const named = await find.direct({names:['zap','mail'],sheet:true,background:'#ffffff',color:'#141414'});
  assert.equal(named.sheet.count,2);
  await assert.rejects(find.direct({names:['zap','nope']}),/nope/);
  await assert.rejects(find.direct({}),/q to search/);
  const made = await make.direct({icon:'brain',word:'Think',size:256,color:'#ffffff',strokeWidth:1.5});
  assert.equal(size(made.png).w,256);
  assert.ok(readFileSync(made.svg,'utf8').includes('stroke-width="1.5"'));
  assert.ok(existsSync(join(lib,made.brand.logo)));
  assert.equal(made.credit,'Lucide: brain');
  for (const t of [find,make]) assert.equal(t.inputSchema.additionalProperties,false);
});

test('the effect library lists the options and each one is optional guidance', () => {
  const ids = effectsIndex({q:'icon:'}).items.map(i => i.id);
  assert.deepEqual(new Set(ids),new Set(['icon:lucide',...Object.keys(styles).map(s => 'icon:'+s)]));
  assert.match(effectDetail('icon:lucide').how,/find_icon[\s\S]*make_icon[\s\S]*lucide:<name>/);
  for (const style of Object.keys(styles)) assert.match(effectDetail('icon:'+style).how,/make_icon/);
  assert.match(effectDetail('icon:lucide').when,/no brand logos/);
  const text = readFileSync(new URL('../skills/aigent-studio/topics/icons.md',import.meta.url),'utf8');
  for (const word of ['find_icon','make_icon','fetch_logo','lucide:<name>','Lucide: <name>']) assert.ok(text.includes(word),word);
  assert.ok(!text.includes('\u2014'),'no em dashes');
});

const skill = 'video-ai-skills/designing-with-type/SKILL.md';
const base = {skill,source:'transition:cut',why:'Hold on the speaker through the question.'};
const line = {n:1,said:'Launch it',start:0,end:4};

test('a Lucide source is a valid credit when the icon exists and says so when it does not', () => {
  const place = source => author([line],null,{beats:[{...line,...base,placements:[{kind:'brand card',id:'Launch',...base,source}]}]},editsOf);
  for (const source of ['lucide:rocket','lucide:rocket,zap']) assert.equal(place(source).beats[0].placements[0].source,source);
  assert.throws(() => place('lucide:rockett'),/Lucide has no icon called "rockett".*find_icon/);
  assert.throws(() => place('lucide:'),/source/);
  assert.throws(() => place('lucid:rocket'),/source/);
});

test('the storyboard card credits the icon as Lucide: <name>, and a nudge asks for a look at the sheet', t => {
  const root = folder(t), s = {job:'demo',drafted:{at:2}}, dir = join(root,'jobs',s.job);
  mkdirSync(dir,{recursive:true});
  const events = eventsOf({flips:[{mode:5,brand:'Launch',start:.3,end:1},{mode:11,src:'card.mp4',start:.5,end:1.5}],cuts:[],effects:[],cut:{}});
  const placements = [{kind:'brand card',id:'Launch',at:.3,...base,source:'lucide:rocket',why:'A rocket says launch.'},
    {kind:'B-roll',id:'card.mp4',at:.5,...base,source:'lucide:lock,shield-check',why:'Two icons say safe.'}];
  const plan = {...author([line],null,{skills:[skill],beats:[{...line,...base,placements}]},editsOf),at:1};
  copyFileSync(new URL('../showcase/source/presenter.jpg',import.meta.url),join(root,'frame.jpg'));
  const board = {ready:true,cards:[{...line,previews:[{at:.5,file:'frame.jpg'}],titles:[],graphics:[],effects:[],broll:[]}],changedAt:2,events};
  record(dir,'studio_read_skill',{id:skill},{id:skill,text:'Type.'});
  record(dir,'studio_effect_index',{},{total:1,items:[{}]});
  record(dir,'find_reference_recipes',{text:'launch'},{results:[]});
  assert.ok(consultation(dir,plan).nudges.some(n => n.includes('find_icon')));
  record(dir,'find_icon',{q:'launch'},{items:[]});
  assert.ok(!consultation(dir,plan).nudges.some(n => n.includes('find_icon')));
  const shown = prepareBoard(root,s,board,plan,{publish:true});
  assert.equal(shown.missing,undefined,String(shown.why));
  const markdown = readFileSync(shown.exported.markdown,'utf8');
  assert.ok(markdown.includes('Icon · Lucide: rocket'));
  assert.ok(markdown.includes('Icon · Lucide: lock, shield-check'));
  const ui = readFileSync(new URL('../kit/studio/public/chat.html',import.meta.url),'utf8');
  const drawing = ui.slice(ui.indexOf('function decisionHtml'),ui.indexOf('async function drawLib'));
  const page = runInNewContext(drawing+'\ndrawBoard()',{board:shown,cmp:'',ts:String,fileUrl:String,esc:x => String(x).replaceAll('<','&lt;'),fontsHtml:() => '',motionHtml:() => '',cardEdit:() => ''});
  assert.ok(page.includes('<dt>Icon</dt><dd>Lucide: rocket</dd>'));
  assert.ok(page.includes('<dd>Lucide: lock, shield-check</dd>'));
});

test('B-roll icon and diagram cards and motion scenes take lucide:<name> and refuse unknown names', () => {
  const draws = h => h.includes('data-lucide="rocket"');
  const one = card({kind:'icon',icon:'lucide:rocket',label:'Launch',strokeWidth:1});
  assert.ok(draws(one) && one.includes('stroke-width="1"') && one.includes('.ic :is(circle,rect'));
  assert.ok(!card({kind:'icon',icon:'rocket',label:'Launch'}).includes('data-lucide'), 'a bundled icon is unchanged');
  assert.ok(card({kind:'diagram',nodes:['Idea','Ship'],icons:['lucide:lightbulb','lucide:rocket']}).includes('data-lucide="lightbulb"'));
  for (const icon of ['lucide:nope','lucide:../x']) assert.throws(() => card({kind:'icon',icon,label:'x'}),/Lucide has no icon/);
  assert.throws(() => card({kind:'icon',icon:'lucide:rocket',strokeWidth:99,label:'x'}),/strokeWidth/);
  assert.ok(draws(E.fill('<i>{{icon:lucide:rocket}}</i>')));
  assert.ok(!E.fill('{{icon:lucide:rocket}}').includes('width="24"'), 'a scene sizes the icon itself');
  assert.equal(E.icon('lucide:nope'),'');
  assert.match(E.icon('check'),/<svg/, 'a bundled icon still resolves');
});
