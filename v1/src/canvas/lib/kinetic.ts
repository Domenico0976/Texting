// kinetic.ts - CPU authority for the 64-cell kinetic map.
//
// The size modulation warps the grid while the frame stays. `mapAxis` computes the full 64-entry map,
// `updateKineticMap` bakes it into a 64x1 float texture, and the shader/pointer both sample that LUT.
// This keeps the fragment cost constant and gives CPU/GPU parity one shared source of truth.

export type KineticMap = { data: Float32Array; size: number }

export type KineticField = {
  /** amplitude of the shape field (Dancing and/or the size) */
  shapeAmt: number
  /** Dancing level for the selected cell */
  level: number
  /** 1 when a cell is selected, 0 otherwise */
  selectedOn: number
  selected: { x: number; y: number }
  radiusCells: number
  scatter: number
  roamSeed: number
  roamPhase: number
  shapePhase: number
}

export const emptyField = (): KineticField => ({
  shapeAmt: 0, level: 0, selectedOn: 0, selected: { x: 0, y: 0 }, radiusCells: 1.5, scatter: 0, roamSeed: 0, roamPhase: 0, shapePhase: 0,
})

/** T46: one bump for the picked Cells group, centred on its centroid. */
export const groupCenter = (cells: readonly { x: number; y: number }[]): { x: number; y: number } | null => {
  const valid = cells.filter(c => Number.isFinite(c.x) && Number.isFinite(c.y))
  if (!valid.length) return null
  const sum = valid.reduce((acc, c) => ({ x: acc.x + c.x, y: acc.y + c.y }), { x: 0, y: 0 })
  return { x: sum.x / valid.length, y: sum.y / valid.length }
}

/** The derived radius covers the farthest picked cell while preserving the single-cell T45 radius. */
export const groupRadius = (cells: readonly { x: number; y: number }[], center: { x: number; y: number }, baseRadius: number): number => {
  const base = Number.isFinite(baseRadius) ? Math.max(0.25, baseRadius) : 1.5
  let farthest = 0
  for (const cell of cells) {
    if (!Number.isFinite(cell.x) || !Number.isFinite(cell.y)) continue
    farthest = Math.max(farthest, Math.hypot(cell.x - center.x, cell.y - center.y))
  }
  return Math.max(base, farthest * 1.75 + 0.5)
}

const fract = (v: number) => v - Math.floor(v)
const hashk = (k: number, seed: number) => fract(Math.sin((k + seed) * 12.9898) * 43758.5453)
const roamAt = (k: number, seed: number, phase: number) => 0.4 + 0.6 * (Math.sin(phase + hashk(k, seed) * 6.2831) * 0.5 + 0.5)
const shapeAt = (k: number, f: KineticField) => {
  const wave = Math.sin(k * 2.1 + f.shapePhase + hashk(k, f.roamSeed) * 2.0) * 0.5 + 0.5
  return f.shapeAmt * (wave * 0.7 + 0.15) * roamAt(k, f.roamSeed, f.roamPhase)
}
const selectedAt = (d: number, f: KineticField) => {
  if (!f.selectedOn) return 0
  const sigma = Math.max(f.radiusCells, 0.25) * 0.5
  return f.level * Math.exp((d * d) / (sigma * sigma * -2))
}
export const amountCol = (k: number, f: KineticField) => {
  const c0 = selectedAt(k - f.selected.x, f) * roamAt(k, f.roamSeed, f.roamPhase)
  return c0 + shapeAt(k, f) * (1 - c0)
}
export const amountRow = (k: number, f: KineticField) => {
  const c0 = selectedAt(k - f.selected.y, f) * roamAt(k + 11.7, f.roamSeed, f.roamPhase)
  return c0 + shapeAt(k + 7.3, f) * (1 - c0)
}
const jit = (k: number, salt: number, f: KineticField) =>
  1 + f.scatter * (fract(Math.sin(k + salt + f.roamSeed * 13.7) * 12.9898) * 43758.5453 - 0.5)

