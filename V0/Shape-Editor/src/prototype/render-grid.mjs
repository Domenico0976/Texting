// render-grid.mjs — app CPU field -> SVG + PNG (come v0-bench demo/field.render.js).
// Layout = reference glyph come appare sullo stage (righe schermo, y giu).
import { defaultCellGlobals, packCellFrames, resolveCellFrames } from '../lib/cell-field.ts';
import { samplePackedCellField } from '../lib/field.ts';
import { writeFileSync } from 'node:fs';
import zlib from 'node:zlib';

const OUT = process.argv[2] || '../../output/stage-grid';
const COLS = 5, ROWS = 5, SUB = 24, CELL = 80, PAD = 30, GAP = 60;
// screen rows (y down) of the reference C, as on stage
const FILLS = [
  [1, 0], [2, 0], [3, 0],
  [0, 1], [4, 1],
  [0, 2], [4, 2],
  [0, 3], [1, 3], [2, 3], [3, 3],
  [0, 4],
];
const baseGlobals = (goop) => ({
  ...defaultCellGlobals(),
  size: 1, roundness: 1, aspect: 0, rotation: 0, opacity: 1, padding: 0,
  innerRadius: 0.5, goopDiameter: goop, goopForce: 1, goopDecay: 0.35, bridgePinch: 0.65,
});

function buildPanel(goop) {
  const globals = baseGlobals(goop);
  const seeds = FILLS.map(([x, r], i) => ({ id: i + 1, x, y: ROWS - 1 - r, fill: 1 }));
  const cells = resolveCellFrames({ globals, overrides: new Map(), audio: new Map(), cells: seeds });
  const packed = packCellFrames(cells, 8);
  const img = [];
  for (let r = 0; r < ROWS; r++) {
    for (let j = 0; j < SUB; j++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        for (let i = 0; i < SUB; i++) {
          const x = c + (i + 0.5) / SUB, y = (ROWS - 1 - r) + (SUB - 1 - j + 0.5) / SUB;
          const s = samplePackedCellField({ x, y, cols: COLS, rows: ROWS, packed, globals, goopHeight: 0 });
          row.push(s.distance < 0 ? 1 : 0);
        }
      }
      img.push(row);
    }
  }
  return img;
}

const panels = [
  { title: 'goop 0 (tuo preset)', goop: 0 },
  { title: 'goop 1 (fusione)', goop: 1 },
];
const W = PAD * 2 + (COLS * CELL) * panels.length + GAP * (panels.length - 1);
const H = 34 + PAD + ROWS * CELL;
const f = (n) => (Math.round(n * 100) / 100).toString();
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#e8e5e8"/>`;
const pngW = W, pngH = H;
const px = Buffer.alloc(pngW * pngH * 3, 232);
const setPx = (x, y, v) => { if (x < 0 || y < 0 || x >= pngW || y >= pngH) return; const o = (y * pngW + x) * 3; px[o] = px[o + 1] = px[o + 2] = v; };
panels.forEach((p, pi) => {
  const ox = PAD + pi * (COLS * CELL + GAP), oy = 34 + PAD;
  const img = buildPanel(p.goop);
  const w = img[0].length, h = img.length;
  svg += `<text x="${f(ox)}" y="22" font-size="13" font-family="monospace" fill="#333">${p.title}</text>`;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const ink = img[j][i] === 1;
    const X = ox + (i / w) * COLS * CELL, Y = oy + (j / h) * ROWS * CELL;
    if (ink) svg += `<rect x="${f(X)}" y="${f(Y)}" width="${f(COLS * CELL / w + 0.5)}" height="${f(ROWS * CELL / h + 0.5)}" fill="#111"/>`;
    const c = ink ? 17 : 232;
    const x0 = Math.floor(X), x1 = Math.floor(X + COLS * CELL / w + 0.5), y0 = Math.floor(Y), y1 = Math.floor(Y + ROWS * CELL / h + 0.5);
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) setPx(xx, yy, c);
  }
  for (let y = 0; y <= ROWS; y++) {
    const Y = oy + y * CELL;
    svg += `<line x1="${f(ox)}" y1="${f(Y)}" x2="${f(ox + COLS * CELL)}" y2="${f(Y)}" stroke="#202020" stroke-width="0.7" opacity="0.6"/>`;
    for (let xx = Math.floor(ox); xx <= ox + COLS * CELL; xx++) setPx(xx, Math.floor(Y), 60);
  }
  for (let x = 0; x <= COLS; x++) {
    const X = ox + x * CELL;
    svg += `<line x1="${f(X)}" y1="${f(oy)}" x2="${f(X)}" y2="${f(oy + ROWS * CELL)}" stroke="#202020" stroke-width="0.7" opacity="0.6"/>`;
    for (let yy = Math.floor(oy); yy <= oy + ROWS * CELL; yy++) setPx(Math.floor(X), yy, 60);
  }
});
svg += '</svg>';
writeFileSync(process.argv[2] + '.svg', svg);
// minimal PNG encoder (filter 0)
const table = new Int32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c; }
const crc = (b) => { let c = -1; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const cc = Buffer.alloc(4); cc.writeUInt32BE(crc(td)); return Buffer.concat([l, td, cc]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(pngW, 0); ihdr.writeUInt32BE(pngH, 4); ihdr[8] = 8; ihdr[9] = 2;
const rows = [];
for (let y = 0; y < pngH; y++) { const r = Buffer.alloc(1 + pngW * 3); r[0] = 0; px.copy(r, 1, y * pngW * 3, (y + 1) * pngW * 3); rows.push(r); }
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
writeFileSync(process.argv[2] + '.png', png);
console.log('wrote', process.argv[2] + '.svg', '+ .png', `${pngW}x${pngH}`);
