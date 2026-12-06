// A synthetic voice for the word-timing tests: tone bursts at known times, written as a 16-bit mono WAV at 32 kHz (no recording of anyone).
// In:  the file to write, and the bursts [[start, end, level in dBFS]] (a 220 Hz tone with 5 ms ramps; between them, digital silence)
// Out: the file
import { writeFileSync } from 'fs';
export function toneWav(file, bursts, seconds) {
  const sr = 32000, n = Math.round(seconds * sr), data = Buffer.alloc(n * 2), ramp = 0.005 * sr;
  for (const [a, b, db = -12] of bursts) { const i0 = Math.round(a * sr), i1 = Math.round(b * sr), amp = 32767 * 10 ** (db / 20);
    for (let i = i0; i < i1 && i < n; i++) { const g = Math.min(1, (i - i0) / ramp, (i1 - i) / ramp); data.writeInt16LE(Math.round(amp * g * Math.sin((2 * Math.PI * 220 * i) / sr)), i * 2); } }
  const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([h, data])); return file;
}
