// A logo on a tile is always seen. In Loop 4d the Wavelink logo from its own site was a white word mark on a clear ground: the app label laid
// it on a white tile and blew it up to fill the square, so the sticker was an empty white square. Here a logo is measured where it is drawn
// (in the overlay's page: how much of it is ink, how light each part of the ink is, how wide it is) and then:
// - a picture that fills its square with its own ground (an app icon) fills the tile, as before;
// - a mark on a clear ground sits whole inside the tile, on the tile color most of its ink stands out from (contrast 3:1 or more, the
//   WCAG line for graphics): white, or dark for a light mark;
// - a mark that would be empty there, the color of every tile, or too small to read (a long word mark in a square) is not drawn. The
//   sticker leaves its tile out and keeps its name. Square marks: kit/logo-fetch.mjs, simple-icons (CC0) or the site's own icon.
// Looked at first (2026-12-05): simple-icons (CC0, brand marks as square SVGs: Claude is in it, Wavelink is not), the site's favicon and
// touch icon (fetch_logo lists them), WCAG 2.2 non-text contrast (3:1). No library decides how a logo sits on a tile, so this is that rule.
// In: the picture (an Image in the page, or its pixels in a test) and the size of the tile; tiles: the colors the graphic can draw under it
// Out: measure() and measureData(), what the picture is; fit(), { show, tile, cover, box: [x, y, w, h] in the tile, contrast, why }
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.LogoTile = make(); })(this, () => {
  // pad: the room round a mark, as a share of the tile. small: the least height (or width) of a mark that can be read, as a share of the
  // tile. contrast: against its tile. seen: the share of the ink that has it. icon: a picture this full and this square is an app icon
  const LIMIT = { pad: 0.16, small: 0.2, contrast: 3, seen: 0.5, icon: 0.9, square: [0.8, 1.25], empty: 0.01 }, TILES = ['#ffffff', '#141414'];
  const lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), lumOf = (r, g, b) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
  const hexLum = h => lumOf(...[1, 3, 5].map(i => parseInt(String(h).slice(i, i + 2), 16))), ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  // the pixels of a picture (RGBA, w x h, as getImageData gives them) and the size it really has
  function measureData(data, w, h, natW = w, natH = h) {
    const lums = []; let n = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (data[i + 3] < 128) continue; n++; lums.push(lumOf(data[i], data[i + 1], data[i + 2])); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const ink = [(x0 / w), (y0 / h), (x1 - x0 + 1) / w, (y1 - y0 + 1) / h];
    return { ink, opaque: n / Math.max(1, w * h), lums, w: natW, h: natH, aspect: natW / Math.max(1, natH) };
  }
  const seen = new WeakMap();
  // in the page: the picture drawn small on a canvas of its own. null when it cannot be read (a picture from another place)
  function measure(img) {
    if (seen.has(img)) return seen.get(img);
    let m = null; try { const W = img.naturalWidth, H = img.naturalHeight, k = 96 / Math.max(W, H), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k)), c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h); m = measureData(x.getImageData(0, 0, w, h).data, w, h, W, H); } catch { m = null; }
    seen.set(img, m); return m;
  }
  // how the picture sits on a tile of size S
  function fit(m, S, tiles = TILES, minSide = LIMIT.small) {
    const whole = a => { const inner = S * (1 - 2 * LIMIT.pad), bw = a >= 1 ? inner : inner * a, bh = a >= 1 ? inner / a : inner; return [(S - bw) / 2, (S - bh) / 2, bw, bh]; };
    if (!m) return { show: true, tile: tiles[0], cover: false, box: whole(1), why: 'not measured' };
    if (!m.lums.length) return { show: false, why: 'the picture has nothing on it' };
    if (m.opaque >= LIMIT.icon && m.aspect >= LIMIT.square[0] && m.aspect <= LIMIT.square[1]) { const k = Math.max(S / m.w, S / m.h); return { show: true, tile: tiles[0], cover: true, box: [(S - m.w * k) / 2, (S - m.h * k) / 2, m.w * k, m.h * k] }; }
    const on = tiles.map(t => { const L = hexLum(t); return { t, share: m.lums.filter(l => ratio(l, L) >= LIMIT.contrast).length / Math.max(1, m.lums.length) }; }).sort((a, b) => b.share - a.share)[0];
    if (on.share < LIMIT.seen) return { show: false, why: 'the logo has the color of its tile', contrast: +on.share.toFixed(2) };
    const [x, y, w, h] = m.ink && Math.min(m.ink[2], m.ink[3]) < 0.7 ? m.ink : [0, 0, 1, 1];
    const box = whole(m.aspect * w / h); if (Math.min(box[2], box[3]) < minSide * S) return { show: false, why: box[2] > box[3] ? 'a word mark too wide to read on a tile' : 'a mark too tall to read on a tile' };
    return { show: true, tile: on.t, cover: false, box: [box[0] - x * box[2] / w, box[1] - y * box[3] / h, box[2] / w, box[3] / h], contrast: +on.share.toFixed(2) };
  }
  function drawPlate(ctx, img, size, plate) {
    const layout = fit(measure(img), size, plate ? [plate, ...TILES] : TILES, 0);
    if (!layout.show) return;
    ctx.save();
    ctx.translate(-size / 2, -size / 2);
    const radius = size * .22;
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, radius);
    ctx.fillStyle = layout.tile;
    ctx.shadowColor = 'rgba(0,0,0,.38)';
    ctx.shadowBlur = size * .085;
    ctx.shadowOffsetY = size * .045;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.clip();
    ctx.drawImage(img, ...layout.box);
    const light = ctx.createLinearGradient(0, 0, size * .7, size);
    light.addColorStop(0, 'rgba(255,255,255,.38)');
    light.addColorStop(.38, 'rgba(255,255,255,.02)');
    light.addColorStop(.85, 'rgba(0,0,0,.04)');
    light.addColorStop(1, 'rgba(0,0,0,.32)');
    ctx.fillStyle = light;
    ctx.fill();
    ctx.lineWidth = size * .024;
    ctx.strokeStyle = light;
    ctx.stroke();
    ctx.restore();
  }
  return { drawPlate, LIMIT, TILES, measureData, measure, fit };
});
