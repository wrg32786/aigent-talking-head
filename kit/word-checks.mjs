// Everything that looks at the words on every frame, in one place. Each check is a module of its own with start(), frame() and end(). They run in the overlay's page
// on the words as they are really drawn (kit/render.mjs), so the storyboard, the quick preview and the render are held to the same. What they find is textflags.json:
// a storyboard with a flag is not ready (kit/studio/sb-ready.mjs) and the judge names it.
// In: the page with the overlay, how long the video is, what is said with its times, and the planned lines on the reel clock (kit/plan-fidelity linesFor)
// Out: every word on screen with its frames (shown.json), and the flags
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const KIT = dirname(fileURLToPath(import.meta.url));
// text-check: text nobody can read. blob-check: letters that ran together. names: a name that is not written the way the person writes it.
// title-stack: lines of a title that do not hold together. planned-titles: a title that is in no plan they said yes to. brush-check: a brush word that
// covers the word under it. head-front: a word that lies on the head in front of it, or that the head hides too much of. plan-fidelity: a planned line drawn another
// way than the plan says (its hero small, low or in the wrong letters, a list that is no list, its words not on screen)
export const CHECKS = { CaptionFloor: 'caption-floor.cjs', TextCheck: 'text-check.cjs', BlobCheck: 'blob-check.cjs', Names: 'names.cjs', TitleStack: 'title-stack.cjs', PlannedTitles: 'planned-titles.cjs', BrushCheck: 'brush-check.cjs', HeadFront: 'head-front.cjs', PlanFidelity: 'plan-fidelity/drawn.cjs' };

