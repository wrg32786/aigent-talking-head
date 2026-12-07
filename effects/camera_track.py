"""Record the camera transform actually applied by each effect.
In: the runner's shared camera function and its per-frame tracking context.
Out: sparse frame-indexed scale and translation, in fractions of the picture.
"""


def record(engine):
    camera = engine['camera']
    track = {'fps': 24, 'frames': {}}

    def observed(c, *args, **kwargs):
        x, y, width = c.fx, c.fy, c.fw
        camera(c, *args, **kwargs)
        scale = c.fw / width
        if scale == 1:
            return
        frame = round(c.t * c.fps)
        a, dx, dy = track['frames'].get(frame, (1, 0, 0))
        track['fps'] = c.fps
        track['frames'][frame] = [float(a * scale), float(dx * scale + (c.fx - x * scale) / c.W),
                                  float(dy * scale + (c.fy - y * scale) / c.H)]

    engine['camera'] = observed
    return track
