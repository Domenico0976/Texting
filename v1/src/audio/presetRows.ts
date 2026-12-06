// presetRows.ts — default dock rows built from the V0 model only.
// Targets are real PropertyPaths from `../canvas/lib/modulation`; sources are
// preset ids from `../canvas/lib/preset-copy`. No invented target ids.
import { modulationFromConfig } from '../canvas/lib/modulation'
import { makePresetRow, type PresetRow } from '../canvas/lib/preset-row'

const REACT = {
  shapeSize: { band: [20, 20000] as [number, number], response: 0.2, range: [1, 0.55] as [number, number], force: 0.75, curve: 'linear' as const },
  goop: { band: [20, 500] as [number, number], response: 0.2, range: [1, 0.55] as [number, number], force: 0.75, curve: 'linear' as const },
  cellSize: { band: [40, 250] as [number, number], response: 0.2, range: [1, 0.55] as [number, number], force: 0.75, curve: 'linear' as const },
}

export function defaultPresetRows(): PresetRow[] {
  return [
    makePresetRow(
      'row-shape-size',
      { scene: 'Scene 1', element: 'Whole Shape', param: 'Size' },
      'dB',
      {
        scope: 'shape',
        sensitivity: 72,
        range: [1, 0.55],
        band: [20, 20000],
        modulations: [modulationFromConfig('m-shape-size', 'db', REACT.shapeSize, 'shape.size')],
      },
    ),
    makePresetRow(
      'row-shape-goop',
      { scene: 'Scene 1', element: 'Whole Shape', param: 'Goop' },
      'Bass',
      {
        scope: 'shape',
        sensitivity: 68,
        range: [1, 0.55],
        band: [20, 500],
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
        range: [1, 0.55],
        band: [40, 250],
        modulations: [modulationFromConfig('m-cell-size', 'kick', REACT.cellSize, 'cell.size')],
      },
    ),
  ]
}

let counter = 0

// Added from "+ Add preset": a new whole-shape size row on dB. The user picks
// the real target through the React-to picker; uniqueness is enforced by
// `targetTaken` at apply time.
export function makeShapePresetRow(): PresetRow {
  counter += 1
  const id = `row-shape-${Date.now().toString(36)}-${counter}`
  return makePresetRow(
    id,
    { scene: 'Scene 1', element: 'Whole Shape', param: 'Size' },
    'dB',
    {
      scope: 'shape',
      sensitivity: 72,
      range: [1, 0.55],
      band: [20, 20000],
      modulations: [modulationFromConfig(`m-${id}`, 'db', REACT.shapeSize, 'shape.size')],
    },
  )
}
