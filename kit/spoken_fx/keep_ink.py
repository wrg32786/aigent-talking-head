# The reel's front overlay (titles and captions, build/ovl/%04d.png from kit/overlay.html, composited last) put back over an effect that redraws
# the person, so a title over them stays as it was drawn (take 1, 12-11: the presenter flicker inverted and ghosted the '$' of '$9', 3688537c).
# In:  SPOKEN_FX_OVERLAY, the folder of front overlay frames of the reel being drawn (kit/spoken-fx.cjs overlayFor passes it only when that build
#      made the reel); frame numbers start at 0000
# Out: keep(out, fr, i): out, with the reel frame fr's own pixels wherever overlay frame i has ink; out unchanged with no overlay or no frame
import os
import numpy as np
import cv2

OVL = os.environ.get('SPOKEN_FX_OVERLAY')


def keep(out, fr, i):
    o = cv2.imread(os.path.join(OVL, f'{i:04d}.png'), cv2.IMREAD_UNCHANGED) if OVL else None
    if o is None or o.ndim < 3 or o.shape[2] < 4:
        return out
    a = o[..., 3].astype(np.float32) / 255
    if a.shape != out.shape[:2]:
        a = cv2.resize(a, (out.shape[1], out.shape[0]), interpolation=cv2.INTER_LINEAR)
    a = a[..., None]
    return (out * (1 - a) + fr.astype(np.float32) * a).astype(np.uint8)
