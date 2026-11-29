// kinetic.ts - group-field geometry plus the CPU mirror of the shader's kinetic grid (`mapAxis`).
//
// The size modulation (T44/T46) warps the grid: the cells shrink and grow while the frame stays. The shader
// maps a screen grid coordinate `cu` to a warped cell coordinate `c = mapAxis(cu)`; the pointer must do
// the same, or a click lands on a cell the user is not looking at. This file copies the shader maths;
// `kinetic.test.ts` pins the parts that can be checked on their own, and the CDP probe checks the result
// against the drawn frame.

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

/** x (grid coordinate, 0..n) -> warped cell coordinate. Same loop as the shader's `mapAxis`. */
export const mapAxis = (x: number, n: number, amountAt: (k: number, f: KineticField) => number, salt: number, f: KineticField): number => {
  const N = 16
  const A: number[] = []
  for (let k = 0; k < N; k++) A.push(amountAt(k, f) * jit(k, salt, f))
  let sum = 0, amin = 1, amax = 0
  for (let k = 0; k < N; k++) {
    const valid = k <= n - 1
    sum += valid ? A[k] : 0
    const a = valid ? A[k] : 1
    amin = Math.min(amin, a)
    amax = Math.max(amax, a)
  }
  const mean = sum / Math.max(n, 1)
  const dev = Math.max(amax - mean, mean - amin, 0.001)
  const gain = Math.min(2.6, 0.8 / dev)
  let P = 0, idx = 0, u = 0
  for (let k = 0; k < N; k++) {
    const w = 1 + gain * (mean - A[k])
    if (k <= n - 1 && x >= P && x < P + w) { idx = k; u = (x - P) / w }
    P += w
  }
  return idx + Math.min(Math.max(u, 0), 0.999)
}

/** The cell the pointer is over, following the same warp the shader draws. */
export const kineticCell = (x: number, n: number, axis: 'col' | 'row', f: KineticField): number =>
  Math.floor(mapAxis(x, n, axis === 'col' ? amountCol : amountRow, axis === 'col' ? 0 : 37.3, f))
