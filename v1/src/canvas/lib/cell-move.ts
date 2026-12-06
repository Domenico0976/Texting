// cell-move.ts - movement in grid data (T48). The destination grid is authoritative, so the SDF and
// goop are recomputed after a move instead of clipping a per-cell ink pass.

export type CellCoord = { x: number; y: number }
export type GridMove = { dx: number; dy: number; wrapX: boolean; wrapY: boolean }

const wrapIndex = (index: number, count: number): number => ((index % count) + count) % count

const destination = (cell: CellCoord, cols: number, rows: number, move: GridMove): CellCoord => {
  const x = cell.x + Math.trunc(move.dx)
  const y = cell.y + Math.trunc(move.dy)
  return {
    x: move.wrapX ? wrapIndex(x, cols) : Math.max(0, Math.min(cols - 1, x)),
    y: move.wrapY ? wrapIndex(y, rows) : Math.max(0, Math.min(rows - 1, y)),
  }
}

/**
 * Translate the supplied cells without erasing static ink at the destination. Sources are cleared
 * first, so a connected block can move through itself without being smeared by write order.
 * `stride` is the texture row width; the renderer uses 64 even when the logical grid has fewer columns.
 */
export const moveGrid = (
  values: ArrayLike<number>,
  cols: number,
  rows: number,
  cells: readonly CellCoord[],
  move: GridMove,
  stride = Math.max(1, Math.floor(cols)),
): { values: Float32Array; moved: CellCoord[] } => {
  const width = Math.max(1, Math.floor(cols))
  const height = Math.max(1, Math.floor(rows))
  const rowStride = Math.max(width, Math.floor(stride))
  const out = new Float32Array(values.length)
  out.set(values)

  const unique = new Map<string, CellCoord>()
  for (const cell of cells) {
    const x = Math.floor(cell.x), y = Math.floor(cell.y)
    if (x >= 0 && y >= 0 && x < width && y < height) unique.set(`${x}:${y}`, { x, y })
  }
  const source = [...unique.values()]
  const moved = source.map((cell) => destination(cell, width, height, move))

  for (const cell of source) out[cell.y * rowStride + cell.x] = 0
  for (let i = 0; i < source.length; i++) {
    const cell = moved[i]
    const index = cell.y * rowStride + cell.x
    out[index] = Math.max(out[index], values[source[i].y * rowStride + source[i].x])
  }
  return { values: out, moved }
}
