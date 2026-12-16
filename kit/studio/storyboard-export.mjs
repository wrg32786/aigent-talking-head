// Build the portable storyboard from the same draft, word times and lane used for preview.
// In: Studio session, authored plan, consultation history and drawn cards.
// Out: plan.json, plan.md and local stills.
import { copyFileSync, existsSync, mkdirSync, readdirSync, unlinkSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createHash } from 'node:crypto';
import Sounds from '../sfx-plan.cjs';
import Rules from '../rules.cjs';
const graphics = JSON.parse(readFileSync(new URL('../graphics.json',import.meta.url))).graphics;
import { creditOf, sourceKind, sourceText } from './decision-credit.mjs';
import { consultation } from './consulted.mjs';

// These selections are baked into draft pixels. Media lane and timed effect changes have their own preview signature.
export function draftStyle(s) {
  const keys = ['pack','picks','pace','sound','music','fontRoles','fontPair','boost','safe','brands','titles','keyWords','serifI','transitionsWhen','finishWhen','styleLook','grade','export','point','asIs'];
  return createHash('sha256').update(JSON.stringify([keys.map(k => s[k]),s.reference?.colors])).digest('hex');
}

function occlusionNote(samples) {
  const percent = x => Math.round(x*100)+'%';
  return samples.flatMap(s => (s.words || []).map(w => {
    const parts = map => Object.entries(map).map(([part,share]) => part+' '+percent(share)).join(', ');
    const body = {...w.coveredBy,...w.inFrontOf};
    const reading = ['neck','chest','shoulders'].some(k => body[k]) ? 'may read as a bad crop'
      : ['head','cap/hat or hair'].some(k => w.coveredBy[k]) ? 'reads as intentional head overlap' : '';
    return [s.at+' s “'+w.word+'” '+percent(w.hidden)+' hidden',parts(w.coveredBy),
      parts(w.inFrontOf) && 'drawn over '+parts(w.inFrontOf),reading].filter(Boolean).join(' · ');
  })).join(' / ');
}
export function eventsOf({flips,cut,cuts,effects,shots = []}) {
  const events = [], add = (kind,id,start,end,data = {}) => events.push({kind,id,start,end,...data});
  for (const f of flips.filter(f => f.mode > 1)) {
    if (f.mode === 11 && f.src) {
      add('B-roll',basename(f.src),f.start,f.end,{place:'card'});
      continue;
    }
    const kind = f.mode === 7 ? 'title' : f.brand || f.logo || f.icon ? 'brand card' : 'graphic';
    const measured = kind === 'title' ? shots.flatMap(s => (s.shows?.titleOverlaps || [])
      .filter(t => t.start === f.start && t.text === f.text).map(t => ({at:s.t,overlap:t.overlap,words:t.words}))) : [];
    const behind = kind === 'title' && (f.layer === 'behind' || measured.length > 0);
    const headOverlap = measured.some(s => s.overlap) || (measured.some(s => s.overlap === false) ? false : null);
    add(kind,f.brand || f.scene || f.graphic || graphics.find(g => g.mode === f.mode)?.id || String(f.mode),f.start,f.end,{text:f.text,entrance:f.entrance,layer:f.layer,...(behind ? {headOverlap,sampledAt:measured.map(s=>s.at),occlusion:measured,occlusionNote:occlusionNote(measured)} : {})});
  }
  for (const c of cuts) add('transition',c.transition,Math.max(0,c.at-(c.lead || 0)),c.at-(c.lead || 0)+(c.dur || 0),{at:c.at,...(c.handle ? {handle:c.handle} : {}),...(c.fromLook ? {fromLook:c.fromLook} : {})});
  for (const b of cut.inserts || []) if (!b.skip) add('B-roll',basename(b.file || 'insert'),b.at,b.at+b.dur,{place:b.place});
  for (const e of effects) add('effect',e.id,e.at,e.at+e.seconds);
  const sounds = Sounds.loadManifest();
  const samples = {...Rules.SFX,...cut.sounds};
  for (const h of cut.sfxHits || []) {
    const s = Sounds.lookup(h.id,sounds);
    const start = Math.max(0,h.t-(s?.hit || 0));
    add('SFX',h.id,start,start+(s?.duration || 0),{at:h.t});
  }
  for (const [id,hits] of Object.entries(cut.sfx || {})) {
    for (const h of Rules.sfxHits(hits)) {
      const start = Math.max(0,h.t-(samples[id]?.peak || 0));
      add('SFX',id,start,start+(samples[id]?.duration ?? Math.max(0,h.t-start)),{at:h.t,...(samples[id]?.duration == null ? {timing:'onset to hit; sample length unavailable'} : {})});
    }
  }
  return events.sort((a,b) => a.start-b.start);
}
// External tools can place two unrelated items on one spoken line. Match them individually.
// win: the cut's beat window when beat sync is on (kit/beats.cjs applySync moves a sound onto the beat by up to that much), else 0
export function creditsFor(event, beat, placements, used, win = 0) {
  const at = event.at ?? event.start, same = p => p.kind === event.kind && (p.kind === 'SFX' ? p.id.replace(/^sfx:/,'') : p.id) === event.id;
  let timed = placements.filter(p => same(p) && p.at != null && Math.abs(p.at-at) < 0.006);
  // a sound the render moved onto the beat is still the one planned there: the nearest unused one within the window (take 2 v8, 1.92 to 1.8576)
  if (!timed.length && event.kind === 'SFX' && win > 0) timed = placements.filter(p => same(p) && p.at != null && !used.has(p) && Math.abs(p.at-at) <= win+0.006).sort((a,b) => Math.abs(a.at-at)-Math.abs(b.at-at)).slice(0,1);
  if (timed.length) { timed.forEach(p => used.add(p)); return timed.map(creditOf); }
  const placed = (beat?.placements || []).filter(p => p.kind === event.kind && (p.kind === 'SFX' ? p.id.replace(/^sfx:/,'') : p.id) === event.id && p.at == null);
  if (placed.length === 1 && !used.has(placed[0])) { used.add(placed[0]); return placed.map(creditOf); }
  if (event.kind === 'SFX') {
    const cuts = (beat?.fires || []).filter(f => f.id.startsWith('transition:') && f.fields?.sfx === event.id);
    if (cuts.length === 1) return cuts.map(f => ({...creditOf(f),id:f.id,say:f.say}));
  }
  const text = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const matches = (beat?.fires || []).filter(f => {
    if (event.kind === 'title') return /^(title|entrance)/.test(f.id) && (' '+text(event.text)+' ').includes(' '+text(f.fields?.text || f.say)+' ');
    const kind = {'brand card':'graphic', SFX:'sfx'}[event.kind] || event.kind;
    return f.id === kind+':'+event.id;
  });
  // Multiple treatments of the same title are legitimate. Distinct anchors need a timed placement.
  const anchors = new Set(matches.map(f => JSON.stringify([f.say,f.nth])));
  if (anchors.size !== 1 || matches.some(f => used.has(f))) return [];
  matches.forEach(f => used.add(f));
  return matches.map(f => ({...creditOf(f),id:f.id,say:f.say}));
}
const describeCredit = c => 'Skill · '+c.skill+' | '+sourceKind(c.source)+' · '+sourceText(c.source)+' | Why · '+c.why;
function write(file,text) {
  if (existsSync(file) && readFileSync(file,'utf8') === text) return;
  const tmp = file + '.'+process.pid+'.tmp';
  writeFileSync(tmp,text); renameSync(tmp,file);
}
export function drawingStatus(board, previews) {
  if (!board.drawing) return board;
  const progress = previews(board);
  return {...board,previews:progress,thumbsPending:['building','waiting'].includes(progress.status) ? 1 : 0,
    why:progress.why ? 'Storyboard stills: '+progress.why : board.why};
}
export function prepareBoard(root,s,board,plan,{publish = false} = {}) {
  if (!board.ready) return board;
  const dir = join(root,'jobs',s.job), out = join(dir,'storyboard');
  const refs = (s.reference?.queue || []).filter(r => !r.alone && r.status !== 'failed').map(r => r.id);
  if (!refs.length && !s.reference?.queue?.length && s.reference?.extracted) refs.push(s.reference.active ?? 'active');
  const {trail,missing,nudges} = consultation(dir,plan,refs);
  if (missing.length) return {editorMode:"ai-first",ready:false,job:s.job,why:missing.join(' '),missing,nudges,consulted:trail,preview:board.preview};
  if (s.draftStale || (s.drafted?.style && s.drafted.style !== draftStyle(s)) || (plan.drawAt ?? plan.at) > (s.drafted?.at || 0) || ['word-edits.json','card-edits.json'].some(name => { const f = join(dir,name); return existsSync(f) && statSync(f).mtimeMs > (s.drafted?.at || 0)+1; })) return {editorMode:"ai-first",ready:false,why:'Draft the current storyboard edits.',preview:board.preview};
  const revision = createHash('sha256').update(JSON.stringify([board.signature,board.changedAt,plan.drawAt ?? plan.at,plan.beats,plan.whole,plan.skills,s.footage,s.clips,s.drafted,draftStyle(s),refs,board.music,board.motion,board.events])).digest('hex');
  const used = new Set();
  const placements = plan.beats.flatMap(b => b.placements || []);
  const cards = board.cards.map((c,i) => {
    const beat = plan.beats.find(b => b.said === c.said && b.n === c.n) || plan.beats.find(b => b.start < c.end && c.start < b.end) || plan.beats.filter(b => b.start <= c.start).at(-1);
    if (!beat) missing.push('Credit the spoken beat on card '+c.n+'.');
    const events = board.events.filter(e => (i === 0 || e.start >= c.start) && (i === board.cards.length-1 || e.start < board.cards[i+1].start)).map(e => {
      const at = e.at ?? e.start;
      const origin = plan.beats.find(b => b.start <= at && at < b.end) || beat;
      const attributions = creditsFor(e,origin,placements,used,board.snapWindow || 0);
      // a cut at the pace of the look they asked to copy is Studio's, not a choice of the agent's
      if (!attributions.length && e.fromLook) attributions.push({skill:'Copy the look',source:e.fromLook,why:'The reel they asked to copy cuts at this pace.'});
      if (!attributions.length) missing.push('On beat '+(origin?.n || c.n)+', add a placement for '+e.kind+' "'+e.id+'"'+(e.kind === 'title' && e.text ? ' (the words "'+e.text.replace(/\s*\|\s*/g,' ')+'")' : '')+' at '+at+' s with skill, source and why.');
      return {...e,attributions};
    });
    return {...c,...(beat && creditOf(beat)),plain:beat?.plain,choices:beat?.fires || [],placements:beat?.placements || [],events,revision};
  });
  if (missing.length) return {editorMode:'ai-first',ready:false,why:missing.join(' '),missing,credits:missing,nudges,consulted:trail,preview:board.preview}; // credits: only the reasons are missing (server.mjs ownBoard). The newest video shows on the stage while the board waits (Will 12-13: never only in Files)
  for (const c of cards) c.unmatchedPlacements = c.placements.filter(p => !used.has(p));
  const result = {...board,nudges,editorMode:"ai-first",changedAt:Math.max(board.changedAt,plan.drawAt ?? plan.at),cards,events:cards.flatMap(c => c.events),consulted:trail};
  const manifestFile = join(out,'plan.json');
  let prior;
  try { prior = JSON.parse(readFileSync(manifestFile,'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const complete = cards.length && cards.every(c => c.previews?.length && c.previews.every(p => {
    const st = p.file && statSync(join(root,p.file),{throwIfNoEntry:false});
    return st?.isFile() && st.size > 0;
  }));
  if (complete && prior?.revision === revision) result.presentedAt = prior.presentedAt;
  if (!publish) return result;
  if (!complete) return {...result,ready:false,drawing:true,why:'Storyboard stills drawing'};
  mkdirSync(join(out,'stills'),{recursive:true});
  const motionDir = join(out,'motion');
  mkdirSync(motionDir,{recursive:true});
  const saved = cards.map(c => {
    const motion = [];
    let motionWarning = c.motionWarning;
    for (const m of c.motionPreviews || []) {
      const file = 'motion/card-'+c.n+'-'+(motion.length+1)+'.webp';
      const src = m.file && join(root,m.file);
      try {
        const st = src && statSync(src,{throwIfNoEntry:false});
        if (st?.isFile() && st.size > 0) {
          copyFileSync(src,join(out,file));
          motion.push({...m,file});
          continue;
        }
      } catch (e) { if (e.code !== 'ENOENT') throw e; }
      motionWarning = 'Some motion previews are unavailable.';
    }
    const stills = c.previews.map((p,i) => {
      const file = 'stills/card-'+c.n+'-'+(i+1)+'.jpg', src = join(root,p.file), dest = join(out,file);
      if (prior?.revision !== revision || !existsSync(dest) || statSync(src).mtimeMs > statSync(dest).mtimeMs || statSync(src).size !== statSync(dest).size) copyFileSync(src,dest);
      return {at:p.at,file};
    });
    return {n:c.n,start:c.start,end:c.end,said:c.said,...creditOf(c),placements:c.placements,unmatchedPlacements:c.unmatchedPlacements,plain:c.plain,choices:c.choices,events:c.events,motion,motionWarning,stills};
  });
  result.presentedAt ||= Date.now();
  const manifest = {nudges,presentedAt:result.presentedAt,job:s.job,revision,look:plan.whole,skills:plan.skills,beats:plan.beats,events:result.events,music:board.music,consulted:trail,cards:saved};
  write(manifestFile,JSON.stringify(manifest,null,2)+'\n');
  const md = ['# Storyboard',plan.whole,'## What I consulted',...trail.map(r => '- '+r.tool+' · '+r.item),
    ...saved.flatMap(c => ['## '+c.start+'–'+c.end+' s',c.said,...[c.plain,describeCredit(c)].filter(Boolean),...c.stills.map(p => '![Card '+c.n+']('+p.file+')'),
      ...c.motion.map(m => '!['+m.label+' at '+m.at+' s]('+m.file+')'),...(c.motionWarning ? [c.motionWarning] : []),
      ...c.choices.map(f => '- '+f.id+' on “'+f.say+'” · '+describeCredit(f)),
      ...c.unmatchedPlacements.map(p => '- Planned '+p.kind+' · '+p.id+' (no matching draft event) · '+describeCredit(p)),
      ...c.events.map(e => '- '+e.start.toFixed(2)+'–'+e.end.toFixed(2)+' s · '+e.kind+' · '+(e.text || e.id)+('headOverlap' in e ? ' · Head overlap in sampled stills: '+(e.headOverlap ?? 'unmeasured') : '')+(e.occlusionNote ? ' · '+e.occlusionNote : '')+(e.handle ? ' · Hard cut. '+e.handle.fix : '')+' · '+e.attributions.map(a => (a.id ? a.id+' · ' : '')+describeCredit(a)).join(' / '))])];
  write(join(out,'plan.md'),md.join('\n\n')+'\n');
  const motionFiles = new Set(saved.flatMap(c => c.motion.map(m => basename(m.file))));
  for (const name of readdirSync(motionDir)) if (/^card-\d+-\d+\.webp$/.test(name) && !motionFiles.has(name)) unlinkSync(join(motionDir,name));
  const referenced = new Set(saved.flatMap(c => c.stills.map(p => basename(p.file))));
  for (const entry of readdirSync(join(out,'stills'),{withFileTypes:true})) {
    if (entry.isFile() && /\.(jpe?g|png|webp)$/i.test(entry.name) && !referenced.has(entry.name))
      unlinkSync(join(out,'stills',entry.name));
  }
  return {...result,exported:{json:join(out,'plan.json'),markdown:join(out,'plan.md')}};
}
