// cell-travel.ts - grid-aware travel for a cell parameter.
//
// The range of an offset is not a percentage: it is how many cells the cell can travel from where it
// starts before leaving the grid, and what happens at the edge (stop, or loop like a pacman on the
// same row/column). This is the logic behind `range.derivedFrom: 'grid'` in React-to-opt.json.

export type Axis = 'x' | 'y'
export type EdgeMode = 'stop' | 'loop' | 'pingpong'

const clampInt = (v: number, lo: number, hi: number, fallback: number): number => {
  const n = Number.isFinite(Number(v)) ? Math.floor(Number(v)) : fallback
  return Math.min(hi, Math.max(lo, n))
}

/** Cells available from `index` in `direction` before the edge: right/down = count - 1 - index, left/up = index. */
export const cellsToEdge = (index: number, count: number, direction: 1 | -1): number => {
  const n = Math.max(0, Number.isFinite(Number(count)) ? Math.floor(Number(count)) : 0)
  if (n <= 1) return 0
  const i = clampInt(index, 0, n - 1, 0)
  return direction > 0 ? n - 1 - i : i
}

/** The range shown by the tool: 0 .. cellsToEdge. Derived from the grid, never typed by hand. */
export const travelRange = (index: number, count: number, direction: 1 | -1): [number, number] =>
  [0, cellsToEdge(index, count, direction)]

/** Wrap a cell index on the grid: -1 becomes count-1, count becomes 0. */
export const wrapIndex = (index: number, count: number): number => {
  const n = Math.max(1, Number.isFinite(Number(count)) ? Math.floor(Number(count)) : 1)
  const i = Number.isFinite(Number(index)) ? Math.floor(Number(index)) : 0
  return ((i % n) + n) % n
}

/**
 * Where the cell is after `travel` cells from `start`. `stop` clamps at the edge, `loop` wraps onto the
 * same row/column. Travel is clamped to the range the grid allows before the edge, so a value outside
 * the tool cannot push the cell off the grid.
 */
export const travelPosition = (
  start: number,
  travel: number,
  count: number,
  direction: 1 | -1,
  edge: EdgeMode,
): number => {
  const n = Math.max(1, Number.isFinite(Number(count)) ? Math.floor(Number(count)) : 1)
  const from = clampInt(start, 0, n - 1, 0)
  const t = Number.isFinite(Number(travel)) ? Math.max(0, Number(travel)) : 0
  // stop cannot pass the edge; loop keeps going and wraps, which is the whole point of the mode
  const step = edge === 'stop' ? Math.min(cellsToEdge(from, n, direction), t) : t
  const target = from + direction * step
  if (edge === 'stop') return Math.min(n - 1, Math.max(0, target))
  if (edge === 'pingpong') return pingPong(from, t, n, direction)
  return wrapIndex(target, n)
}

/** Bounce between the start and the edge, without leaving the grid. */
const pingPong = (from: number, travel: number, n: number, direction: 1 | -1): number => {
  const span = cellsToEdge(from, n, direction)
  if (span <= 0) return from
  const p = travel % (2 * span)
  const offset = p <= span ? p : 2 * span - p
  return clampInt(from + direction * offset, 0, n - 1, from)
}

/**
 * The displacement, in cells, produced by `steps` triggers on a movement with a range (the panel
 * value) — the trigger model: every hit advances one cell, the cell does not drift back to its home.
 * - `stop` ends at the range;
 * - `loop` ignores the range and keeps travelling: the position is modular on the grid (the shader
 *   reads it with `mod()`), the offset itself is never folded back, so no onset ever moves backwards;
 * - `pingpong` bounces inside the range: out, then back, then out again.
 */
export const stepOffset = (steps: number, range: number, count: number, edge: EdgeMode): number => {
  const n = Math.max(1, Number.isFinite(Number(count)) ? Math.floor(Number(count)) : 1)
  // the range is a ceiling in cells and can be fractional (a knob at 12.5% of 2 cells is 0.25):
  // the first step is a partial cell, not a full one
  const r = Math.max(0, Number.isFinite(Number(range)) ? Number(range) : 0)
  const s = Math.max(0, Number.isFinite(Number(steps)) ? Math.floor(Number(steps)) : 0)
  if (edge === 'loop') return s
  if (edge === 'stop') return Math.min(s, Math.min(r, n - 1))
  if (r <= 0) return 0
  const p = s % (2 * r)
  return p <= r ? p : 2 * r - p
}

/**
 * Keep a composed offset inside the edge range. `loop` has no ceiling: the shader wraps the source
 * position with `mod()`, so folding the value back here would animate the whole grid in reverse at
 * every turn. Per axis: an X loop must not lift the clamp on Y.
 */
export const clampTravel = (value: number, lo: number, hi: number, wrap: boolean): number =>
  wrap ? value : Math.min(hi, Math.max(lo, value))
