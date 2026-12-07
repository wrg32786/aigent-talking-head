"""Encode caption ink on a bright card and check the decoded contrast and visibility.
In: a relative path to the Studio kit and a backing color selected by its renderer.
Out: assertions for a readable hold and an absent final word.
"""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2
import numpy as np

sys.path.insert(0, str(Path(sys.argv[1]).resolve()))
from encoded_captions import CaptionFrames
from judge_frames import word

cv2.setNumThreads(1)
with TemporaryDirectory() as scratch:
    file = str(Path(scratch) / 'caption.mp4')
    video = cv2.VideoWriter(file, cv2.VideoWriter_fourcc(*'mp4v'), 24, (540, 960))
    assert video.isOpened()
    run = dict(a=0, b=9, color='#ffffff', box=[180/540, 450/960, 90/540, 28/960])
    ground = 0 if sys.argv[2] == 'black' else 255
    for n in range(9):
        picture = np.full((960, 540, 3), 255, np.uint8)
        cv2.rectangle(picture, (177, 447), (273, 481), (ground,)*3, -1)
        if n < 8:
            cv2.putText(picture, 'Map', (181, 470), cv2.FONT_HERSHEY_SIMPLEX,
                        .95, (255, 255, 255), 2, cv2.LINE_AA)
        video.write(picture)
    video.release()
    frames = CaptionFrames([dict(w='Map', role='caption', runs=[run])], .06, [(0, 9)])
    capture = cv2.VideoCapture(file)
    for n in range(9):
        ok, image = capture.read()
        assert ok
        frames.observe(n, image, word)
        if n == 7:
            assert frames.contrast[0] >= 4.5
    capture.release()
    assert frames.visible == [[[0, 8]]] and frames.contrast[0] == 0
