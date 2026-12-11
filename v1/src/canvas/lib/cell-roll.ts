// cell-roll.ts - 222/spec 144: the data-space roll over the extended lattice.
//
// The visible grid is the central tile of a 3x3 domain (one full copy of the grid on every side).
// A whole-cell movement shifts every cell by (dx, dy) modulo 3C x 3R: cells that leave the window
// keep living in the apron (identity, target and fill preserved) and come back when the movement
// returns. Painting while rolled writes the window, and the window occupant wins a destination
// collision (the same "static destination identity wins" rule as moveGrid).

export type RollCell = { id: number; x: number; y: number; target: number; fill: number }
export type RolledGrid = { window: RollCell[]; apron: RollCell[] }

const mod = (value: number, n: number): number => ((value % n) + n) % n

/**
 * Shift the cells by whole grid steps in the 3x3 domain and split the result into the visible
 * window and the apron. Coordinates are signed: the window is [0, cols) x [0, rows), the left/top
 * copy is negative and the right/bottom one overflows.
 */
export const rollCells = (cells: readonly RollCell[], dx: number, dy: number, cols: number, rows: number): RolledGrid => {
  const c = Math.max(1, Math.floor(cols)), r = Math.max(1, Math.floor(rows))
  const W = 3 * c, H = 3 * r
  const inWindow = (cell: { x: number; y: number }) => cell.x >= 0 && cell.y >= 0 && cell.x < c && cell.y < r
  // window cells first: they are the destination authority when two cells land together
  const ordered = [...cells.filter(inWindow), ...cells.filter((cell) => !inWindow(cell))]
  const placed = new Map<number, RollCell>()
  for (const cell of ordered) {
    const u = mod(cell.x + dx + c, W), v = mod(cell.y + dy + r, H)
    const key = v * W + u
    if (placed.has(key)) continue
    placed.set(key, { ...cell, x: u - c, y: v - r })
  }
  const window: RollCell[] = [], apron: RollCell[] = []
  for (const cell of placed.values()) (inWindow(cell) ? window : apron).push(cell)
  window.sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id)
  apron.sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id)
  return { window, apron }
}
