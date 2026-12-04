// motion-match/png: a tiny RGB raster, a 5x7 text face and a PNG writer, so contact sheets need no Python, no browser
// and no npm packages. Windows-safe: only node:zlib.
//
//   raster(w, h, [r, g, b])            -> { w, h, data: Uint8Array(w*h*3) } filled with one color
//   fillRect(img, x, y, w, h, color)   draw a filled rectangle (clipped)
//   strokeRect(img, x, y, w, h, color) a one pixel outline (clipped)
//   blit(dst, src, x, y)               copy src onto dst at x, y (clipped)
//   drawText(img, x, y, text, color, scale = 2)  upper-case letters, digits and # . % : - + / ( ) , space
//   encodePng(img)                     -> Buffer (a valid 8-bit RGB PNG)
import { deflateSync } from 'node:zlib';

export const raster = (w, h, c = [0, 0, 0]) => { const data = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) data.set(c, i * 3); return { w, h, data }; };
export function fillRect(img, x, y, w, h, c) {
  for (let j = Math.max(0, y | 0); j < Math.min(img.h, (y + h) | 0); j++) for (let i = Math.max(0, x | 0); i < Math.min(img.w, (x + w) | 0); i++) img.data.set(c, (j * img.w + i) * 3);
}
export function strokeRect(img, x, y, w, h, c) { fillRect(img, x, y, w, 1, c); fillRect(img, x, y + h - 1, w, 1, c); fillRect(img, x, y, 1, h, c); fillRect(img, x + w - 1, y, 1, h, c); }
export function blit(dst, src, x, y) {
  for (let j = 0; j < src.h; j++) { const dy = y + j; if (dy < 0 || dy >= dst.h) continue; for (let i = 0; i < src.w; i++) { const dx = x + i; if (dx < 0 || dx >= dst.w) continue; const s = (j * src.w + i) * 3, d = (dy * dst.w + dx) * 3; dst.data[d] = src.data[s]; dst.data[d + 1] = src.data[s + 1]; dst.data[d + 2] = src.data[s + 2]; } }
}

// 5 wide, 7 tall, one string per glyph: rows joined by "/"
const G = {
  A: '.###./#...#/#...#/#####/#...#/#...#/#...#', B: '####./#...#/#...#/####./#...#/#...#/####.', C: '.###./#...#/#..../#..../#..../#...#/.###.',
  D: '####./#...#/#...#/#...#/#...#/#...#/####.', E: '#####/#..../#..../####./#..../#..../#####', F: '#####/#..../#..../####./#..../#..../#....',
  G: '.###./#...#/#..../#.###/#...#/#...#/.###.', H: '#...#/#...#/#...#/#####/#...#/#...#/#...#', I: '.###./..#../..#../..#../..#../..#../.###.',
  J: '..###/...#./...#./...#./...#./#..#./.##..', K: '#...#/#..#./#.#../##.../#.#../#..#./#...#', L: '#..../#..../#..../#..../#..../#..../#####',
  M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#', N: '#...#/##..#/#.#.#/#..##/#...#/#...#/#...#', O: '.###./#...#/#...#/#...#/#...#/#...#/.###.',
  P: '####./#...#/#...#/####./#..../#..../#....', Q: '.###./#...#/#...#/#...#/#.#.#/#..#./.##.#', R: '####./#...#/#...#/####./#.#../#..#./#...#',
  S: '.####/#..../#..../.###./....#/....#/####.', T: '#####/..#../..#../..#../..#../..#../..#..', U: '#...#/#...#/#...#/#...#/#...#/#...#/.###.',
  V: '#...#/#...#/#...#/#...#/#...#/.#.#./..#..', W: '#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#', X: '#...#/#...#/.#.#./..#../.#.#./#...#/#...#',
  Y: '#...#/#...#/.#.#./..#../..#../..#../..#..', Z: '#####/....#/...#./..#../.#.../#..../#####',
  0: '.###./#...#/#..##/#.#.#/##..#/#...#/.###.', 1: '..#../.##../..#../..#../..#../..#../.###.', 2: '.###./#...#/....#/...#./..#../.#.../#####',
  3: '####./....#/....#/.###./....#/....#/####.', 4: '#...#/#...#/#...#/#####/....#/....#/....#', 5: '#####/#..../####./....#/....#/#...#/.###.',
  6: '.###./#..../#..../####./#...#/#...#/.###.', 7: '#####/....#/...#./..#../.#.../.#.../.#...', 8: '.###./#...#/#...#/.###./#...#/#...#/.###.',
  9: '.###./#...#/#...#/.####/....#/....#/.###.',
  '#': '.#.#./#####/.#.#./.#.#./.#.#./#####/.#.#.', '.': '...../...../...../...../...../.##../.##..', '%': '##..#/##..#/...#./..#../.#.../#..##/#..##',
  ':': '...../.##../.##../...../.##../.##../...../', '-': '...../...../...../#####/...../...../.....', '+': '...../..#../..#../#####/..#../..#../.....',
  '/': '....#/....#/...#./..#../.#.../#..../#....', '(': '...#./..#../.#.../.#.../.#.../..#../...#.', ')': '.#.../..#../...#./...#./...#./..#../.#...',
  ',': '...../...../...../...../.##../..#../.#...', ' ': '...../...../...../...../...../...../.....',
};
export const textWidth = (t, scale = 2) => String(t).length * 6 * scale;
export function drawText(img, x, y, text, c, scale = 2) {
  let cx = x;
  for (const ch of String(text).toUpperCase()) {
    const rows = (G[ch] || G[' ']).split('/');
    for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) if (rows[j][i] === '#') fillRect(img, cx + i * scale, y + j * scale, scale, scale, c);
    cx += 6 * scale;
  }
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length), t = Buffer.from(type, 'ascii');
  out.writeUInt32BE(data.length, 0); t.copy(out, 4); Buffer.from(data).copy(out, 8); out.writeUInt32BE(crc32(Buffer.concat([t, Buffer.from(data)])), 8 + data.length); return out;
}
export function encodePng(img) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(img.w, 0); ihdr.writeUInt32BE(img.h, 4); ihdr[8] = 8; ihdr[9] = 2; // 8 bit, truecolor
  const raw = Buffer.alloc((img.w * 3 + 1) * img.h);
  for (let j = 0; j < img.h; j++) { raw[j * (img.w * 3 + 1)] = 0; Buffer.from(img.data.buffer, img.data.byteOffset + j * img.w * 3, img.w * 3).copy(raw, j * (img.w * 3 + 1) + 1); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
