import assert from 'node:assert/strict'
import test from 'node:test'
import { createPresetRuntime } from '../src/canvas/lib/preset-runtime'
import { makePresetRow } from '../src/canvas/lib/preset-row'
import { modulationFromConfig, type PropertyPath } from '../src/canvas/lib/modulation'
import { createPackedCellFrames, packCellFrames, resolveCellFrames, defaultCellGlobals } from '../src/canvas/lib/cell-field'
import { ELEMENT_IDENTITY, resolveElementTransform } from '../src/canvas/lib/element-transform'
import { EMPTY_ANALYSIS } from '../src/canvas/lib/analysis'

const REACT = {
  band: [40, 250] as [number, number],
  response: 0.2,
  range: [1, 0.55] as [number, number],
  force: 0.75,
  curve: 'linear' as const,
}

const allCells = Array.from({ length: 25 }, (_, i) => ({ x: i % 5, y: Math.floor(i / 5) }))
const grid = { cols: 5, rows: 5, filledCells: allCells }

const defaultDepth = (target: PropertyPath): number => {
  if (target === 'element.offsetX' || target === 'cell.offsetX') return 2
  if (target === 'cell.rotation') return 90
  if (target === 'cell.size' || target === 'cell.scale') return 0.5
  return 1
}

const row = (id: string, target: PropertyPath, scope: 'shape' | 'cells', cells: { x: number; y: number }[], depth = defaultDepth(target)) =>
  makePresetRow(id, { scene: 'AS-09', element: scope === 'shape' ? 'Whole Shape' : 'Grid', param: 'Test' }, 'Bass', {
    scope,
    cells,
    depth,
    modulations: [
      {
        ...modulationFromConfig(`${id}-m`, 'low-freq', REACT, target),
        ...(target === 'element.offsetX' || target === 'cell.offsetX' ? { motion: scope === 'shape' ? 'whole' : 'fade', direction: 'right', edge: target === 'element.offsetX' ? 'loop' : 'stop' } : {}),
      },
    ],
  })

const step = (runtime: ReturnType<typeof createPresetRuntime>, rows: ReturnType<typeof row>[], onsets: () => number, playing = true) =>
  runtime.step({
    rows, reader: { value: () => 0.78, onsetCount: onsets, analysis: () => EMPTY_ANALYSIS }, dt: 1 / 60,
    audioActive: true, playing, autoGain: false, grid,
  })

test('A2 runtime: element offset moves, Cell amount 0 keeps the cell at base without a grid write', () => {
  const runtime = createPresetRuntime()
  let onsets = 0
  const rows = [
    row('a2-shape', 'element.offsetX', 'shape', [], 2),
    row('a2-cell', 'cell.offsetX', 'cells', [{ x: 2, y: 2 }], 0),
  ]
  step(runtime, rows, () => onsets)
  onsets = 1
  const frame = step(runtime, rows, () => onsets)
  assert.equal(frame.element.offsetX, 1)
  const cell = frame.cells['2:2']
  assert.ok(cell)
  assert.equal(cell.offsetX, 0)
  assert.equal(cell.offsetMaskX, 1)
  assert.equal(frame.moves.length, 0)
  assert.deepEqual(grid.filledCells, allCells)

  const element = resolveElementTransform(ELEMENT_IDENTITY, frame.element)
  const effective = resolveCellFrames({
    globals: defaultCellGlobals(), overrides: new Map(), audio: new Map([[1, cell]]),
    cells: [{ id: 1, x: 2, y: 2, fill: 1 }],
  })
  const packed = createPackedCellFrames(5)
  packCellFrames(effective, 5, packed, element)
  const o = (2 * 5 + 2) * 4
  assert.equal(packed.motion[o], 1)
  assert.equal(packed.motion[o + 1], 0)
})

