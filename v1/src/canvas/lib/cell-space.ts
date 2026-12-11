// cell-space.ts - S2/spec 144: the extended cell domain.
//
// The visible grid is one R x C window. A cell keeps its identity in an extended domain: one full
// copy of the grid on every side (3R x 3C, periodic), so a movement can push ink out of the window
// without destroying the cell, and the same lattice can be addressed again when the ink rolls back.
// Coordinates are integers; the window is [0, cols) x [0, rows).

export type CellPoint = { x: number; y: number }

/** One copy per side: the extended domain is 3 x 3 windows. */
export const EXTENDED_COPIES = 1

const count = (value: number): number => Math.max(1, Math.floor(Number.isFinite(value) ? value : 1))
const mod = (value: number, n: number): number => ((value % n) + n) % n

/** Extent of the extended domain in cells, per axis. */
export const extendedExtent = (size: number): number => count(size) * (2 * EXTENDED_COPIES + 1)

/** Wrap a coordinate into the extended domain [-size, 2 * size). */
export const canonicalCell = (cell: CellPoint, cols: number, rows: number): CellPoint => ({
  x: mod(Math.floor(cell.x) + count(cols), extendedExtent(cols)) - count(cols),
  y: mod(Math.floor(cell.y) + count(rows), extendedExtent(rows)) - count(rows),
})

/** The window coordinate of a cell, or null when it sits in the apron (not in scene). */
export const windowCellOf = (cell: CellPoint, cols: number, rows: number): CellPoint | null => {
  const c = canonicalCell(cell, cols, rows)
  return c.x >= 0 && c.y >= 0 && c.x < count(cols) && c.y < count(rows) ? c : null
}

/** True when a (possibly fractional) cell overlaps the visible window. */
export const touchesWindow = (cell: CellPoint, cols: number, rows: number): boolean =>
  cell.x > -1 && cell.y > -1 && cell.x < count(cols) && cell.y < count(rows)

/** Shift a cell by whole grid steps in the extended domain. */
export const shiftCell = (cell: CellPoint, dx: number, dy: number, cols: number, rows: number): CellPoint =>
  canonicalCell({ x: cell.x + Math.trunc(dx), y: cell.y + Math.trunc(dy) }, cols, rows)

/** The movement one cell carries, already resolved (Inspector base + audio, per axis). */
export type MotionView = {
  dx: number
  dy: number
  /** the axis is owned by a Cells row: the element pan is cancelled there */
  maskX: boolean
  maskY: boolean
  /** the axis rolls in the extended domain instead of exiting */
  wrapX: boolean
  wrapY: boolean
}

export const NO_MOTION: MotionView = { dx: 0, dy: 0, maskX: false, maskY: false, wrapX: false, wrapY: false }

/**
 * S3: the one projection of a cell's motion into display coordinates.
 * - an owned axis uses the cell's own absolute offset and cancels the element pan;
 * - a free axis follows the element pan;
 * - an axis wraps only when its own edge mode (or the element's) says so.
 */
export const projectMotion = (
  point: CellPoint,
  motion: MotionView,
  pan: CellPoint,
  elementWrap: { x: boolean; y: boolean },
  cols: number,
  rows: number,
): CellPoint => {
  let x = motion.maskX ? point.x + motion.dx : point.x + (Number.isFinite(pan.x) ? pan.x : 0)
  let y = motion.maskY ? point.y + motion.dy : point.y + (Number.isFinite(pan.y) ? pan.y : 0)
  if (motion.maskX ? motion.wrapX : elementWrap.x) x = ((x % count(cols)) + count(cols)) % count(cols)
  if (motion.maskY ? motion.wrapY : elementWrap.y) y = ((y % count(rows)) + count(rows)) % count(rows)
  return { x, y }
}

/**
 * S3: where a displaced cell is packed on one axis.
 *
 * - no wrap: the cell stays at its index and the whole offset is a sample shift (it may exit);
 * - wrap (loop): the position is modular, so the cell is packed at the wrapped index and only the
 *   fraction stays a shift - the ink re-enters from the other side instead of being clipped.
 */
export const rollCell = (index: number, offset: number, wrap: boolean, extent: number): { index: number; shift: number } => {
  const at = Math.floor(Number.isFinite(index) ? index : 0)
  const off = Number.isFinite(offset) ? offset : 0
  if (!wrap) return { index: at, shift: off }
  const n = count(extent)
  const value = ((at + off) % n + n) % n
  const whole = Math.floor(value)
  return { index: whole, shift: value - whole }
}

/** The motion fields the roll reads: the packed index plus the Cells offset it carries. */
export type RollableCell = {
  x: number
  y: number
  offsetX?: number
  offsetY?: number
  offsetMaskX?: number
  offsetMaskY?: number
  offsetWrapX?: number
  offsetWrapY?: number
}

/**
 * S3: place one cell for packing. A looped Cells axis is relocated to its wrapped index with
 * only the fraction left as a sample shift; every other axis keeps the index and the full shift
 * (the cell may exit into the apron).
 */
export const placeRolledCell = <T extends RollableCell>(cell: T, cols: number, rows: number): { cell: T; rolledX: boolean; rolledY: boolean } => {
  let out: T = cell
  let rolledX = false, rolledY = false
  if (cell.offsetMaskX && cell.offsetWrapX) {
    const at = rollCell(cell.x, cell.offsetX ?? 0, true, cols)
    out = { ...out, x: at.index, offsetX: at.shift }
    rolledX = true
  }
  if (cell.offsetMaskY && cell.offsetWrapY) {
    const at = rollCell(cell.y, cell.offsetY ?? 0, true, rows)
    out = { ...out, y: at.index, offsetY: at.shift }
    rolledY = true
  }
  return { cell: out, rolledX, rolledY }
}
