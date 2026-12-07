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
  await page.addScriptTag({ path: join(KIT, 'opening-headline.cjs') });
  return page.evaluate(([seconds, fps, said, plan, all]) => {
    const on = all.map(n => window[n].start({ fps, said, plan, names: window.CAPTIONS.names, flips: window.CAPTIONS.flips, sizes: (window.LOOK || {}).titleSizes, accent: ((window.FONTS || {}).accent || {}).family || null, ...window.__textTools }));
    const deadline = window.OpeningHeadline.deadline(window.CAPTIONS.flips, fps);
    let openingFrame;
    const shown = window.__shown(seconds, fps, (frame, time, words, face) => {
      on.forEach(c => c.frame(frame, time, words, face));
      if (frame === deadline?.frame) openingFrame = window.OpeningHeadline.sample(words, deadline.start);
    });
    if (openingFrame) shown.openingFrame = openingFrame;
    const flags = on.flatMap(c => c.end());
    shown.authoredWarnings = window.AuthoredLayout.warnings(window.CAPTIONS.flips, plan, flags, shown, window.__layout().safe);
    return { shown, flags };
  }, [seconds, fps, said, plan, Object.keys(CHECKS)]);
}