export async function checkWords(page, { seconds, fps, said = [], plan = [] }) {
  for (const [name, file] of Object.entries(CHECKS)) if (!(await page.evaluate(n => !!window[n], name))) await page.addScriptTag({ path: join(KIT, file) });
  return page.evaluate(([seconds, fps, said, plan, all]) => {
    const on = all.map(n => window[n].start({ fps, said, plan, names: window.CAPTIONS.names, flips: window.CAPTIONS.flips, stemRatio: window.LOOK?.titleRoles?.pair?.over ? window.LOOK.titleRoles.stemRatio || 1 : null, sizes: (window.LOOK || {}).titleSizes, accent: ((window.FONTS || {}).accent || {}).family || null, ...window.__textTools })), outside = new Map(), paint = new Map(), backings = new Map(), shear = new Map(), pageCollisions = new Map();
    const explicit = new Set((window.CAPTIONS.flips || []).filter(f => f.mode === 7 && (f.shadow || f.glow || f.each?.some(e => e.shadow || e.glow))).map(f => f.start));
    const insertCaptionBoxes={};
    const deadline=OpeningHeadline.deadline(window.CAPTIONS.flips,fps);
    let openingFrame;
    const groupCounts=[], collisions=new Map();
    const speech=SpeechRead.tracker(window.CAPTIONS.flips,TitleSafe.inkBox);
    const captions=CaptionEvidence.tracker(TitleSafe.inkBox);
    const heights=PhraseHeight.tracker(window.CAPTIONS.flips);
    const shown = window.__shown(seconds, fps, (...a) => {
      on.forEach(c => c.frame(...a));
      const [frame,time,words] = a;
      if(deadline?.frame===frame) openingFrame=OpeningHeadline.sample(words,deadline.start);
      for(const flag of WordClearance.flags(words,HeadFront.head(a[3]),TitleSafe.inkBox)){
        const key=JSON.stringify(flag);
        if(!collisions.has(key))collisions.set(key,{at:time,...flag});
      }
      if(insertAt(time)?.foregroundBand)insertCaptionBoxes[frame]=words.filter(q=>q.kind==='caption').map(q=>{
        const b=TitleSafe.inkBox(q);
        return [b.x0/1080,b.y0/1920,(b.x1-b.x0)/1080,(b.y1-b.y0)/1920];
      });
      captions.frame(frame,words);heights.frame(time,words);speech.frame(time,words);
      groupCounts.push(new Set(words.filter(w=>w.kind==='title' && w.group!=null).map(w=>w.el+'|'+w.group)).size);
      for(const flag of PageCaption.flags(LOV.pages||[],time,words,TitleSafe.inkBox)){
        const key=time+'|'+flag.word;
        if(!pageCollisions.has(key))pageCollisions.set(key,flag);
      }
      for (const q of words.filter(w => w.kind === 'caption')) {
        const c = flips.find(f => f[3] === 0 && f[0] === q.start);
        const shade = shadeOf(c,time);
        if (shade.k > 0) backings.set(q.start,{at:time,word:q.w,extraPx:TextInk.patchPad});
      }
      if (LOOK.titleRoles) for (const w of words) {
        if (w.kind !== 'title') continue;
        if (HeadlineFace.fault(w,LOOK.titleRoles,window.FONTS?.accent?.family) && !shear.has(w.el))
          shear.set(w.el,{at:time,word:w.w});
        const problem = ReferenceInk.fault(w, boosted(time), explicit.has(w.start) || LOOK.captionShadow || +LOOK.titleGlow);
        const key = w.el + '|' + w.w;
        if (problem && !paint.has(key)) paint.set(key,{at:time,word:w.w,what:problem});
      }
      if (!EXPF) return;
      const titles = words.filter(q => q.kind === 'title').map(q => { const b=TitleSafe.inkBox(q); return {kind:q.kind,w:q.w,at:q.start,time,box:[b.x0/1080,b.y0/1920,(b.x1-b.x0)/1080,(b.y1-b.y0)/1920]}; });
      for (const flag of TitleSafe.flags(titles,safeRect(),COLB,EXPF.gridCrop,1)) {
        const key = titles.find(q=>q.w===flag.word)?.at + '|' + flag.word;
        if (!outside.has(key)) outside.set(key,flag);
      }
    });
    if (LOOK.titleRoles) shown.titlePaint = {fills:LOOK.titleRoles.fills,defaultShadow:TextInk.how(),flags:[...paint.values()]};
    if(openingFrame)shown.openingFrame=openingFrame;
    const opener=flips.find(c=>c[3]===7 && c[0]===0 && c[4].openingWords);
    if(opener)shown.openingClaim={text:opener[2],openingWords:opener[4].openingWords,
      allHero:opener[4].key===opener[2],target:opener.capAim || (opener[4].minCap||0)*(EXPF?.h||1920)};
    if(window.CAPTIONS.flips.some(f=>f.liveGroups))shown.groupCounts=groupCounts;
    shown.captionEvidence=captions.end();
    shown.captionCards=LOV.captionCards||[];
    shown.shotCuts=LOV.speech?.cuts||[];
    shown.speechRead=speech.end();
    shown.payoffs=window.CAPTIONS.flips.filter(f=>f.mode===7 && f.speechBlock?.emph!=null)
      .map(f=>({at:f.start,end:f.end,hero:f.text.split(/[\s|]+/)[f.speechBlock.emph]}));
    shown.reading=(LOV.speech?.reading||[]).map(({at,kind,section,grid})=>{
      const c=flips.find(c=>c[0]===at && c[3]===(kind==='caption'?0:7));
      return {at,kind,section:c?.readingSection??section,ground:!!grid,band:!!c?.readingBand,key:c?.[4].key};
    });
    for(const f of window.CAPTIONS.flips.filter(f=>f.speechBlock?.completion!=null)){
      const cap=window.CAPTIONS.flips.find(c=>c.joinedTitle===f.start);
      if(cap)shown.reading.push({at:f.start,kind:'payoff',hero:f.key,completion:f.words.slice(-cap.words.length).map(w=>w[2])});
    }
    const authoredStarts = new Set(flips.filter(authored).map(c=>c[0]));
    shown.authoredWarnings = [...outside.values(), ...collisions.values()].filter(flag =>
      flips.some(c=>authoredStarts.has(c[0]) && c[0]<=flag.at && flag.at<c[1] &&
        String(c[2]).toLowerCase().includes(String(flag.word).toLowerCase())));
    shown.authoredWarnings.push(...CaptionEvidence.brushWarnings(window.CAPTIONS.flips,shown.captionEvidence));
    shown.authoredWarnings.push(...AuthoredLayout.disagreements(window.CAPTIONS.flips,LOV.speech));
    shown.phraseHeights=heights.end();
    shown.insertCaptionBoxes=insertCaptionBoxes;
    shown.wordCollisions=[...collisions.values()];
    shown.pageCollisions=[...pageCollisions.values()];
    shown.headlineShear = [...shear.values()];
    shown.captionBackings = [...backings.values()];
    if (EXPF) shown.titleSafe = [...outside.values()];
    return { shown, flags: on.flatMap(c => c.end()) };
  }, [seconds, fps, said, plan, Object.keys(CHECKS)]);
}
