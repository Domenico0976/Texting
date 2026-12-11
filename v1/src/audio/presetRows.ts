// presetRows.ts — default dock rows built from the V0 model only.
// Targets are real PropertyPaths from `../canvas/lib/modulation`; sources are
// preset ids from `../canvas/lib/preset-copy`. No invented target ids.
// AS-06/AS-10: depth is signed; range/force survive only in the generic
// Modulation shape (picker compatibility), not in the row runtime.
import { modulationFromConfig } from '../canvas/lib/modulation'
import { DEFAULT_ROW_ANALYSIS } from '../canvas/lib/analysis'
import { makePresetRow, type PresetRow } from '../canvas/lib/preset-row'

const REACT = {
  // T202: the range is the modulation window [from, from + depth]; from is the parameter's base.
  shapeScale: { band: [20, 20000] as [number, number], response: 0.2, range: [1, 0.7] as [number, number], force: 0.75, curve: 'linear' as const },
  goop: { band: [20, 500] as [number, number], response: 0.2, range: [0.35, 0.65] as [number, number], force: 0.75, curve: 'linear' as const },
  cellSize: { band: [40, 250] as [number, number], response: 0.2, range: [1, 0.72] as [number, number], force: 0.75, curve: 'linear' as const },
}

export function defaultPresetRows(): PresetRow[] {
  return [
    makePresetRow(
      'row-shape-size',
      { scene: 'Scene 1', element: 'Whole Shape', param: 'Scale' },
      'dB',
      {
        scope: 'shape',
        sensitivity: 72,
        // AS-06 migration: old [1, 0.55] x force .75 x scale cap 1 (globalDepth 0.5) ≈ -0.30.
        depth: -0.3,
        band: [20, 20000],
        analysis: DEFAULT_ROW_ANALYSIS,
        modulations: [modulationFromConfig('m-shape-size', 'db', REACT.shapeScale, 'element.scale')],
      },
    ),
    makePresetRow(
      'row-shape-goop',
      { scene: 'Scene 1', element: 'Whole Shape', param: 'Goop' },
      'Bass',
      {
        scope: 'shape',
        sensitivity: 68,
        depth: 0.3,
        band: [20, 500],
        analysis: DEFAULT_ROW_ANALYSIS,
        modulations: [modulationFromConfig('m-shape-goop', 'low-freq', REACT.goop, 'shape.goop')],
      },
    ),
    makePresetRow(
      'row-cell-heart',
      { scene: 'Scene 1', element: 'Grid', cell: 'Cell 3x5', param: 'Size' },
      'Pulse',
      {
        scope: 'cells',
        cells: [{ x: 2, y: 2 }],
        sensitivity: 72,
        depth: -0.28,
        band: [40, 250],
        analysis: DEFAULT_ROW_ANALYSIS,
        modulations: [modulationFromConfig('m-cell-size', 'kick', REACT.cellSize, 'cell.size')],
      },
    ),
  ]
}

let counter = 0

// Added from "+ Add preset": a new whole-shape scale row on dB. The user picks
// the real target through the React-to picker; uniqueness is enforced by
// `targetTaken` at apply time. AS-06: a new row starts at depth 0.
export function makeShapePresetRow(): PresetRow {
  counter += 1
  const id = `row-shape-${Date.now().toString(36)}-${counter}`
  return makePresetRow(
    id,
    { scene: 'Scene 1', element: 'Whole Shape', param: 'Scale' },
    'dB',
    {
      scope: 'shape',
      sensitivity: 72,
      depth: 0,
      band: [20, 20000],
      analysis: DEFAULT_ROW_ANALYSIS,
      modulations: [modulationFromConfig(`m-${id}`, 'db', REACT.shapeScale, 'element.scale')],
    },
  )
}
