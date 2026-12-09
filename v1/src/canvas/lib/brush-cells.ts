// brush-cells.ts - the cells one brush press writes (T184/T186/T187).
// The brush is a 2D block: its side is the size snapped to the doubling ladder (1, 2, 4, 8...),
// so growing always doubles. The hovered quadrant is the origin and the block grows CONCENTRIC:
// odd sides are symmetric, even sides put the extra cell on the pointer's side (per axis, from
// the pointer position inside the quadrant). The press, the paint and the hover marker all read
// this one rule, so the preview can never lie about what will be painted.
export type BrushCell = { x: number; y: number }

/** 1, 2, 4, 8... - the block side doubles at every step, minimum 1. */
export const brushSide = (size: number): number => {
  const n = Math.max(1, Math.round(size))
  return Math.max(1, 2 ** Math.round(Math.log2(n)))
}

export const brushDirection = (fx: number, fy: number): { dx: number; dy: number } => {
  const horizontal = Math.abs(fx - 0.5) >= Math.abs(fy - 0.5)
  if (horizontal) return { dx: side(fx), dy: 0 }
  return { dx: 0, dy: side(fy) }
}

/** The pointer's side on one axis; the dead zone absorbs float noise at the exact centre. */
const side = (f: number): number => (f > 0.5 - 1e-6 ? 1 : -1)

/** Signed offsets on one axis for a block of `side` cells, centred on 0. */
export const axisOffsets = (sideCount: number, f: number): number[] => {
  const n = Math.max(1, Math.round(sideCount))
  const before = n % 2 === 1 ? (n - 1) / 2 : side(f) > 0 ? n / 2 - 1 : n / 2
  const out: number[] = []
  for (let k = -before; k < n - before; k++) out.push(k === 0 ? 0 : k)
  return out
}

export const brushCells = (input: {
  /** pointer quadrant (integer grid coordinates) */
  x: number
  y: number
  /** pointer position inside the quadrant, 0..1 each */
  fx: number
  fy: number
  size: number
  cols: number
  rows: number
}): BrushCell[] => {
  const side = brushSide(input.size)
  const xs = axisOffsets(side, input.fx)
  const ys = axisOffsets(side, input.fy)
  const out: BrushCell[] = []
  for (const oy of ys) for (const ox of xs) {
    const x = input.x + ox
    const y = input.y + oy
    if (x < 0 || y < 0 || x >= input.cols || y >= input.rows) continue
    out.push({ x, y })
  }
  return out
}
