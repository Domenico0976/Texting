// reactivity-assign.ts — T143: assign a binding directly from a knob.
// The row it creates carries the knob's own units: range [base, max], source `db`, default
// calibration. One binding per exact path per layer; removal drops only that row.
import { DEFAULT_ROW_ANALYSIS } from './analysis.ts'
import type { CellCoord } from './audio.ts'
import { modulationFromConfig, PROPERTY_SPAN, type PropertyPath } from './modulation.ts'
import { isControlled } from './modulation-catalog.ts'
import {
  DEFAULT_BAND, DEFAULT_REACTIVITY, clampDepthFor, makePresetRow, rowTargetKey, type PresetRow,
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

/** The row that already owns this exact path in this layer, if any. */
export const bindingRow = (
  rows: readonly PresetRow[],
  target: string,
  scope: 'shape' | 'cells',
): PresetRow | null => rows.find((row) => rowTargetKey(row) === target && row.scope === scope) ?? null

/** A second assignment on the same path + layer is refused, same message as the menu. */
export const canAssignBinding = (
  rows: readonly PresetRow[],
  target: string,
  scope: 'shape' | 'cells',
): boolean => isControlled(target) && !bindingRow(rows, target, scope)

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

/** Drop only the binding that owns this path + layer; every other row is untouched. */
export const removeBinding = (
  rows: readonly PresetRow[],
  target: string,
  scope: 'shape' | 'cells',
): PresetRow[] => rows.filter((row) => !(rowTargetKey(row) === target && row.scope === scope))
