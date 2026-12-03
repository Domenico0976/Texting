// cell-identity.ts — stable ids for filled cells. Identity moves with grid data, so appearance
// overrides keyed by id never stay behind when a cell changes quadrant.
import { moveGrid, type CellCoord, type GridMove } from './cell-move.ts'

export type IdentityMove = { id: number; from: CellCoord; to: CellCoord; placed: boolean }

export type CellIdentityGrid = {
  ids: Int32Array
  nextId: number
  stride: number
}

export const createCellIdentity = (stride = 64): CellIdentityGrid => {
  const width = Math.max(1, Math.floor(stride))
  return { ids: new Int32Array(width * width), nextId: 1, stride: width }
}

export const ensureCellId = (grid: CellIdentityGrid, index: number): number => {
  if (!Number.isInteger(index) || index < 0 || index >= grid.ids.length) return 0
  if (grid.ids[index] !== 0) return grid.ids[index]
  const id = grid.nextId++
  grid.ids[index] = id
  return id
}

export const clearCellId = (grid: CellIdentityGrid, index: number): void => {
  if (index >= 0 && index < grid.ids.length) grid.ids[index] = 0
}

/** Create identity as soon as a cell is targeted, keep it through the fade, clear after departure. */
export const syncCellIdentities = (
  grid: CellIdentityGrid,
  target: ArrayLike<number>,
  fill: ArrayLike<number>,
  cols: number,
  rows: number,
): boolean => {
  let changed = false
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * grid.stride + x
    const before = grid.ids[i]
    if (target[i] > 0.5) ensureCellId(grid, i)
    else if (fill[i] <= 0.001) clearCellId(grid, i)
    if (grid.ids[i] !== before) changed = true
  }
  return changed
}

/** Move fill and identity as one operation. Static destination identity wins a collision. */
export const moveGridWithIdentity = (
  values: ArrayLike<number>,
  grid: CellIdentityGrid,
  cols: number,
  rows: number,
  cells: readonly CellCoord[],
  move: GridMove,
): { values: Float32Array; ids: Int32Array; moved: IdentityMove[] } => {
  const width = Math.max(1, Math.floor(cols))
  const height = Math.max(1, Math.floor(rows))
  const stride = grid.stride
  const movedValues = moveGrid(values, width, height, cells, move, stride)
  const nextValues = movedValues.values
  const nextIds = new Int32Array(grid.ids)
  const unique = new Map<string, CellCoord>()
  for (const cell of cells) {
    const x = Math.floor(cell.x), y = Math.floor(cell.y)
    if (x >= 0 && y >= 0 && x < width && y < height) unique.set(`${x}:${y}`, { x, y })
  }
  const source = [...unique.values()]
  for (const cell of source) nextIds[cell.y * stride + cell.x] = 0
  const moved: IdentityMove[] = []
  for (let i = 0; i < source.length; i++) {
    const cell = source[i]
    const to = movedValues.moved[i]
    const id = grid.ids[cell.y * stride + cell.x]
    const index = to.y * stride + to.x
    const placed = id !== 0 && nextIds[index] === 0
    if (placed) nextIds[index] = id
    moved.push({ id, from: cell, to, placed })
  }
  return { values: nextValues, ids: nextIds, moved }
}
