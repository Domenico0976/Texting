// reactivity-assign.ts — T143: assign a binding directly from a knob.
// The row it creates carries the knob's own units: range [base, max], source `db`, default
// calibration. T191: ownership is per (path, cell) in a layer - one cell cannot carry two
// bindings for the same parameter, but two bindings may share a path on disjoint cell groups.
// Removal drops only the rows that overlap the asked cells.
import { DEFAULT_ROW_ANALYSIS } from './analysis.ts'
import type { CellCoord } from './audio.ts'
import { overlapsCells } from './cell-group.ts'
import { modulationFromConfig, PROPERTY_SPAN, type PropertyPath } from './modulation.ts'
import { isControlled } from './modulation-catalog.ts'
import {
  DEFAULT_BAND, DEFAULT_REACTIVITY, canonicalTargetKey, clampDepthFor, makePresetRow, rowTargetKey, type PresetRow,
} from './preset-row.ts'

export const REACTIVITY_TAKEN = 'Reactivity already assigned'

export type AssignBindingInput = {
  target: PropertyPath
  /** knob value in the target's own unit */
  base: number
  /** knob maximum in the target's own unit */
  max: number
  scope: 'shape' | 'cells'
  cells?: CellCoord[]
  /** human label for the dock row (e.g. the inspector row label) */
  label: string
  scene?: string
}

/** Every row on this exact path in this layer. */
export const bindingRows = (
  rows: readonly PresetRow[],
  target: string,
  scope: 'shape' | 'cells',
  cells?: readonly CellCoord[],
): PresetRow[] => {
  const wanted = canonicalTargetKey(target)
  const own = rows.filter((row) => rowTargetKey(row) === wanted && row.scope === scope)
  if (scope !== 'cells' || !cells) return own
  return own.filter((row) => overlapsCells(row.cells, cells))
}

/** The row that already owns this exact path (and, for cells, the asked cell set), if any. */
export const bindingRow = (
  rows: readonly PresetRow[],
  target: string,
  scope: 'shape' | 'cells',
  cells?: readonly CellCoord[],
): PresetRow | null => bindingRows(rows, target, scope, cells)[0] ?? null

/** The cells of the request that no binding owns yet: the part a new assignment can take. */
export const freeCellsFor = (
  rows: readonly PresetRow[],
  target: string,
  cells: readonly CellCoord[],
): CellCoord[] => cells.filter((cell) => !bindingRow(rows, target, 'cells', [cell]))

/** A second assignment is refused only where it would double a cell (or a shape path). */
export const canAssignBinding = (
  rows: readonly PresetRow[],
  target: string,
  scope: 'shape' | 'cells',
  cells?: readonly CellCoord[],
): boolean => isControlled(target) && (scope === 'shape'
  ? !bindingRow(rows, target, scope)
  : freeCellsFor(rows, target, cells ?? []).length > 0)

let counter = 0

/** The audio sweep goes from the knob's current value to its maximum; at the ceiling it sweeps down. */
export const makeReactivityRow = (input: AssignBindingInput): PresetRow => {
  const [lo, hi] = PROPERTY_SPAN[input.target] ?? [0, 1]
  const clamp = (value: number) => Math.min(hi, Math.max(lo, value))
  const from = clamp(input.base)
  const requested = clamp(input.max)
  // A knob already at its maximum would get a zero-length sweep: go to the other end instead.
  const to = Math.abs(requested - from) < 1e-6 ? (from > lo ? lo : hi) : requested
  const depth = clampDepthFor(input.target, to - from)
  counter += 1
  const id = `row-react-${Date.now().toString(36)}-${counter}`
  const cells = input.scope === 'cells' ? (input.cells ?? []).map((c) => ({ ...c })) : []
  return makePresetRow(
    id,
    {
      scene: input.scene ?? 'Scene 1',
      element: input.scope === 'shape' ? 'Whole Shape' : 'Grid',
      ...(input.scope === 'cells' ? { cell: input.label } : {}),
      param: input.label,
    },
    'db',
    {
      scope: input.scope,
      cells,
      sensitivity: 72,
      depth,
      band: DEFAULT_BAND,
      analysis: DEFAULT_ROW_ANALYSIS,
      modulations: [modulationFromConfig(`m-${id}`, 'db', {
        band: DEFAULT_BAND,
        response: DEFAULT_REACTIVITY.response,
        range: [from, to],
        force: 0.75,
        curve: 'linear',
      }, input.target)],
    },
  )
}

/** Drop only the bindings that own this path (and, for cells, these cells); every other row is untouched. */
export const removeBinding = (
  rows: readonly PresetRow[],
  target: string,
  scope: 'shape' | 'cells',
  cells?: readonly CellCoord[],
): PresetRow[] => {
  const doomed = new Set(bindingRows(rows, target, scope, cells).map((row) => row.id))
  return rows.filter((row) => !doomed.has(row.id))
}

/** T192: a new binding that copies a group's modulation settings onto another cell set. */
export const forkBinding = (source: PresetRow, cells: readonly CellCoord[]): PresetRow => {
  counter += 1
  const id = `row-react-${Date.now().toString(36)}-${counter}`
  return {
    ...source,
    id,
    cells: cells.map((c) => ({ x: c.x, y: c.y })),
    modulations: source.modulations.map((modulation, index) => ({ ...modulation, id: `m-${id}-${index}` })),
  }
}
