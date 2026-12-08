// Compare native clip dimensions to the frame a shot must cover.
// In: target and source pixel dimensions.
// Out: a valid frame, the fraction covered without upscaling, and the smallest usable Pexels rendition.
export function frameOf(frame) {
  return frame?.w > 0 && frame?.h > 0 ? { w: +frame.w, h: +frame.h } : { w: 1080, h: 1920 };
}
export const coverage = (w, h, frame) => w > 0 && h > 0 ? Math.min(1, w / frame.w, h / frame.h) : 0;
export function rendition(files, frame) {
  const cover = v => coverage(v.width, v.height, frame);
  return files.filter(v => v.link && /mp4/i.test(v.file_type || 'mp4')).sort((a, b) =>
    cover(b) - cover(a) || a.width * a.height - b.width * b.height)[0] || {};
}
