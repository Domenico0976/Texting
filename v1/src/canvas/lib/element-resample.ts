// element-resample.ts — T156, spec 141: the whole-shape ink protocol.
//
// Scale and rotation of the element are a per-cell resample of the ink cluster around its own
// anchor: each filled source cell lands on the grid cell its mapped centre falls into. The grid
// (fill / target / identity) is never touched — the scatter only states which cells the element
// displays and which source each display cell carries. The grid is the limit: targets outside it
// are dropped (the field's hard clip keeps the same rule on pixels).
//
// Conventions:
// - centres are in "centre coordinates": cell (x, y) has centre (x + 0.5, y + 0.5);
// - positive rotation is clockwise on screen (y points down);
// - a cell counts as ink when fill > 0 (the field still dims sub-0.5 fill; presence is what scatters).

export type InkCellLike = { id: number; x: number; y: number; fill: number }

export type InkBBox = { x0: number; x1: number; y0: number; y1: number }

const finite = (value: unknown, fallback: number): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

const isInk = (cell: InkCellLike): boolean => finite(cell.fill, 0) > 0.001

/** The filled bounding box, or null when nothing is drawn. */
export const inkBBox = (cells: readonly InkCellLike[]): InkBBox | null => {
  let box: InkBBox | null = null
  for (const cell of cells) {
    if (!isInk(cell)) continue
    if (!box) box = { x0: cell.x, x1: cell.x, y0: cell.y, y1: cell.y }
    else {
      box.x0 = Math.min(box.x0, cell.x)
      box.x1 = Math.max(box.x1, cell.x)
      box.y0 = Math.min(box.y0, cell.y)
      box.y1 = Math.max(box.y1, cell.y)
    }
  }
  return box
}

/**
 * The scale/rotation pivot: the centre of the ink bbox in centre coordinates. Recomputed live from
 * the base fill, so painting or erasing moves the pivot with the drawing. Empty grid -> grid centre.
 */
export const inkAnchor = (
  cells: readonly InkCellLike[],
  cols: number,
  rows: number,
): { x: number; y: number } => {
  const c = Math.max(1, finite(cols, 1))
  const r = Math.max(1, finite(rows, 1))
  const box = inkBBox(cells)
  if (!box) return { x: c / 2, y: r / 2 }
  return { x: (box.x0 + box.x1 + 1) / 2, y: (box.y0 + box.y1 + 1) / 2 }
}

/**
 * How far scale may grow before the bbox touches the grid border: per axis, the free space around
 * the anchor divided by the bbox half-extent. Always >= 1 (at 1 the bbox is exactly where it is).
 * Rotation can still clip earlier — the border clip is the hard limit either way.
 */
export const scaleCapFor = (
  anchor: { x: number; y: number },
  box: InkBBox,
  cols: number,
  rows: number,
): number => {
  const c = Math.max(1, finite(cols, 1))
  const r = Math.max(1, finite(rows, 1))
  const hx = Math.max((box.x1 - box.x0 + 1) / 2, 0.5)
  const hy = Math.max((box.y1 - box.y0 + 1) / 2, 0.5)
  const capX = Math.max(Math.min(anchor.x, c - anchor.x), 0) / hx
  const capY = Math.max(Math.min(anchor.y, r - anchor.y), 0) / hy
  return Math.max(1, Math.min(capX, capY))
}

export type ScatterTransform = {
  anchorX: number
  anchorY: number
  /** 0 collapses the whole cluster onto the anchor cell; 1 is identity; >1 spreads it out. */
  scale: number
  /** degrees, clockwise on screen */
  rotation: number
}

export type ScatteredCell<T extends InkCellLike> = T & {
  /** the source cell this display cell carries (the pointer edits the source, not the view) */
  fromX: number
  fromY: number
}

/** Shared forward map of a centre-relative point: rotate (clockwise on screen) then scale. */
const mapPoint = (
  relX: number,
  relY: number,
  cos: number,
  sin: number,
  scale: number,
): { x: number; y: number } => ({
  x: (relX * cos - relY * sin) * scale,
  y: (relX * sin + relY * cos) * scale,
})

/** T190: the unfloored display point of a source centre. The live pan and the marker indexes are
 * fractional, so the floor must happen once, after the pan, not twice. */
export const forwardInkPoint = (
  x: number,
  y: number,
  transform: ScatterTransform,
): { x: number; y: number } => {
  const scale = Math.max(0, finite(transform.scale, 1))
  const theta = finite(transform.rotation, 0) * Math.PI / 180
  const cos = Math.cos(theta), sin = Math.sin(theta)
  const mapped = mapPoint(x + 0.5 - finite(transform.anchorX, 0), y + 0.5 - finite(transform.anchorY, 0), cos, sin, scale)
  return { x: finite(transform.anchorX, 0) + mapped.x, y: finite(transform.anchorY, 0) + mapped.y }
}

