// A contact sheet keeps each still's shape. Every tile was drawn 9:16, so the 960x540 stills of a 16:9 board (and the frames of a 16:9 render)
// came out stretched tall on the sheets the agent reads. The tile now takes the first still's shape and fits each still whole, centered.
// Needs a Python with Pillow. Run: node --test test/sheet-tiles-keep-aspect.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), PIL = [process.env.PYTHON, 'py', 'python3', 'python'].filter(Boolean).find(p => spawnSync(p, ['-c', 'from PIL import Image']).status === 0);
const skip = PIL ? false : 'this needs a Python with Pillow';
const py = code => { const r = spawnSync(PIL, ['-c', code], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };

// one sheet of solid red stills of the given sizes, tile 300 wide; answers the sheet's size and, per tile, the color at its middle and at its left edge
function sheet(sizes) {
  const dir = mkdtempSync(join(tmpdir(), 'sheet-aspect-')), p = s => JSON.stringify(s.replaceAll('\\', '/'));
  try {
    const items = sizes.map(([w, h], i) => { const src = join(dir, `s${i}.png`); py(`from PIL import Image; Image.new("RGB", (${w}, ${h}), (255, 0, 0)).save(${p(src)})`); return { src, caption: `card ${i + 1}` }; });
    writeFileSync(join(dir, 'plan.json'), JSON.stringify({ outDir: dir, sheets: [{ id: 'out', cols: sizes.length, tile_w: 300, gap: 14, pad: 28, items }] }));
    const r = spawnSync(PIL, [join(ROOT, 'kit', 'sheets.py'), join(dir, 'plan.json')], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
    // pad 28 and no title: the pictures start at y 28; tile i starts at x 28 + i * 314; the picture height is what the sheet's height leaves
    return JSON.parse(py(`from PIL import Image; import json; im = Image.open(${p(join(dir, 'out.jpg'))}).convert("RGB"); W, H = im.size; ph = H - 28 - 14 - 52 - 28
print(json.dumps({"w": W, "h": H, "pic": ph, "tiles": [{"mid": im.getpixel((28 + i * 314 + 150, 28 + ph // 2)), "edge": im.getpixel((28 + i * 314 + 3, 28 + ph // 2))} for i in range(${sizes.length})]}))`));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const red = c => c[0] > 200 && c[1] < 60 && c[2] < 60;

test('a 16:9 still gets a 16:9 tile, not a 9:16 one', { skip }, () => {
  const s = sheet([[960, 540]]);
  assert.equal(s.pic, 169, `picture height ${s.pic} for a 300 wide tile (9:16 would be 533)`);
  assert.ok(red(s.tiles[0].mid) && red(s.tiles[0].edge), 'the still fills its tile');
});

test('a 9:16 still gets the same tile as before', { skip }, () => {
  assert.equal(sheet([[1080, 1920]]).pic, 533);
});

test('a still of another shape than the first is fitted whole, not stretched', { skip }, () => {
  const s = sheet([[960, 540], [1080, 1920]]);
  assert.equal(s.pic, 169);
  assert.ok(red(s.tiles[1].mid), 'the tall still is there, in the middle of its tile');
  assert.ok(!red(s.tiles[1].edge), `the tall still is not stretched to the tile's edges (edge ${s.tiles[1].edge})`);
});
