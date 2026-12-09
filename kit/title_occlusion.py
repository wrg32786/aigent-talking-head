"""Measure each drawn word against the same presenter matte used by the storyboard.
In: title alpha planes, transformed word bounds, presenter mask and tracked geometry.
Out: sampled ink shares and approximate anatomical regions, without changing layout.
"""
import base64
import io
import numpy as np
from PIL import Image
from head_top import regions

PARTS = ('background', 'head', 'cap/hat or hair', 'face', 'neck', 'shoulders',
         'chest', 'arms/hands', 'unclassified body')


def anatomy(mask, zone, box):
    labels = np.where(mask, 8, 0).astype(np.uint8)
    if not box:
        return labels
    h, w = mask.shape
    y, x = np.ogrid[:h, :w]
    x, y = (x + .5)*1080/w, (y + .5)*1920/h
    measured = regions(mask, zone) if zone is not None else {}
    left, top, right, chin = (measured or {}).get('head') or [box[k] for k in ('x0','y0','x1','y1')]
    width, height = right-left, chin-top
    if width <= 0 or height <= 0:
        return labels
    dx = abs(x-(right+left)/2)
    shoulder = (measured or {}).get('shoulders')
    bottom = shoulder[3] if shoulder else chin+.65*height
    half = max(width*.5, (shoulder[2]-shoulder[0])*.36) if shoulder else width*.85
    # Location estimates within the silhouette. A binary matte cannot distinguish a hat from hair.
    labels[mask & (y >= chin) & (y <= bottom+2*height)] = 7
    labels[mask & (y > bottom) & (y <= bottom+2*height) & (dx < half)] = 6
    labels[mask & (y >= chin) & (y <= bottom)] = 5
    labels[mask & (y >= chin) & (y < chin+.30*height) & (dx < width*.30)] = 4
    head = mask & (x >= left) & (x < right) & (y >= top) & (y < chin)
    labels[head] = 1
    if zone is not None:
        labels[head & (y < zone[1])] = 2
        labels[head & (y >= zone[1]) & (dx < width*.38)] = 3
    return labels


def report(title, labels):
    def alpha(key):
        with Image.open(io.BytesIO(base64.b64decode(title[key]))) as image:
            return (np.asarray(image.getchannel('A').resize(labels.shape[::-1])) > 128).astype(float)
    back = alpha('png')
    all_ink = alpha('allPng') if title.get('allPng') else back
    hidden = (labels > 0)*np.minimum(all_ink, back)
    words = []
    for run in title.get('runs', []):
        b = run['box']
        h,w = labels.shape
        xs = slice(max(0,int(b['x']*w/1080)), max(0,int(np.ceil((b['x']+b['w'])*w/1080))))
        ys = slice(max(0,int(b['y']*h/1920)), max(0,int(np.ceil((b['y']+b['h'])*h/1920))))
        ink, cover, parts = all_ink[ys,xs], hidden[ys,xs], labels[ys,xs]
        total = ink.sum()
        if not total:
            continue
        def shares(plane):
            return {name:round(float(v/total),4) for i,name in enumerate(PARTS) if i and (v:=plane[parts==i].sum())}
        words.append(dict(word=run['w'], hidden=round(float(cover.sum()/total),4),
                          coveredBy=shares(cover), inFrontOf=shares(ink-cover)))
    return dict(start=title['start'],text=title['text'],words=words,
                overlap=bool(np.any((back>.5) & (labels>=1) & (labels<=3))))
