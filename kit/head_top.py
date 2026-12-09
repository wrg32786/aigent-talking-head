#!/usr/bin/env python3
"""The real top of the head over each tracked face: hair, a cap or a tall hat. HEAD IN FRONT (kit/head-front.cjs) and the brush over bold titles
(kit/brush-title.cjs clear) keep to it.

Loop 4e: at camp the red brush word MISSED, under the gold NEVER, sat on a tall hat. The face track (kit/facezone.py) puts the crown 0.55 face heights over the
eye line, where a bare head ends; the hat stood higher, so nothing knew the word was on it and it stayed in front. Higgsfield (section 5.3) took the top of
the cap from the speaker's matte on every frame; this takes it from the MediaPipe Selfie Segmenter (Apache-2.0, vendored, the cut-out kit/mask.py uses for its
previews), twice a second, and holds it in between. A crown is only ever raised, never lowered, and never above 1.6 face heights over the face.

    effects/.venv/bin/python kit/head_top.py base.mp4 facezone.json [--fps 2]

In:  a video and its facezone.json ({ fps, zones: [[x0, y0, x1, y1, crown] | null] } in the 1080x1920 frame)
Out: the same facezone.json with each crown raised to the top of the person over that face, and "heads": { fps, raised, most } (how many moments were raised,
     the most in px). A file marked "hand" (cleaned by hand) is left as it is. The last line printed is JSON.
"""
import argparse, json, os, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.path.join(os.path.dirname(HERE), 'effects', 'vendor', 'claude-video-effects', 'models', 'selfie_segmenter.tflite')
OW, OH, SW, SH = 1080, 1920, 360, 640
COVER, GAP, MOST = 0.15, 0.02, 1.6  # a row is the person when it covers this share of the head's middle; a gap of this share of the frame height ends it


def top_of(mask, zone):
    """mask: the person, True or False, at any size of the 9:16 frame. zone: [x0, y0, x1, y1, crown] in 1080x1920. The top of the person over the middle
    half of the face, walking up from the top of the face, in 1080x1920 px; None when the person is not there."""
    h, w = mask.shape; sx, sy = w / OW, h / OH
    x0, y0, x1, y1 = zone[:4]; q = (x1 - x0) / 4
    a, b, r = int((x0 + q) * sx), max(int((x0 + q) * sx) + 1, int((x1 - q) * sx)), int(y0 * sy)
    if r <= 0 or r >= h: return None
    cover = mask[:r, a:b].mean(1); gap, top, y = int(GAP * h), None, r - 1
    while y >= 0:
        if cover[y] >= COVER: top = y
        elif top is not None and top - y > gap: break
        y -= 1
    return None if top is None else top / sy


def regions(mask, zone):
    """Mask extents around the tracked face and in the upper shoulder band below its chin, in editing pixels."""
    if zone is None:
        return None
    top = top_of(mask, zone)
    if top is None:
        return None
    h, w = mask.shape
    x0, y0, x1, chin = zone[:4]
    def bounds(left, upper, right, lower):
        a, b = max(0, int(left*w/OW)), max(0, int(upper*h/OH))
        ys, xs = np.nonzero(mask[b:min(h, int(np.ceil(lower*h/OH))), a:min(w, int(np.ceil(right*w/OW)))])
        if not len(xs):
            return None
        return [round((a+int(xs.min()))*OW/w), round((b+int(ys.min()))*OH/h),
                round((a+int(xs.max())+1)*OW/w), round((b+int(ys.max())+1)*OH/h)]
    return {"head": bounds(x0, top, x1, chin),
            "shoulders": bounds(0, chin, OW, chin+(chin-top)*0.65)}


def raise_crowns(fz, tops):
    """fz: facezone.json. tops: {zone index: measured top}. Each zone takes the nearest measured top within a second; a crown only goes up, never more than
    MOST face heights over the face. Returns how many were raised and the most in px."""
    fps, zones, idx = fz.get('fps', 8), fz.get('zones', []), sorted(tops)
    raised, most = 0, 0.0
    for i, z in enumerate(zones):
        if not z or not idx: continue
        k = min(idx, key=lambda j: abs(j - i))
        if abs(k - i) > fps: continue
        t, floor = tops[k], z[1] - MOST * (z[3] - z[1])
        if t is None or t >= z[4] - 1: continue
        new = max(floor, t); most = max(most, z[4] - new); z[4] = round(new, 1); raised += 1
    return raised, round(most, 1)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('video'); ap.add_argument('facezone'); ap.add_argument('--fps', type=float, default=2.0); a = ap.parse_args()
    fz = json.load(open(a.facezone, encoding='utf-8'))
    if fz.get('hand') or not any(fz.get('zones') or []):
        print(json.dumps({'skipped': 'hand' if fz.get('hand') else 'no face'})); return
    import mediapipe as mp
    from mediapipe.tasks.python import vision
    from mediapipe.tasks.python.core.base_options import BaseOptions
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=MODEL), running_mode=vision.RunningMode.IMAGE, output_confidence_masks=True, output_category_mask=False))
    dec = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', a.video, '-vf', f'fps={a.fps},scale={SW}:{SH}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    tops, n, zones, zf = {}, 0, fz['zones'], fz.get('fps', 8)
    samples = {}
    while True:
        buf = dec.stdout.read(SW * SH * 3)
        if len(buf) < SW * SH * 3: break
        i = int(round(n / a.fps * zf)); n += 1
        if i >= len(zones) or not zones[i]: continue
        m = seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.frombuffer(buf, np.uint8).reshape(SH, SW, 3))).confidence_masks[0].numpy_view().squeeze() > 0.5
        tops[i] = top_of(m, zones[i])
        samples[i] = regions(m, zones[i])
    dec.wait(); seg.close()
    raised, most = raise_crowns(fz, tops)
    fz['regions'] = samples
    fz['heads'] = {'fps': a.fps, 'raised': raised, 'most': most}
    tmp = a.facezone + '.tmp'; json.dump(fz, open(tmp, 'w', encoding='utf-8')); os.replace(tmp, a.facezone)
    print(json.dumps(fz['heads']))


if __name__ == '__main__':
    main()