/** The display cell a source cell lands on, floored (selection ring, probes). */
export const forwardInkCell = (
  x: number,
  y: number,
  transform: ScatterTransform,
): { x: number; y: number } => {
  const point = forwardInkPoint(x, y, transform)
  return { x: Math.floor(point.x), y: Math.floor(point.y) }
}

/**
 * The inverse question: which source centre would display at this display point? Used to edit empty
 * space (paint where nothing landed yet). At scale 0 every display point answers with the anchor.
 */export const inverseInkCentre = (
  displayX: number,
  displayY: number,
  transform: ScatterTransform,
): { x: number; y: number } => {
  const anchorX = finite(transform.anchorX, 0)
  const anchorY = finite(transform.anchorY, 0)
  const scale = Math.max(0, finite(transform.scale, 1))
  const theta = finite(transform.rotation, 0) * Math.PI / 180
  const cos = Math.cos(theta), sin = Math.sin(theta)
  const relX = displayX - anchorX, relY = displayY - anchorY
  const k = scale > 1e-6 ? 1 / scale : 0
  return {
    x: anchorX + (relX * cos + relY * sin) * k,
    y: anchorY + (relY * cos - relX * sin) * k,
  }
}

/**
 * The forward scatter: source cell -> displayed cell. Many sources may land on one target
 * (reduction: they fuse, OR on presence); one source may land far out (growth, clipped at the
 * grid). The displayed cell carries the properties of the source whose mapped centre is nearest
 * to the target centre (tie: lower id), so the surviving dot keeps the shape's own look.
 */
export const scatterInk = <T extends InkCellLike>(
  cells: readonly T[],
  transform: ScatterTransform,
  cols: number,
  rows: number,
): Array<ScatteredCell<T>> => {
  const c = Math.max(1, finite(cols, 1))
  const r = Math.max(1, finite(rows, 1))
  const anchorX = finite(transform.anchorX, c / 2)
  const anchorY = finite(transform.anchorY, r / 2)
  const scale = Math.max(0, finite(transform.scale, 1))
  const theta = finite(transform.rotation, 0) * Math.PI / 180
  const cos = Math.cos(theta), sin = Math.sin(theta)

  const winners = new Map<number, { cell: T; error: number }>()
  for (const cell of cells) {
    if (!isInk(cell)) continue
    const mapped = mapPoint(cell.x + 0.5 - anchorX, cell.y + 0.5 - anchorY, cos, sin, scale)
    const tx = anchorX + mapped.x
    const ty = anchorY + mapped.y
    const gx = Math.floor(tx)
    const gy = Math.floor(ty)
    if (gx < 0 || gy < 0 || gx >= c || gy >= r) continue
    const error = (tx - (gx + 0.5)) ** 2 + (ty - (gy + 0.5)) ** 2
    const key = gy * c + gx
    const current = winners.get(key)
    if (!current || error < current.error - 1e-9 || (Math.abs(error - current.error) <= 1e-9 && cell.id < current.cell.id)) {
      winners.set(key, { cell, error })
    }
  }

  const out: Array<ScatteredCell<T>> = []
  for (const [key, { cell }] of winners) {
    out.push({ ...cell, x: key % c, y: Math.floor(key / c), fromX: cell.x, fromY: cell.y })
  }
  out.sort((a, b) => (a.y - b.y) || (a.x - b.x) || (a.id - b.id))
  return out
}

export type ElementRange = {
  /** pan range per axis: the offsets at which the ink is fully out of the grid */
  offsetX: [number, number]
  offsetY: [number, number]
  /** how far the ink may grow before its bbox touches the grid border */
  scaleCap: number
}

/**
 * T158: the pan range of one axis, from the ink bbox. Positive X moves right, positive Y moves down
 * (y points down); the shape is fully out at `count - x0` on the positive side and at `-(x1 + 1)` on
 * the negative one. Empty ink keeps the full freedom.
 */
export const panRangeFor = (
  cells: readonly InkCellLike[],
  axis: 'x' | 'y',
  cols: number,
  rows: number,
): [number, number] => {
  const count = Math.max(1, finite(axis === 'x' ? cols : rows, 1))
  let min = Infinity
  let max = -Infinity
  for (const cell of cells) {
    if (!isInk(cell)) continue
    const value = axis === 'x' ? cell.x : cell.y
    if (value < min) min = value
    if (value > max) max = value
  }
  if (min === Infinity) return [-count, count]
  return [-(max + 1), count - min]
}