/** x (grid coordinate, 0..n) -> warped cell coordinate, bounded to the 64-cell renderer. */
export const mapAxis = (x: number, n: number, amountAt: (k: number, f: KineticField) => number, salt: number, f: KineticField): number => {  const count = Math.max(1, Math.min(64, Math.floor(Number.isFinite(n) ? n : 1)))
  const A: number[] = []
  for (let k = 0; k < 64; k++) {
    const value = amountAt(k, f) * jit(k, salt, f)
    A.push(Number.isFinite(value) ? value : 0)
  }
  let sum = 0, amin = 1, amax = 0
  for (let k = 0; k < 64; k++) {
    const valid = k <= count - 1
    sum += valid ? A[k] : 0
    const a = valid ? A[k] : 1
    amin = Math.min(amin, a)
    amax = Math.max(amax, a)
  }
  const mean = sum / count
  const dev = Math.max(amax - mean, mean - amin, 0.001)
  const gain = Math.min(2.6, 0.8 / dev)
  let P = 0, idx = 0, u = 0
  for (let k = 0; k < 64; k++) {
    const w = 1 + gain * (mean - A[k])
    if (k <= count - 1 && x >= P && x < P + w) { idx = k; u = (x - P) / w }
    P += w
  }
  return idx + Math.min(Math.max(u, 0), 0.999)
}

export const createKineticMap = (size = 64): KineticMap => {
  const count = Math.max(1, Math.min(64, Math.floor(Number.isFinite(size) ? size : 64)))
  return { data: new Float32Array(count * 4), size: count }
}

/** Bake the 64-axis map once per frame so the fragment shader only samples two floats.
 * Edge-inclusive LUT: texel i stores F(i/(size-1)), so the frame samples exactly
 * (no half-texel inset, no frozen band at the rim — ink tangents stay crisp). */
export const updateKineticMap = (map: KineticMap, cols: number, rows: number, f: KineticField): void => {
  const n = Math.max(1, Math.min(64, Math.floor(cols))), m = Math.max(1, Math.min(64, Math.floor(rows)))
  for (let k = 0; k < map.size; k++) {
    const u = map.size > 1 ? k / (map.size - 1) : 0
    const o = k * 4
    map.data[o] = (u <= 0 ? 0 : u >= 1 ? n : mapAxis(Math.min(u * n, n - 1e-4), n, amountCol, 0, f)) / n
    map.data[o + 1] = (u <= 0 ? 0 : u >= 1 ? m : mapAxis(Math.min(u * m, m - 1e-4), m, amountRow, 37.3, f)) / m
    map.data[o + 2] = 0; map.data[o + 3] = 1
  }
}

export const sampleKineticMap = (map: KineticMap, cols: number, rows: number, x: number, y: number): { x: number; y: number } => {
  const sample = (value: number, extent: number, channel: number) => {
    const u = Math.max(0, Math.min(1, value / Math.max(1, extent)))
    const tex = u * (Math.max(1, map.size) - 1)
    const i0 = Math.max(0, Math.min(map.size - 1, Math.floor(tex)))
    const i1 = Math.min(map.size - 1, i0 + 1)
    const t = Math.max(0, Math.min(1, tex - i0))
    const a = map.data[i0 * 4 + channel], b = map.data[i1 * 4 + channel]
    return (a + (b - a) * t) * Math.max(1, extent)
  }
  return { x: sample(x, cols, 0), y: sample(y, rows, 1) }
}

/** Final field coordinate after the axis warp and the shader's intra-cell wobble. */
export const kineticPoint = (
  x: number,
  y: number,
  cols: number,
  rows: number,
  f: KineticField,
  grainAmt = 0,
  map?: KineticMap,
): { x: number; y: number } => {
  const mapped = map ? sampleKineticMap(map, cols, rows, x, y) : null
  const cx = mapped?.x ?? mapAxis(x, cols, amountCol, 0, f)
  const cy = mapped?.y ?? mapAxis(y, rows, amountRow, 37.3, f)
  const ix = Math.floor(cx), iy = Math.floor(cy)
  const fx = cx - ix, fy = cy - iy
  const amp = f.scatter * Math.abs(Number.isFinite(grainAmt) ? grainAmt : 0) * 0.12
  if (amp <= 0.00001) return { x: cx, y: cy }
  const hash = (salt: number) => fract(Math.sin(ix * 12.9898 + iy * 78.233 + salt + f.roamSeed * 13.7) * 43758.5453)
  const wx = (hash(0) - 0.5) * 2, wy = (hash(19.3) - 0.5) * 2
  return {
    x: ix + fx + wx * Math.sin(fx * Math.PI) * amp,
    y: iy + fy + wy * Math.sin(fy * Math.PI) * amp,
  }
}

/** The cell the pointer is over, following the same warp the shader draws. */
export const kineticCell = (x: number, n: number, axis: 'col' | 'row', f: KineticField): number =>
  Math.floor(mapAxis(x, n, axis === 'col' ? amountCol : amountRow, axis === 'col' ? 0 : 37.3, f))
