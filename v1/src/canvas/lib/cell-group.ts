// cell-group.ts — cell groups for the 4-column React To picker (T145).
// A group stores grid positions, not ink: resizing the grid remaps the normalized
// position and clamps, so the group follows the grid instead of drifting out of it.
// One group owns one branch/parameter pair in the picker; the duplicate guard is
// evaluated per group.

export type CellCoord = { x: number; y: number }
export type CellGroup = {
  id: string
  label: string
  cells: CellCoord[]
  branchId: string
  leafId: string
}

export const cellKey = (cell: CellCoord): string => `${cell.x}:${cell.y}`

/** T191: two cell sets collide when they share at least one cell. One owner per (parameter, cell). */
export const overlapsCells = (a: readonly CellCoord[], b: readonly CellCoord[]): boolean => {
  const keys = new Set(a.map(cellKey))
  return b.some((cell) => keys.has(cellKey(cell)))
}

/** T170: optional coordinate -> layer name registry, so presets can show the user's cell names. */
export type CellNames = Readonly<Record<string, string>>

export const groupLabel = (index: number): string =>
  index === 0 ? 'CellsGroup-Logic' : `CellsGroup-Logic ${index + 1}`

export const formatCell = (cell: CellCoord): string => `${cell.x + 1}·${cell.y + 1}`

export const formatCells = (cells: readonly CellCoord[], names?: CellNames): string =>
  cells
    .slice()
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((cell) => names?.[cellKey(cell)] ?? formatCell(cell))
    .join(', ')

export const groupMeta = (group: CellGroup, names?: CellNames): string =>
  `${group.cells.length} ${group.cells.length === 1 ? 'cell' : 'cells'} · ${formatCells(group.cells, names)}`

export const createGroup = (
  index: number,
  cells: readonly CellCoord[],
  branchId = 'transform',
  leafId = 'offsetX',
): CellGroup => ({
  id: `group-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
  label: groupLabel(index),
  cells: cells.map((cell) => ({ x: cell.x, y: cell.y })),
  branchId,
  leafId,
})

export const toggleGroupCell = (group: CellGroup, cell: CellCoord): CellGroup => {
  const exists = group.cells.some((item) => item.x === cell.x && item.y === cell.y)
  const cells = exists
    ? group.cells.filter((item) => item.x !== cell.x || item.y !== cell.y)
    : [...group.cells, { x: cell.x, y: cell.y }]
  return { ...group, cells: cells.map((item) => ({ ...item })) }
}

export const editGroupCells = (group: CellGroup, cells: readonly CellCoord[]): CellGroup => ({
  ...group,
  cells: cells.map((cell) => ({ x: cell.x, y: cell.y })),
})

/** Normalize a cell to 0..1 so a resize can map it to the new grid. */
export const normalizeCell = (cell: CellCoord, cols: number, rows: number): { x: number; y: number } => ({
  x: cols > 1 ? cell.x / (cols - 1) : 0,
  y: rows > 1 ? cell.y / (rows - 1) : 0,
})

/** Remap a group when columns/rows change; clamps and de-duplicates the result. */
export const remapGroup = (group: CellGroup, from: { cols: number; rows: number }, to: { cols: number; rows: number }): CellGroup => {
  const seen = new Set<string>()
  const cells: CellCoord[] = []
  for (const cell of group.cells) {
    const n = normalizeCell(cell, from.cols, from.rows)
    const x = Math.round(n.x * Math.max(0, to.cols - 1))
    const y = Math.round(n.y * Math.max(0, to.rows - 1))
    const key = `${x}:${y}`
    if (seen.has(key)) continue
    seen.add(key)
    cells.push({ x, y })
  }
  return { ...group, cells }
}

/** The label of the other group that already owns this branch/leaf, if any. T191: a parameter can
 *  be reused by another group as long as the two groups share no cell. */
export const groupOwner = (
  groups: readonly CellGroup[],
  activeId: string,
  branchId: string,
  leafId: string,
  activeCells?: readonly CellCoord[],
): CellGroup | null => {
  const same = groups.filter((group) => group.id !== activeId && group.branchId === branchId && group.leafId === leafId)
  if (!activeCells) return same[0] ?? null
  return same.find((group) => overlapsCells(group.cells, activeCells)) ?? null
}
