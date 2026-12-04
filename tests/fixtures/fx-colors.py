# Draws effects of a plan on a plain grey frame, with no video and nobody in it, and prints the colors with a hue in them:
#   python fx-colors.py <effects folder> <plan.json> [size in pixels they have to cover, 200]
import colorsys, json, sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import numpy as np
import fx_runner
plan = json.load(open(sys.argv[2], encoding='utf-8')); g = fx_runner.load(plan); W, H, seen = 540, 960, {}
for d in plan['effects']:
    c, e = g['Ctx'](), g['Fx'](dict(d, start=0, end=3), 24)
    c.W, c.H, c.t, c.fps, c.lt, c.drop = W, H, 1.6, 24, 1.6, 0
    c.img, c.m, c.fx, c.fy, c.fw = np.full((H, W, 3), 0.5, np.float32), np.zeros((H, W), np.float32), W / 2, H * 0.4, W * 0.18
    g['EFFECTS'][d['fx']][0](c, e)
    px = (np.clip(c.img, 0, 1) * 255).astype(int).reshape(-1, 3); px = px[px.max(1) - px.min(1) > 110]
    for p in (px // 8 * 8 + 4).tolist(): seen[tuple(p)] = seen.get(tuple(p), 0) + 1
size = int(sys.argv[3]) if len(sys.argv) > 3 else 200
print(json.dumps(sorted({round(colorsys.rgb_to_hsv(*[x / 255 for x in p])[0] * 360) // 12 * 12 for p, n in seen.items() if n > size})))
