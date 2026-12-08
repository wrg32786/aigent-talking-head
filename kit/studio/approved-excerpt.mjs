// Project selected source ranges onto the approved reel, preserving its sound and picture.
// In: final cut segments, adjacent clip manifests, source take and requested ranges.
// Out: ranges on the finished reel in playback order.
import { basename, dirname, join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';

export function excerptRanges(build, cut, source, requested, read = file => JSON.parse(readFileSync(file,'utf8'))) {
  const timeline = [];
  const manifests = new Map();
  let clock = 0;
  for (const seg of cut.segs) {
    const file = resolve(build,seg.file), dir = dirname(file);
    if (!manifests.has(dir)) manifests.set(dir,read(join(dir,'clips.json')));
    const clip = manifests.get(dir).clips.find(c => basename(c.file) === basename(file));
    if (clip && basename(clip.take || clip.from || file) === basename(source)) {
      let local = 0;
      for (const [from,to] of clip.ranges || [[clip.src_in || 0,clip.src_out ?? (clip.src_in || 0)+clip.dur]]) {
        const lo = Math.max(local,seg.in), hi = Math.min(local+to-from,seg.out);
        if (hi > lo) timeline.push({from:from+lo-local,to:from+hi-local,at:clock+lo-seg.in});
        local += to-from;
      }
    }
    clock += seg.out-seg.in+(seg.pad || 0);
  }
  return requested.flatMap(([start,end]) => timeline.flatMap(s => {
    const a = Math.max(start,s.from), b = Math.min(end,s.to);
    return b > a ? [[s.at+a-s.from,s.at+b-s.from]] : [];
  }));
}
