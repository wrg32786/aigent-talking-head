"""Check the ground and the picture immediately around caption ink on an encoded frame.
In: decoded BGR frame, the source panel bounds and visible caption boxes in frame shares.
Out: bottom-region texture variance and whether caption ink is over sharp footage.
"""
import cv2
import numpy as np


def measure(image, rect, boxes):
    # Compare at a fixed viewing width across preview and export resolutions.
    height = round(image.shape[0]*360/image.shape[1])
    gray = cv2.resize(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY), (360, height),
                      interpolation=cv2.INTER_AREA)
    lap = cv2.Laplacian(gray, cv2.CV_32F)
    mask = np.ones(gray.shape, bool)
    surroundings = np.zeros(gray.shape, bool)
    inside = True
    for x, y, w, h in boxes:
        inside &= x >= rect[0]-.001 and y >= rect[1]-.001 and x+w <= rect[2]+.001 and y+h <= rect[3]+.001
        l, t = max(0, int(x*360)-2), max(0, int(y*height)-2)
        r, b = int(np.ceil((x+w)*360))+2, int(np.ceil((y+h)*height))+2
        mask[t:b, l:r] = False
        surroundings[max(0,t-8):b+8, max(0,l-8):r+8] = True
    # Leave out letter edges. A single sharp seam or logo cannot carry the band.
    low = int(.7*height)
    cells = []
    for rows in np.array_split(np.arange(low,height),3):
        for cols in np.array_split(np.arange(360),5):
            tile=np.ix_(rows,cols)
            values=lap[tile][mask[tile]]
            if values.size:
                cells.append(values.var())
    variance=float(np.median(cells)) if cells else 0.
    nearby=lap[mask & surroundings]
    return {"texture": variance >= 8., "variance": round(variance,2),
            "caption": bool(inside and (not boxes or (nearby.size and nearby.var() >= 4.)))}
