// cell-reactivity.ts — T192: one model for cells, parameters and their modulation groups.
// A binding (PresetRow with scope cells) is a group: a parameter plus the cells that own it.
// Ownership is exclusive per (parameter, cell), so the actions on the current selection are a
// pure function of the rows and the selected cells:
//   assign  no group owns the parameter on the selection -> create one for every selected cell
//   add     one group owns part of it -> extend that group with the free cells
//   ignore  fork the free cells into a NEW group (same modulation), leaving the owned ones alone
//   merge   several groups own it -> the first absorbs the cells of the others
//   delete  take the selected cells out of their groups; a group left empty disappears
import type { CellCoord } from './audio.ts'
import { cellKey } from './cell-group.ts'
import { rowTargetKey, type PresetRow } from './preset-row.ts'

export type CellGroupView = {
  rowId: string
  /** the dock row's own label for the group (cell / parameter name) */
  label: string
  /** every cell the binding covers */
  cells: CellCoord[]
  /** the subset of `cells` inside the current selection */
  selected: CellCoord[]
}

export type SelectionOwnership = {
  target: string
  selection: CellCoord[]
  /** the cell-scope bindings on this parameter that touch the selection, in row order */
  groups: CellGroupView[]
  /** selected cells no binding owns on this parameter */
  free: CellCoord[]
  /** cell key -> owning row id */
  owners: Map<string, string>
}

const copy = (cells: readonly CellCoord[]): CellCoord[] => cells.map((c) => ({ x: c.x, y: c.y }))

export const selectionOwnership = (
  rows: readonly PresetRow[],
  target: string,
  selection: readonly CellCoord[],
): SelectionOwnership => {
  const owners = new Map<string, string>()
  const groups: CellGroupView[] = []
  const selKeys = new Set(selection.map(cellKey))
  for (const row of rows) {
    if (row.scope !== 'cells' || rowTargetKey(row) !== target) continue
    const selected = row.cells.filter((c) => selKeys.has(cellKey(c)))
    if (!selected.length) continue
    groups.push({
      rowId: row.id,
      label: row.path.cell ?? row.path.param,
      cells: copy(row.cells),
      selected: copy(selected),
    })
    for (const c of selected) owners.set(cellKey(c), row.id)
  }
  return {
    target,
    selection: copy(selection),
    groups,
    free: selection.filter((c) => !owners.has(cellKey(c))).map((c) => ({ x: c.x, y: c.y })),
    owners,
  }
}

export type ReactivityAction = 'assign' | 'add' | 'ignore' | 'merge' | 'delete'

/** The actions the selection admits, in menu order. */
export const reactivityActions = (ownership: SelectionOwnership): ReactivityAction[] => {
  if (!ownership.selection.length) return []
  if (!ownership.groups.length) return ['assign']
  const actions: ReactivityAction[] = []
  if (ownership.free.length) {
    if (ownership.groups.length === 1) actions.push('add')
    actions.push('ignore')
  }
  if (ownership.groups.length > 1) actions.push('merge')
  actions.push('delete')
  return actions
}

export const REACTIVITY_ACTION_LABEL: Record<ReactivityAction, string> = {
  assign: 'Assign Reactivity',
  add: 'Add to reactivity',
  ignore: 'Ignore cells',
  merge: 'Merge Reactivity',
  delete: 'Delete reactivity',
}

export type ReactivityOutcome = {
  rows: PresetRow[]
  /** cells for a new binding (assign / ignore); the caller builds the row */
  newCells: CellCoord[]
  /** for ignore: the group whose modulation the new binding copies */
  sourceRowId?: string
}

const dedupe = (cells: readonly CellCoord[]): CellCoord[] => {
  const seen = new Set<string>()
  const out: CellCoord[] = []
  for (const c of cells) {
    const key = cellKey(c)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ x: c.x, y: c.y })
  }
  return out
}

/** Apply one action to the rows. New bindings are the caller's job (it owns the modulation factory). */
export const applyReactivityAction = (
  rows: readonly PresetRow[],
  ownership: SelectionOwnership,
  action: ReactivityAction,
): ReactivityOutcome => {
  const groupIds = new Set(ownership.groups.map((g) => g.rowId))
  const selKeys = new Set(ownership.selection.map(cellKey))
  const first = ownership.groups[0]
  switch (action) {
    case 'assign':
      return { rows: [...rows], newCells: copy(ownership.selection) }
    case 'add': {
      if (!first) return { rows: [...rows], newCells: [] }
      const cells = dedupe([...first.cells, ...ownership.free])
      return { rows: rows.map((row) => (row.id === first.rowId ? { ...row, cells } : row)), newCells: [] }
    }
    case 'ignore':
      if (!first || !ownership.free.length) return { rows: [...rows], newCells: [] }
      return { rows: [...rows], newCells: copy(ownership.free), sourceRowId: first.rowId }
    case 'delete': {
      const next = rows.map((row) => (groupIds.has(row.id)
        ? { ...row, cells: row.cells.filter((c) => !selKeys.has(cellKey(c))) }
        : row))
      // a group that loses every cell is gone; other rows are untouched even when empty
      return { rows: next.filter((row) => !groupIds.has(row.id) || row.cells.length > 0), newCells: [] }
    }
    case 'merge': {
      if (!first) return { rows: [...rows], newCells: [] }
      const cells = dedupe(ownership.groups.flatMap((g) => g.cells))
      return {
        rows: rows
          .filter((row) => !groupIds.has(row.id) || row.id === first.rowId)
          .map((row) => (row.id === first.rowId ? { ...row, cells } : row)),
        newCells: [],
      }
    }
  }
}