test('A4 runtime: element offset + absolute cell offset + cell rotation do not conflict or reset', () => {
  const runtime = createPresetRuntime()
  let onsets = 0
  const rows = [
    row('a4-shape', 'element.offsetX', 'shape', [], 1),
    row('a4-cell-offset', 'cell.offsetX', 'cells', [{ x: 2, y: 2 }], 1),
    row('a4-cell-rotation', 'cell.rotation', 'cells', [{ x: 2, y: 2 }]),
  ]
  step(runtime, rows, () => onsets)
  onsets = 1
  const frame = step(runtime, rows, () => onsets)
  assert.deepEqual(frame.conflicts, [])
  assert.equal(frame.element.offsetX, 1)
  assert.equal(frame.cells['2:2']?.offsetX, 1)
  assert.equal(frame.cells['2:2']?.offsetMaskX, 1)
  assert.ok((frame.cells['2:2']?.rotationDelta ?? 0) > 0)
  assert.equal(frame.moves.length, 0)
})

test('A3: the absolute cell offset and the sampling shift use the row amount', () => {
  const element = resolveElementTransform(ELEMENT_IDENTITY, { offsetX: 2 })
  const cell = {
    offsetX: 1, offsetY: 0, offsetMaskX: 1, offsetMaskY: 0,
  }
  // The pure resolver owns the amount; the packed path receives the already-scaled absolute value.
  const effective = resolveCellFrames({
    globals: defaultCellGlobals(), overrides: new Map(), audio: new Map([[1, { ...cell, offsetX: 0.5 }]]),
    cells: [{ id: 1, x: 2, y: 2, fill: 1 }],
  })
  const packed = createPackedCellFrames(5)
  packCellFrames(effective, 5, packed, element)
  const o = (2 * 5 + 2) * 4
  assert.equal(packed.motion[o], 1.5)
})

test('A10: two overlapping cell groups on different targets both compose; no duplicate', () => {
  const runtime = createPresetRuntime()
  const rows = [
    row('a10-size', 'cell.size', 'cells', [{ x: 2, y: 2 }]),
    row('a10-rotation', 'cell.rotation', 'cells', [{ x: 2, y: 2 }]),
  ]
  const frame = step(runtime, rows, () => 0)
  const cell = frame.cells['2:2']
  assert.ok(cell)
  assert.ok(Math.abs(cell.scaleDelta) > 0)
  assert.ok(Math.abs(cell.rotationDelta) > 0)
  assert.deepEqual(frame.conflicts, [])
})

test('AS-03: a Cells group replaces the global row on its cells only', () => {
  const runtime = createPresetRuntime()
  const rows = [
    row('scope-global', 'cell.opacity', 'shape', [], 1),
    row('scope-group', 'cell.opacity', 'cells', [{ x: 2, y: 2 }], 0.5),
  ]
  const frame = step(runtime, rows, () => 0)
  assert.deepEqual(frame.conflicts, [])
  assert.ok(frame.cells['2:2'])
  assert.ok(frame.cells['0:0'])
  assert.notEqual(frame.cells['2:2'].alphaDelta, frame.cells['0:0'].alphaDelta)
})

test('A9: an empty cell target does not produce a cell delta', () => {
  const runtime = createPresetRuntime()
  const rows = [row('a9-empty', 'cell.offsetX', 'cells', [], 0)]
  const frame = step(runtime, rows, () => 0)
  assert.deepEqual(frame.cells, {})
  assert.deepEqual(frame.conflicts, [])
})

test('pausing removes the Cell override and returns the element frame to base', () => {
  const runtime = createPresetRuntime()
  let onsets = 0
  const rows = [
    row('pause-shape', 'element.offsetX', 'shape', [], 2),
    row('pause-cell', 'cell.offsetX', 'cells', [{ x: 2, y: 2 }], 0),
  ]
  step(runtime, rows, () => onsets)
  onsets = 1
  step(runtime, rows, () => onsets)
  const paused = step(runtime, rows, () => onsets, false)
  assert.equal(paused.element.offsetX, 0)
  assert.deepEqual(paused.cells, {})
})
